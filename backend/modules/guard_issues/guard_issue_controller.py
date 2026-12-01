from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from database.database import get_db
from database.models import (
    GuardIssue,
    GuardIssueItem,
    SalaryDeduction,
    FocRequest,
    BranchInventory,
    MasterInventory,
    Branch,
    User,
    UserRole,
    PaymentMode,
    GuardIssueStatus,
    GuardStatus,
    SalaryDeductionStatus,
    FocStatus,
    resolve_item_price,
)
from schemas import GuardIssueCreate, GuardIssueResponse
from utils.jwt_helper import (
    get_current_user,
    require_branch_manager_or_ho,
    verify_branch_access,
)
from utils.audit_helper import record_audit

guardIssueRouter = APIRouter(prefix="/api/guard-issues", tags=["Guard Uniform Issues"])


def get_next_month_str(base_date: datetime, months_ahead: int) -> str:
    month = base_date.month - 1 + months_ahead
    year = base_date.year + month // 12
    month = month % 12 + 1
    return f"{year:04d}-{month:02d}"


@guardIssueRouter.post("/", response_model=GuardIssueResponse, status_code=status.HTTP_201_CREATED)
def issue_uniform_to_guard(
    payload: GuardIssueCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho),
):
    """
    Issue uniforms to security guard:
    - Scoped strictly to branch.
    - Validates available branch stock.
    - Payment Modes:
      1. FULL_CASH / FULL_UPI: Atomically deducts branch stock & adds total_amount to branch pending_cash_balance.
      2. SALARY_2_MONTH_SPLIT: Atomically deducts branch stock & creates 2 equal 50-50 salary deduction records.
      3. FOC: Does NOT deduct stock; creates FOC request pending HO approval.
    """
    branch_id = current_user.branch_id if current_user.role == UserRole.BRANCH_MANAGER else None
    if not branch_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Branch ID is required to issue uniform."
        )

    branch = db.query(Branch).filter(Branch.id == branch_id).first()
    if not branch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Branch not found.")

    if not payload.items:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Must select at least one uniform item.")

    if payload.payment_mode == PaymentMode.FOC:
        if not payload.foc_reason or not payload.foc_reason.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A valid mandatory reason is required for Free of Cost (FOC) issuance."
            )

    branch = db.query(Branch).filter(Branch.id == branch_id).first()

    try:
        total_amount = Decimal("0.00")
        items_data = []

        # Validate stock and calculate prices
        for item_in in payload.items:
            if item_in.qty <= 0:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Item quantity must be > 0.")

            branch_stock = (
                db.query(BranchInventory)
                .filter(
                    BranchInventory.branch_id == branch_id,
                    BranchInventory.master_item_id == item_in.master_item_id
                )
                .with_for_update()
                .first()
            )

            master_item = db.query(MasterInventory).filter(MasterInventory.id == item_in.master_item_id).first()
            if not master_item:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Item ID {item_in.master_item_id} not found.")

            available_qty = branch_stock.quantity_available if branch_stock else 0
            if available_qty < item_in.qty:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Insufficient branch stock for '{master_item.item_name} ({master_item.size})'. "
                        f"Available: {available_qty}, Requested: {item_in.qty}"
                    )
                )

            # Resolve item price using 3-level priority (Branch > State > Master rate)
            if item_in.unit_price is not None and item_in.unit_price > 0:
                unit_price_to_use = Decimal(str(item_in.unit_price))
            else:
                unit_price_to_use, _ = resolve_item_price(db, master_item, branch)

            item_cost = unit_price_to_use * Decimal(str(item_in.qty))
            total_amount += item_cost

            items_data.append({
                "master_item_id": master_item.id,
                "qty": item_in.qty,
                "unit_price": unit_price_to_use,
                "branch_stock": branch_stock,
            })

        # Determine initial status
        initial_status = (
            GuardIssueStatus.PENDING_FOC_APPROVAL
            if payload.payment_mode == PaymentMode.FOC
            else GuardIssueStatus.COMPLETED
        )

        # Generate item summary if not provided
        if payload.item_summary and payload.item_summary.strip():
            summary_str = payload.item_summary.strip()
        else:
            names = []
            for it in items_data:
                mi = db.query(MasterInventory).filter(MasterInventory.id == it["master_item_id"]).first()
                if mi:
                    names.append(f"{mi.item_name} ({mi.size}) x{it['qty']}")
            summary_str = ", ".join(names[:4])
            if len(names) > 4:
                summary_str += f" +{len(names)-4} more"

        uniform_amount = total_amount
        other_charges = Decimal(str(payload.other_charges or "0.00"))
        grand_total = uniform_amount + other_charges

        cash_paid = Decimal(str(payload.cash_paid_now or "0.00"))
        inst_count = payload.installment_count or 0

        guard_issue = GuardIssue(
            branch_id=branch_id,
            guard_ticket_no=payload.guard_ticket_no.strip(),
            guard_name=payload.guard_name.strip(),
            guard_phone=payload.guard_phone.strip() if payload.guard_phone else None,
            site_name=payload.site_name.strip() if payload.site_name else None,
            uniform_amount=uniform_amount,
            other_charges=other_charges,
            total_amount=grand_total,
            cash_paid_now=cash_paid if payload.payment_mode == PaymentMode.PARTIAL_CASH_AND_SALARY else (grand_total if payload.payment_mode in (PaymentMode.FULL_CASH, PaymentMode.FULL_UPI) else Decimal("0.00")),
            installment_count=inst_count if payload.payment_mode == PaymentMode.PARTIAL_CASH_AND_SALARY else (2 if payload.payment_mode == PaymentMode.SALARY_2_MONTH_SPLIT else 0),
            item_summary=summary_str,
            remarks=payload.remarks.strip() if payload.remarks else None,
            guard_status=payload.guard_status or GuardStatus.ACTIVE,
            payment_mode=payload.payment_mode,
            status=initial_status,
            issued_at=datetime.utcnow(),
            issued_by=current_user.id,
        )
        db.add(guard_issue)
        db.flush()

        # Add line items
        for it in items_data:
            gi_item = GuardIssueItem(
                guard_issue_id=guard_issue.id,
                master_item_id=it["master_item_id"],
                qty=it["qty"],
                unit_price=it["unit_price"],
            )
            db.add(gi_item)

        # Handle specific payment modes
        if payload.payment_mode in (PaymentMode.FULL_CASH, PaymentMode.FULL_UPI):
            # Deduct branch inventory
            for it in items_data:
                it["branch_stock"].quantity_available -= it["qty"]

            # Add to branch pending cash balance
            branch_db = db.query(Branch).filter(Branch.id == branch_id).with_for_update().first()
            branch_db.pending_cash_balance += grand_total

        elif payload.payment_mode == PaymentMode.SALARY_2_MONTH_SPLIT:
            # Deduct branch inventory
            for it in items_data:
                it["branch_stock"].quantity_available -= it["qty"]

            # 50-50 Split calculation
            inst1_amount = (grand_total / Decimal("2.00")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            inst2_amount = grand_total - inst1_amount

            now = datetime.utcnow()
            month_1 = get_next_month_str(now, 0)
            month_2 = get_next_month_str(now, 1)

            deduction1 = SalaryDeduction(
                guard_issue_id=guard_issue.id,
                branch_id=branch_id,
                guard_ticket_no=guard_issue.guard_ticket_no,
                guard_name=guard_issue.guard_name,
                installment_number=1,
                amount=inst1_amount,
                deduction_month=month_1,
                status=SalaryDeductionStatus.PENDING,
            )
            deduction2 = SalaryDeduction(
                guard_issue_id=guard_issue.id,
                branch_id=branch_id,
                guard_ticket_no=guard_issue.guard_ticket_no,
                guard_name=guard_issue.guard_name,
                installment_number=2,
                amount=inst2_amount,
                deduction_month=month_2,
                status=SalaryDeductionStatus.PENDING,
            )
            db.add(deduction1)
            db.add(deduction2)

        elif payload.payment_mode == PaymentMode.PARTIAL_CASH_AND_SALARY:
            # Deduct branch inventory
            for it in items_data:
                it["branch_stock"].quantity_available -= it["qty"]

            # Add cash_paid_now to branch pending cash balance
            if cash_paid > Decimal("0.00"):
                branch_db = db.query(Branch).filter(Branch.id == branch_id).with_for_update().first()
                branch_db.pending_cash_balance += cash_paid

            # Calculate remaining balance to split across installments
            remaining_balance = grand_total - cash_paid
            if remaining_balance < Decimal("0.00"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cash paid cannot exceed total uniform amount."
                )

            inst_count = payload.installment_count if (payload.installment_count and 1 <= payload.installment_count <= 6) else 2
            if remaining_balance > Decimal("0.00"):
                base_inst = (remaining_balance / Decimal(str(inst_count))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                accumulated = Decimal("0.00")
                now = datetime.utcnow()

                for i in range(1, inst_count + 1):
                    month_str = get_next_month_str(now, i - 1)
                    if i == inst_count:
                        inst_amt = remaining_balance - accumulated
                    else:
                        inst_amt = base_inst
                        accumulated += base_inst

                    ded = SalaryDeduction(
                        guard_issue_id=guard_issue.id,
                        branch_id=branch_id,
                        guard_ticket_no=guard_issue.guard_ticket_no,
                        guard_name=guard_issue.guard_name,
                        installment_number=i,
                        amount=inst_amt,
                        actual_deducted_amount=Decimal("0.00"),
                        deduction_month=month_str,
                        status=SalaryDeductionStatus.PENDING,
                    )
                    db.add(ded)

        elif payload.payment_mode == PaymentMode.FOC:
            # Stock is NOT deducted yet
            foc_req = FocRequest(
                guard_issue_id=guard_issue.id,
                branch_id=branch_id,
                reason=payload.foc_reason.strip(),
                status=FocStatus.PENDING,
                requested_by=current_user.id,
                requested_at=datetime.utcnow(),
            )
            db.add(foc_req)

        record_audit(
            db,
            action="ISSUE_UNIFORM",
            module="GUARD_ISSUE",
            actor=current_user,
            branch_id=branch_id,
            details={
                "guard_issue_id": guard_issue.id,
                "guard_ticket_no": guard_issue.guard_ticket_no,
                "guard_name": guard_issue.guard_name,
                "payment_mode": payload.payment_mode.value,
                "total_amount": str(total_amount),
                "status": initial_status.value,
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(guard_issue)
    return guard_issue


@guardIssueRouter.get("/", response_model=List[GuardIssueResponse])
def list_guard_issues(
    branch_id: Optional[int] = None,
    payment_mode: Optional[PaymentMode] = None,
    guard_ticket_no: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List guard uniform issues with filter support."""
    query = db.query(GuardIssue)

    if current_user.role == UserRole.BRANCH_MANAGER:
        query = query.filter(GuardIssue.branch_id == current_user.branch_id)
    elif branch_id:
        query = query.filter(GuardIssue.branch_id == branch_id)

    if payment_mode:
        query = query.filter(GuardIssue.payment_mode == payment_mode)

    if guard_ticket_no:
        query = query.filter(GuardIssue.guard_ticket_no.ilike(f"%{guard_ticket_no}%"))

    return query.order_by(GuardIssue.id.desc()).all()


@guardIssueRouter.get("/check/{ticket_no}")
def check_guard_issue_history(
    ticket_no: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho),
):
    """
    Check if a guard (by ticket number) was previously issued uniforms.
    Returns guard name, phone, past issues list with dates, items summary, payment mode,
    and total outstanding salary deduction balance.
    """
    clean_ticket = ticket_no.strip()
    if not clean_ticket:
        return {"exists": False, "past_issues": [], "total_outstanding_balance": 0.00}

    past_issues = (
        db.query(GuardIssue)
        .filter(func.lower(GuardIssue.guard_ticket_no) == clean_ticket.lower())
        .order_by(GuardIssue.issued_at.desc())
        .all()
    )

    if not past_issues:
        return {"exists": False, "past_issues": [], "total_outstanding_balance": 0.00}

    # Calculate pending recovery deductions
    deductions = (
        db.query(SalaryDeduction)
        .filter(
            func.lower(SalaryDeduction.guard_ticket_no) == clean_ticket.lower(),
            SalaryDeduction.status == SalaryDeductionStatus.PENDING,
        )
        .all()
    )
    total_outstanding = sum(
        (d.amount - (d.actual_deducted_amount or Decimal("0.00"))) for d in deductions
    )

    latest = past_issues[0]
    days_ago = (datetime.utcnow() - latest.issued_at).days if latest.issued_at else None

    history_list = []
    for issue in past_issues:
        items_desc = []
        for it in issue.items:
            m_item = db.query(MasterInventory).filter(MasterInventory.id == it.master_item_id).first()
            if m_item:
                items_desc.append(f"{m_item.item_name} ({m_item.size}) x{it.qty}")
        history_list.append({
            "id": issue.id,
            "issued_at": issue.issued_at,
            "total_amount": float(issue.total_amount),
            "payment_mode": issue.payment_mode.value,
            "status": issue.status.value,
            "branch_id": issue.branch_id,
            "branch_name": issue.branch.name if issue.branch else None,
            "items_summary": issue.item_summary or (", ".join(items_desc) if items_desc else "Standard Uniform"),
        })

    return {
        "exists": True,
        "guard_name": latest.guard_name,
        "guard_phone": latest.guard_phone,
        "latest_issued_at": latest.issued_at,
        "days_ago": days_ago,
        "is_recent": days_ago is not None and days_ago < 60,
        "total_outstanding_balance": float(total_outstanding),
        "past_issues": history_list,
    }


@guardIssueRouter.get("/{issue_id}", response_model=GuardIssueResponse)
def get_guard_issue_detail(
    issue_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve guard issue receipt details."""
    issue = db.query(GuardIssue).filter(GuardIssue.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Guard issue record not found.")

    verify_branch_access(current_user, issue.branch_id)
    return issue


# Backward-compatibility alias
router = guardIssueRouter
