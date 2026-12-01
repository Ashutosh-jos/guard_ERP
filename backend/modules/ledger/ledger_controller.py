from decimal import Decimal
from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func

from database.database import get_db
from database.models import (
    Branch,
    BranchSettlement,
    GuardIssue,
    PaymentMode,
    GuardIssueStatus,
    User,
    UserRole,
)
from schemas import (
    BranchSettlementCreate,
    BranchSettlementResponse,
    BranchResponse,
    BranchUpdate,
)
from utils.jwt_helper import (
    get_current_user,
    require_ho_admin,
    require_branch_manager_or_ho,
    verify_branch_access,
)
from utils.audit_helper import record_audit

ledgerRouter = APIRouter(prefix="/api/ledger", tags=["Branch Cash Ledger & Settlements"])


@ledgerRouter.get("/branches")
def get_branch_ledger_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    HO_ADMIN and ACCOUNTS see all branches summary.
    BRANCH_MANAGER sees only their own branch.
    """
    query = db.query(Branch)
    if current_user.role == UserRole.BRANCH_MANAGER:
        query = query.filter(Branch.id == current_user.branch_id)

    branches = query.order_by(Branch.name).all()
    results = []

    for b in branches:
        # Calculate statistics
        issues = db.query(GuardIssue).filter(GuardIssue.branch_id == b.id).all()
        total_issued = Decimal("0.00")
        cash_issued = Decimal("0.00")
        salary_issued = Decimal("0.00")
        foc_issued = Decimal("0.00")

        for gi in issues:
            if gi.status == GuardIssueStatus.COMPLETED:
                total_issued += gi.total_amount
                if gi.payment_mode in (PaymentMode.FULL_CASH, PaymentMode.FULL_UPI):
                    cash_issued += gi.total_amount
                elif gi.payment_mode == PaymentMode.SALARY_2_MONTH_SPLIT:
                    salary_issued += gi.total_amount
                elif gi.payment_mode == PaymentMode.FOC:
                    foc_issued += gi.total_amount

        results.append({
            "branch_id": b.id,
            "branch_name": b.name,
            "branch_code": b.code,
            "city": b.city,
            "manager_name": b.manager_name,
            "phone": b.phone,
            "pending_cash_balance": b.pending_cash_balance,
            "total_settled_amount": b.total_settled_amount,
            "total_issued_value": total_issued,
            "cash_issued_value": cash_issued,
            "salary_deduction_value": salary_issued,
            "foc_value": foc_issued,
        })

    return results


@ledgerRouter.get("/settlements", response_model=List[BranchSettlementResponse])
def get_settlements_history(
    branch_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Retrieve branch cash settlement history.
    Branch Manager view is scoped to their branch.
    """
    query = db.query(BranchSettlement)

    if current_user.role == UserRole.BRANCH_MANAGER:
        query = query.filter(BranchSettlement.branch_id == current_user.branch_id)
    elif branch_id:
        query = query.filter(BranchSettlement.branch_id == branch_id)

    return query.order_by(BranchSettlement.id.desc()).all()


