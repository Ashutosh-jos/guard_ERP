import io
import re
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

from database.database import get_db
from database.models import (
    Branch,
    GuardIssue,
    GuardIssueItem,
    SalaryDeduction,
    MasterInventory,
    User,
    UserRole,
    PaymentMode,
    GuardIssueStatus,
    SalaryDeductionStatus,
)
from schemas import (
    RecoveryMatrixResponse,
    RecoveryGuardRow,
    MonthlyRecoveryCell,
    RecoveryUpdatePayload,
)
from utils.jwt_helper import get_current_user, require_accounts_or_ho
from utils.audit_helper import record_audit

recoveryRouter = APIRouter(prefix="/api/recovery", tags=["Uniform Issue & Recovery Matrix"])


def parse_flexible_date(val: Any) -> datetime:
    """Parses various date formats from Excel (datetime, 23.09.26, 23/09/2026, 2026-09-23)."""
    if isinstance(val, datetime):
        return val
    if not val:
        return datetime.utcnow()
    val_str = str(val).strip()
    for fmt in ("%d.%m.%y", "%d.%m.%Y", "%d/%m/%y", "%d/%m/%Y", "%Y-%m-%d", "%Y/%m/%d"):
        try:
            return datetime.strptime(val_str, fmt)
        except ValueError:
            pass
    return datetime.utcnow()


def format_month_label(month_str: str) -> str:
    """Converts '2026-04' to 'Apr-26'."""
    try:
        dt = datetime.strptime(month_str, "%Y-%m")
        return dt.strftime("%b-%y")
    except Exception:
        return month_str


def generate_month_sequence(from_month: str, to_month: str) -> List[str]:
    """Generates continuous list of 'YYYY-MM' strings between from_month and to_month."""
    try:
        start_dt = datetime.strptime(from_month, "%Y-%m")
        end_dt = datetime.strptime(to_month, "%Y-%m")
    except Exception:
        now = datetime.utcnow()
        start_dt = datetime(now.year, max(1, now.month - 4), 1)
        end_dt = datetime(now.year, min(12, now.month + 1), 1)

    months = []
    curr = start_dt
    while curr <= end_dt:
        months.append(curr.strftime("%Y-%m"))
        # Advance by 1 month
        if curr.month == 12:
            curr = datetime(curr.year + 1, 1, 1)
        else:
            curr = datetime(curr.year, curr.month + 1, 1)
    return months


@recoveryRouter.get("/matrix", response_model=RecoveryMatrixResponse)
def get_recovery_matrix(
    branch_id: Optional[int] = Query(None),
    from_month: Optional[str] = Query(None),
    to_month: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    balance_filter: str = Query("ALL"),  # ALL | PENDING | CLEARED
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns structured Recovery Matrix matching company Excel layout:
    Date | S.No | Ticket No | Name-Employee | Client / Unit Name | Item Name | Rate | Installments | Cash | Dynamic Month Columns | Total | Balance | Remarks
    """
    # Scope Branch Manager to own branch
    if current_user.role == UserRole.BRANCH_MANAGER:
        branch_id = current_user.branch_id

    # Default to 5-month window if omitted
    now = datetime.utcnow()
    if not from_month:
        from_month = (now.replace(day=1) if now.month >= 4 else datetime(now.year - 1, 10, 1)).strftime("%Y-04")
    if not to_month:
        to_month = (datetime(now.year, min(12, now.month + 2), 1)).strftime("%Y-%m")

    months_list = generate_month_sequence(from_month, to_month)
    month_labels = [format_month_label(m) for m in months_list]

    # Query Guard Issues
    query = db.query(GuardIssue).filter(GuardIssue.status == GuardIssueStatus.COMPLETED)
    if branch_id:
        query = query.filter(GuardIssue.branch_id == branch_id)

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.filter(
            (GuardIssue.guard_ticket_no.ilike(term))
            | (GuardIssue.guard_name.ilike(term))
            | (GuardIssue.site_name.ilike(term))
            | (GuardIssue.item_summary.ilike(term))
        )

    guard_issues = query.order_by(GuardIssue.issued_at.desc(), GuardIssue.id.desc()).all()

    rows = []
    total_rate_sum = Decimal("0.00")
    total_cash_sum = Decimal("0.00")
    total_recovered_sum = Decimal("0.00")
    total_balance_sum = Decimal("0.00")

    for idx, gi in enumerate(guard_issues, start=1):
        # Fetch associated salary deductions
        deductions = db.query(SalaryDeduction).filter(SalaryDeduction.guard_issue_id == gi.id).all()
        ded_map = {d.deduction_month: d for d in deductions}

        # Build monthly deductions dictionary
        monthly_dict = {}
        total_salary_deducted = Decimal("0.00")

        for m in months_list:
            ded = ded_map.get(m)
            if ded:
                # Use actual_deducted_amount if > 0 or if marked DEDUCTED use scheduled amount
                act_amount = ded.actual_deducted_amount
                if act_amount == Decimal("0.00") and ded.status == SalaryDeductionStatus.DEDUCTED:
                    act_amount = ded.amount
                total_salary_deducted += act_amount

                monthly_dict[m] = {
                    "deduction_id": ded.id,
                    "scheduled_amount": float(ded.amount),
                    "actual_deducted_amount": float(act_amount),
                    "status": ded.status.value,
                }
            else:
                monthly_dict[m] = {
                    "deduction_id": None,
                    "scheduled_amount": 0.0,
                    "actual_deducted_amount": 0.0,
                    "status": None,
                }

        cash_paid = gi.cash_paid_now or Decimal("0.00")
        total_recovered = cash_paid + total_salary_deducted
        rate = gi.total_amount or Decimal("0.00")
        balance = rate - total_recovered

        # Balance filter
        if balance_filter == "PENDING" and balance <= Decimal("0.00"):
            continue
        if balance_filter == "CLEARED" and balance > Decimal("0.00"):
            continue

        # Item description fallback
        item_desc = gi.item_summary
        if not item_desc and gi.items:
            names = [f"{it.master_item.item_name} ({it.master_item.size})" for it in gi.items if it.master_item]
            item_desc = ", ".join(names[:3])
            if len(names) > 3:
                item_desc += "..."
        if not item_desc:
            item_desc = "Standard Uniform Set"

        day_str = gi.issued_at.strftime("%d/%m/%y") if gi.issued_at else "-"

        row = RecoveryGuardRow(
            issue_id=gi.id,
            date=day_str,
            s_no=idx,
            ticket_no=gi.guard_ticket_no,
            employee_name=gi.guard_name,
            client_unit_name=gi.site_name or "-",
            item_name=item_desc,
            rate=rate,
            installments=gi.installment_count or 0,
            cash=cash_paid,
            monthly_deductions=monthly_dict,
            total_recovered=total_recovered,
            balance=balance,
            remarks=gi.remarks,
            branch_id=gi.branch_id,
            branch_name=gi.branch.name if gi.branch else f"Branch #{gi.branch_id}",
            is_legacy_import=gi.is_legacy_import or False,
        )
        rows.append(row)

        total_rate_sum += rate
        total_cash_sum += cash_paid
        total_recovered_sum += total_recovered
        total_balance_sum += balance

    return RecoveryMatrixResponse(
        months=months_list,
        month_labels=month_labels,
        rows=rows,
        summary={
            "total_rows": len(rows),
            "total_rate_sum": float(total_rate_sum),
            "total_cash_sum": float(total_cash_sum),
            "total_recovered_sum": float(total_recovered_sum),
            "total_balance_sum": float(total_balance_sum),
        },
    )


@recoveryRouter.patch("/{issue_id}/update", status_code=status.HTTP_200_OK)
def update_recovery_record(
    issue_id: int,
    payload: RecoveryUpdatePayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_accounts_or_ho),
):
    """
    HO_ADMIN and ACCOUNTS: Allows updating remarks and entering actual monthly deduction amounts.
    """
    gi = db.query(GuardIssue).filter(GuardIssue.id == issue_id).first()
    if not gi:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Guard issue #{issue_id} not found.")

    with db.begin_nested():
        if payload.remarks is not None:
            gi.remarks = payload.remarks.strip()

        if payload.deductions:
            for item in payload.deductions:
                m_str = item.get("month")
                act_amt = Decimal(str(item.get("actual_deducted_amount", 0)))
                new_status = item.get("status", "DEDUCTED")

                # Find or create salary deduction row for that month
                ded = (
                    db.query(SalaryDeduction)
                    .filter(
                        SalaryDeduction.guard_issue_id == gi.id,
                        SalaryDeduction.deduction_month == m_str,
                    )
                    .first()
                )
                if ded:
                    ded.actual_deducted_amount = act_amt
                    if new_status in SalaryDeductionStatus.__members__:
                        ded.status = SalaryDeductionStatus[new_status]
                else:
                    ded = SalaryDeduction(
                        guard_issue_id=gi.id,
                        branch_id=gi.branch_id,
                        guard_ticket_no=gi.guard_ticket_no,
                        guard_name=gi.guard_name,
                        installment_number=1,
                        amount=act_amt,
                        actual_deducted_amount=act_amt,
                        deduction_month=m_str,
                        status=SalaryDeductionStatus[new_status] if new_status in SalaryDeductionStatus.__members__ else SalaryDeductionStatus.DEDUCTED,
                    )
                    db.add(ded)

    record_audit(
        db,
        action="UPDATE_RECOVERY_STATUS",
        module="RECOVERY",
        actor=current_user,
        branch_id=gi.branch_id,
        details={
            "guard_issue_id": gi.id,
            "guard_ticket_no": gi.guard_ticket_no,
            "updated_deductions_count": len(payload.deductions or []),
        },
    )
    db.commit()

    return {"status": "success", "message": f"Updated recovery status for Guard #{gi.guard_ticket_no}."}


@recoveryRouter.get("/export-excel")
def export_recovery_excel(
    branch_id: Optional[int] = Query(None),
    from_month: Optional[str] = Query(None),
    to_month: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    balance_filter: str = Query("ALL"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Generates downloadable .xlsx matching company's official format with live Excel formulas:
    Date, S.No, Ticket No, Name-Employee, Client / Unit Name, Item Name, Rate, Installments, Cash, Dynamic Months, Total, Balance, Remarks
    """
    if current_user.role == UserRole.BRANCH_MANAGER:
        branch_id = current_user.branch_id

    now = datetime.utcnow()
    if not from_month:
        from_month = (now.replace(day=1) if now.month >= 4 else datetime(now.year - 1, 10, 1)).strftime("%Y-04")
    if not to_month:
        to_month = (datetime(now.year, min(12, now.month + 2), 1)).strftime("%Y-%m")

    months_list = generate_month_sequence(from_month, to_month)
    month_labels = [format_month_label(m) for m in months_list]

    query = db.query(GuardIssue).filter(GuardIssue.status == GuardIssueStatus.COMPLETED)
    if branch_id:
        query = query.filter(GuardIssue.branch_id == branch_id)

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.filter(
            (GuardIssue.guard_ticket_no.ilike(term))
            | (GuardIssue.guard_name.ilike(term))
            | (GuardIssue.site_name.ilike(term))
            | (GuardIssue.item_summary.ilike(term))
        )

    guard_issues = query.order_by(GuardIssue.issued_at.desc(), GuardIssue.id.desc()).all()

    # Create openpyxl workbook
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Uniform Recovery Status"

    # Styling definitions
    title_font = Font(name="Calibri", size=14, bold=True, color="1E3A8A")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    month_header_fill = PatternFill(start_color="0284C7", end_color="0284C7", fill_type="solid")
    total_header_fill = PatternFill(start_color="047857", end_color="047857", fill_type="solid")
    balance_header_fill = PatternFill(start_color="B91C1C", end_color="B91C1C", fill_type="solid")

    data_font = Font(name="Calibri", size=10)
    bold_data_font = Font(name="Calibri", size=10, bold=True)
    thin_border = Border(
        left=Side(style="thin", color="D1D5DB"),
        right=Side(style="thin", color="D1D5DB"),
        top=Side(style="thin", color="D1D5DB"),
        bottom=Side(style="thin", color="D1D5DB"),
    )

    # Title Banner
    ws.merge_cells("A1:N1")
    title_cell = ws["A1"]
    branch_title = f" — Branch #{branch_id}" if branch_id else " — All Branches"
    title_cell.value = f"Balaji Security Services Pvt. Ltd. | Uniform Issue & Recovery Status{branch_title}"
    title_cell.font = title_font
    title_cell.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[1].height = 28

    # Headers list
    static_headers_left = [
        "Date",
        "S.No",
        "Ticket No",
        "Name-Employee",
        "Client / Unit Name",
        "Item Name",
        "Rate",
        "Installments",
        "Cash",
    ]
    headers = static_headers_left + month_labels + ["Total", "Balance", "Remarks"]

    ws.append([])  # Row 2 blank
    ws.append(headers)  # Row 3 headers
    ws.row_dimensions[3].height = 24

    # Apply Header Styles
    for col_idx, h_text in enumerate(headers, start=1):
        cell = ws.cell(row=3, column=col_idx)
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = thin_border

        if h_text in month_labels:
            cell.fill = month_header_fill
        elif h_text == "Total":
            cell.fill = total_header_fill
        elif h_text == "Balance":
            cell.fill = balance_header_fill
        else:
            cell.fill = header_fill

    current_row = 4
    for idx, gi in enumerate(guard_issues, start=1):
        deductions = db.query(SalaryDeduction).filter(SalaryDeduction.guard_issue_id == gi.id).all()
        ded_map = {d.deduction_month: d for d in deductions}

        # Calculate row figures
        cash_val = float(gi.cash_paid_now or 0.0)
        rate_val = float(gi.total_amount or 0.0)

        # Monthly deduction values
        monthly_vals = []
        for m in months_list:
            ded = ded_map.get(m)
            if ded:
                amt = float(ded.actual_deducted_amount)
                if amt == 0.0 and ded.status == SalaryDeductionStatus.DEDUCTED:
                    amt = float(ded.amount)
                monthly_vals.append(amt)
            else:
                monthly_vals.append(0.0)

        total_rec = cash_val + sum(monthly_vals)
        bal_val = rate_val - total_rec

        if balance_filter == "PENDING" and bal_val <= 0.0:
            continue
        if balance_filter == "CLEARED" and bal_val > 0.0:
            continue

        item_desc = gi.item_summary
        if not item_desc and gi.items:
            item_desc = ", ".join([it.master_item.item_name for it in gi.items if it.master_item][:3])
        if not item_desc:
            item_desc = "Standard Uniform Set"

        day_str = gi.issued_at.strftime("%d.%m.%y") if gi.issued_at else "-"

        # Excel Column coordinate references
        rate_col_letter = get_column_letter(7)  # G
        cash_col_letter = get_column_letter(9)  # I
        first_month_col = get_column_letter(10)  # J
        last_month_col = get_column_letter(9 + len(months_list))
        total_col_letter = get_column_letter(10 + len(months_list))
        bal_col_letter = get_column_letter(11 + len(months_list))

        # Dynamic Excel formulas:
        # Total = SUM(Cash : LastMonth)
        total_formula = f"=SUM({cash_col_letter}{current_row}:{last_month_col}{current_row})"
        # Balance = Rate - Total
        balance_formula = f"={rate_col_letter}{current_row}-{total_col_letter}{current_row}"

        row_data = [
            day_str,
            idx,
            gi.guard_ticket_no,
            gi.guard_name,
            gi.site_name or "-",
            item_desc,
            rate_val,
            gi.installment_count or 0,
            cash_val,
        ] + monthly_vals + [total_formula, balance_formula, gi.remarks or ""]

        ws.append(row_data)

        # Style data cells
        for c_idx in range(1, len(row_data) + 1):
            cell = ws.cell(row=current_row, column=c_idx)
            cell.font = data_font
            cell.border = thin_border
            cell.alignment = Alignment(vertical="center")

            # Currency format for Rate, Cash, Months, Total, Balance
            if c_idx in (7, 9) or (10 <= c_idx <= 9 + len(months_list)) or c_idx in (10 + len(months_list), 11 + len(months_list)):
                cell.number_format = "₹#,##0.00"
                cell.alignment = Alignment(horizontal="right", vertical="center")

            if c_idx == 2:  # S.No
                cell.alignment = Alignment(horizontal="center", vertical="center")

            if c_idx in (10 + len(months_list), 11 + len(months_list)):
                cell.font = bold_data_font

        current_row += 1

    # Auto-adjust column widths
    for col in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            if cell.row == 1:
                continue
            val_s = str(cell.value or "")
            if len(val_s) > max_len:
                max_len = len(val_s)
        ws.column_dimensions[col_letter].width = max(max_len + 3, 11)

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)

    filename = f"Uniform_Recovery_Matrix_{from_month}_to_{to_month}.xlsx"
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@recoveryRouter.post("/bulk-import", status_code=status.HTTP_200_OK)
async def bulk_import_recovery_sheet(
    file: UploadFile = File(...),
    branch_id: int = Form(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_accounts_or_ho),
):
    """
    HO_ADMIN and ACCOUNTS: Bulk import legacy Uniform Issue and Recovery status Excel sheets.
    - Matches company format columns: Date, S.No, Ticket No, Name-Employee, Client / Unit Name, Item Name, Rate, Installments, Cash, Dynamic Month Columns.
    - Creates GuardIssue rows (is_legacy_import=True, status=COMPLETED).
    - Creates SalaryDeduction rows with actual_deducted_amount.
    - DOES NOT deduct live inventory or live cash balance.
    """
    if not file.filename.endswith((".xlsx", ".xls")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file format. Please upload an Excel (.xlsx) file.",
        )

    branch = db.query(Branch).filter(Branch.id == branch_id).first()
    if not branch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Branch ID {branch_id} not found.")

    try:
        content = await file.read()
        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
        ws = wb.active
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Failed to read Excel workbook: {str(e)}")

    rows = list(ws.iter_rows(values_only=True))
    if not rows or len(rows) < 2:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Excel file is empty.")

    # Find header row (search for 'ticket' or 'employee')
    header_row_idx = 0
    header_cells = []
    for r_idx, row in enumerate(rows[:5]):
        row_str = " ".join([str(c or "").lower() for c in row])
        if "ticket" in row_str or "employee" in row_str or "rate" in row_str:
            header_row_idx = r_idx
            header_cells = [str(c or "").strip() for c in row]
            break

    if not header_cells:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Could not detect table headers in Excel.")

    # Map column positions cleanly
    # Header format: Date, S.No, Ticket No, Name-Employee, Client / Unit Name, Item Name, Rate, Installments, (blank), Cash, Month1, Month2, ..., Total, Balance, Remarks
    date_col = None
    ticket_col = None
    name_col = None
    client_col = None
    item_col = None
    rate_col = None
    inst_col = None
    cash_col = None
    remarks_col = None
    month_cols = []  # list of (col_idx, "YYYY-MM")

    for c_idx, raw_val in enumerate(header_cells):
        val = raw_val.lower().replace("-", " ").replace("/", " ").strip()
        if "date" in val and date_col is None:
            date_col = c_idx
        elif "ticket" in val:
            ticket_col = c_idx
        elif "employee" in val or "name" in val and name_col is None and "unit" not in val:
            name_col = c_idx
        elif "client" in val or "unit" in val:
            client_col = c_idx
        elif "item" in val:
            item_col = c_idx
        elif "rate" in val or "amount" in val and rate_col is None:
            rate_col = c_idx
        elif "installment" in val:
            inst_col = c_idx
        elif "cash" in val:
            cash_col = c_idx
        elif "remark" in val:
            remarks_col = c_idx
        else:
            # Check if this header is a date/month (e.g. 2026-04-01, Apr-26, Apr-2026, 01/04/2026)
            try:
                # Try parsing as date
                dt = parse_flexible_date(raw_val)
                month_cols.append((c_idx, dt.strftime("%Y-%m")))
            except Exception:
                pass

    if ticket_col is None or name_col is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mandatory columns 'Ticket No' and 'Name-Employee' not found in Excel headers.",
        )

    imported_count = 0
    skipped_count = 0
    errors = []

    with db.begin_nested():
        for row_idx, row in enumerate(rows[header_row_idx + 1 :], start=header_row_idx + 2):
            ticket_val = str(row[ticket_col] or "").strip()
            name_val = str(row[name_col] or "").strip()

            # Skip empty rows
            if not ticket_val and not name_val:
                continue

            if not ticket_val or not name_val:
                errors.append({"row": row_idx, "error": "Missing Ticket No or Employee Name."})
                skipped_count += 1
                continue

            date_val = parse_flexible_date(row[date_col]) if date_col is not None and date_col < len(row) else datetime.utcnow()
            client_val = str(row[client_col] or "").strip() if client_col is not None and client_col < len(row) else None
            item_val = str(row[item_col] or "Standard Uniform Kit").strip() if item_col is not None and item_col < len(row) else "Standard Uniform Kit"
            remarks_val = str(row[remarks_col] or "").strip() if remarks_col is not None and remarks_col < len(row) else None

            # Rate
            try:
                rate_val = Decimal(str(row[rate_col] or 0)) if rate_col is not None and rate_col < len(row) else Decimal("0.00")
            except Exception:
                rate_val = Decimal("0.00")

            # Installments
            try:
                inst_val = int(row[inst_col] or 0) if inst_col is not None and inst_col < len(row) else 0
            except Exception:
                inst_val = 0

            # Cash
            try:
                cash_val = Decimal(str(row[cash_col] or 0)) if cash_col is not None and cash_col < len(row) else Decimal("0.00")
            except Exception:
                cash_val = Decimal("0.00")

            # Determine payment mode
            if cash_val >= rate_val and rate_val > Decimal("0.00"):
                p_mode = PaymentMode.FULL_CASH
            elif cash_val > Decimal("0.00") and inst_val > 0:
                p_mode = PaymentMode.PARTIAL_CASH_AND_SALARY
            elif inst_val > 0:
                p_mode = PaymentMode.SALARY_2_MONTH_SPLIT
            else:
                p_mode = PaymentMode.FULL_CASH

            # Create legacy Guard Issue
            legacy_issue = GuardIssue(
                branch_id=branch.id,
                guard_ticket_no=ticket_val,
                guard_name=name_val,
                guard_phone=None,
                site_name=client_val,
                total_amount=rate_val,
                cash_paid_now=cash_val,
                installment_count=inst_val,
                item_summary=item_val,
                remarks=remarks_val,
                is_legacy_import=True,
                payment_mode=p_mode,
                status=GuardIssueStatus.COMPLETED,
                issued_at=date_val,
                issued_by=current_user.id,
            )
            db.add(legacy_issue)
            db.flush()

            # Create salary deductions for any month columns that have deductions
            inst_num = 1
            for m_col_idx, m_str in month_cols:
                if m_col_idx < len(row):
                    cell_v = row[m_col_idx]
                    try:
                        ded_amt = Decimal(str(cell_v or 0)) if cell_v is not None else Decimal("0.00")
                    except Exception:
                        ded_amt = Decimal("0.00")

                    if ded_amt > Decimal("0.00"):
                        ded_row = SalaryDeduction(
                            guard_issue_id=legacy_issue.id,
                            branch_id=branch.id,
                            guard_ticket_no=ticket_val,
                            guard_name=name_val,
                            installment_number=inst_num,
                            amount=ded_amt,
                            actual_deducted_amount=ded_amt,
                            deduction_month=m_str,
                            status=SalaryDeductionStatus.DEDUCTED,
                            created_at=date_val,
                        )
                        db.add(ded_row)
                        inst_num += 1

            imported_count += 1

    record_audit(
        db,
        action="BULK_IMPORT_RECOVERY_SHEET",
        module="RECOVERY",
        actor=current_user,
        branch_id=branch.id,
        details={
            "branch_id": branch.id,
            "imported_count": imported_count,
            "skipped_count": skipped_count,
            "errors_count": len(errors),
        },
    )
    db.commit()

    return {
        "status": "success",
        "imported_count": imported_count,
        "skipped_count": skipped_count,
        "errors": errors,
        "message": f"Successfully imported {imported_count} recovery records for {branch.name}.",
    }


# Backward-compatibility alias
router = recoveryRouter