@ledgerRouter.post("/settle", response_model=BranchSettlementResponse, status_code=status.HTTP_201_CREATED)
def settle_branch_cash_balance(
    payload: BranchSettlementCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),  # HO_ADMIN exclusively!
):
    """
    EXCLUSIVE HO_ADMIN ACTION: Settle / zero-out branch pending cash balance.
    Branch Manager is strictly forbidden (403).
    Atomically updates branches.pending_cash_balance and writes branch_settlements & audit_logs.
    """
    if payload.amount_settled <= Decimal("0.00"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Settlement amount must be greater than zero."
        )

    branch = db.query(Branch).filter(Branch.id == payload.branch_id).first()
    if not branch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Branch not found.")

    try:
        branch_locked = db.query(Branch).filter(Branch.id == payload.branch_id).with_for_update().first()
        prev_balance = branch_locked.pending_cash_balance

        if payload.amount_settled > prev_balance:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Settlement amount (₹{payload.amount_settled}) cannot exceed pending cash balance (₹{prev_balance})."
            )

        new_balance = prev_balance - payload.amount_settled
        branch_locked.pending_cash_balance = new_balance
        branch_locked.total_settled_amount += payload.amount_settled

        settlement = BranchSettlement(
            branch_id=branch_locked.id,
            previous_balance=prev_balance,
            amount_settled=payload.amount_settled,
            remaining_balance=new_balance,
            payment_ref_no=payload.payment_ref_no.strip(),
            payment_mode=payload.payment_mode or "BANK_TRANSFER",
            remarks=payload.remarks.strip() if payload.remarks else None,
            settled_by=current_user.id,
            settled_at=datetime.utcnow(),
        )
        db.add(settlement)
        db.flush()

        record_audit(
            db,
            action="SETTLE_BRANCH_CASH",
            module="LEDGER",
            actor=current_user,
            branch_id=branch_locked.id,
            details={
                "settlement_id": settlement.id,
                "amount_settled": str(payload.amount_settled),
                "previous_balance": str(prev_balance),
                "remaining_balance": str(new_balance),
                "payment_ref_no": settlement.payment_ref_no,
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(settlement)
    return settlement


@ledgerRouter.patch("/branches/{branch_id}", response_model=BranchResponse)
def update_branch_contact(
    branch_id: int,
    payload: BranchUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho),
):
    """
    Update a branch's Manager Name or WhatsApp Phone Number.
    Allows testing reminders directly on user's own WhatsApp number.
    """
    verify_branch_access(current_user, branch_id)
    branch = db.query(Branch).filter(Branch.id == branch_id).first()
    if not branch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Branch not found.")

    try:
        if payload.phone is not None:
            branch.phone = payload.phone.strip()
        if payload.manager_name is not None:
            branch.manager_name = payload.manager_name.strip()

        record_audit(
            db,
            action="UPDATE_BRANCH_CONTACT",
            module="LEDGER",
            actor=current_user,
            branch_id=branch.id,
            details={
                "branch_id": branch.id,
                "new_phone": branch.phone,
                "new_manager_name": branch.manager_name,
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(branch)
    return branch


@ledgerRouter.get("/branches/{branch_id}/statement")
def get_branch_ledger_statement(
    branch_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho),
):
    """
    Returns a unified, chronological date-wise passbook/ledger statement for a branch.
    Combines:
    - Cash collections from Guard Issues (FULL_CASH or cash_paid_now in PARTIAL_CASH_AND_SALARY)
    - Cash settlements deposited with HO
    Computes running pending balance.
    """
    verify_branch_access(current_user, branch_id)
    branch = db.query(Branch).filter(Branch.id == branch_id).first()
    if not branch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Branch not found.")

    # 1. Collect all cash guard issues
    cash_issues = (
        db.query(GuardIssue)
        .filter(
            GuardIssue.branch_id == branch_id,
            GuardIssue.status != GuardIssueStatus.REJECTED,
        )
        .all()
    )

    transactions = []

    for gi in cash_issues:
        cash_amt = Decimal("0.00")
        if gi.payment_mode in (PaymentMode.FULL_CASH, PaymentMode.FULL_UPI):
            cash_amt = gi.total_amount
        elif gi.payment_mode == PaymentMode.PARTIAL_CASH_AND_SALARY and gi.cash_paid_now:
            cash_amt = gi.cash_paid_now

        if cash_amt > Decimal("0.00"):
            transactions.append({
                "date": gi.issued_at.isoformat() if gi.issued_at else "",
                "raw_date": gi.issued_at or datetime.min,
                "type": "CASH_COLLECTED",
                "ref_no": f"GI-{gi.id}",
                "description": f"Guard Issue #{gi.guard_ticket_no} - {gi.guard_name} ({gi.payment_mode.value})",
                "credit": float(cash_amt),  # Cash received by branch
                "debit": 0.00,
            })

    # 2. Collect all settlements paid to HO
    settlements = (
        db.query(BranchSettlement)
        .filter(BranchSettlement.branch_id == branch_id)
        .all()
    )

    for st in settlements:
        transactions.append({
            "date": st.settled_at.isoformat() if st.settled_at else "",
            "raw_date": st.settled_at or datetime.min,
            "type": "HO_SETTLEMENT",
            "ref_no": st.payment_ref_no or f"ST-{st.id}",
            "description": f"HO Cash Settlement ({st.payment_mode or 'BANK_TRANSFER'}" + (f": {st.remarks}" if st.remarks else "") + ")",
            "credit": 0.00,
            "debit": float(st.amount_settled),  # Paid/settled to HO
            "settlement_id": st.id,
            "payment_ref_no": st.payment_ref_no,
            "payment_mode": st.payment_mode,
            "remarks": st.remarks,
        })

    # Sort transactions chronologically
    transactions.sort(key=lambda x: x["raw_date"])

    # Compute running balance
    running_balance = Decimal("0.00")
    cleaned_transactions = []
    for t in transactions:
        running_balance += Decimal(str(t["credit"])) - Decimal(str(t["debit"]))
        t["running_balance"] = float(running_balance)
        del t["raw_date"]
        cleaned_transactions.append(t)

    return {
        "branch_id": branch.id,
        "branch_code": branch.code,
        "branch_name": branch.name,
        "city": branch.city,
        "manager_name": branch.manager_name,
        "coordinator_name": branch.office_coordinator_name,
        "current_pending_balance": float(branch.pending_cash_balance),
        "total_settled_amount": float(branch.total_settled_amount),
        "statement": cleaned_transactions,
    }


# Backward-compatibility alias
router = ledgerRouter
