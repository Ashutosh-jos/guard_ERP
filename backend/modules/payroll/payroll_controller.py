import io
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

from database.database import get_db
from database.models import SalaryDeduction, Branch, User, UserRole, SalaryDeductionStatus
from schemas import SalaryDeductionResponse, SalaryDeductionStatusUpdate
from utils.jwt_helper import get_current_user, require_accounts_or_ho
from utils.audit_helper import record_audit

payrollRouter = APIRouter(prefix="/api/payroll", tags=["Payroll & Salary Deductions"])


@payrollRouter.get("/deductions", response_model=List[SalaryDeductionResponse])
def list_salary_deductions(
    month: Optional[str] = Query(None, regex="^\\d{4}-\\d{2}$"),
    branch_id: Optional[int] = None,
    status_filter: Optional[SalaryDeductionStatus] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    List salary deductions.
    Filterable by Month (YYYY-MM), Branch, or Status (PENDING/DEDUCTED/FNF_RECOVERY).
    """
    query = db.query(SalaryDeduction)

    if current_user.role == UserRole.BRANCH_MANAGER:
        query = query.filter(SalaryDeduction.branch_id == current_user.branch_id)
    elif branch_id:
        query = query.filter(SalaryDeduction.branch_id == branch_id)

    if month:
        query = query.filter(SalaryDeduction.deduction_month == month)

    if status_filter:
        query = query.filter(SalaryDeduction.status == status_filter)

    return query.order_by(SalaryDeduction.deduction_month.desc(), SalaryDeduction.id.desc()).all()


@payrollRouter.patch("/deductions/{deduction_id}/status", response_model=SalaryDeductionResponse)
def update_salary_deduction_status(
    deduction_id: int,
    payload: SalaryDeductionStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_accounts_or_ho),
):
    """
    ACCOUNTS / HO_ADMIN: Mark deduction as DEDUCTED or flag absconding guard as FNF_RECOVERY.
    """
    deduction = db.query(SalaryDeduction).filter(SalaryDeduction.id == deduction_id).first()
    if not deduction:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Salary deduction record not found.")

    try:
        old_status = deduction.status
        deduction.status = payload.status

        record_audit(
            db,
            action="UPDATE_PAYROLL_STATUS",
            module="PAYROLL",
            actor=current_user,
            branch_id=deduction.branch_id,
            details={
                "deduction_id": deduction.id,
                "guard_ticket_no": deduction.guard_ticket_no,
                "old_status": old_status.value,
                "new_status": deduction.status.value,
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(deduction)
    return deduction


@payrollRouter.get("/export-excel")
def export_payroll_excel(
    month: Optional[str] = Query(None, regex="^\\d{4}-\\d{2}$"),
    branch_id: Optional[int] = None,
    status_filter: Optional[SalaryDeductionStatus] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_accounts_or_ho),
):
    """
    1-Click Monthly Salary Deduction Excel export (.xlsx)
    Columns: Guard Ticket No, Guard Name, Branch, Installment (1/2), Deduction Month, Amount (INR), Status.
    """
    query = db.query(SalaryDeduction)
    if branch_id:
        query = query.filter(SalaryDeduction.branch_id == branch_id)
    if month:
        query = query.filter(SalaryDeduction.deduction_month == month)
    if status_filter:
        query = query.filter(SalaryDeduction.status == status_filter)

    records = query.order_by(SalaryDeduction.deduction_month.desc(), SalaryDeduction.guard_ticket_no).all()

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = f"Payroll {month or 'All'}"

    # Headers
    headers = [
        "Guard Ticket No",
        "Guard Name",
        "Branch",
        "Installment (1/2)",
        "Deduction Month",
        "Amount (INR)",
        "Status",
    ]
    ws.append(headers)

    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    center_align = Alignment(horizontal="center", vertical="center")
    thin_border = Border(
        left=Side(style='thin', color='D1D5DB'),
        right=Side(style='thin', color='D1D5DB'),
        top=Side(style='thin', color='D1D5DB'),
        bottom=Side(style='thin', color='D1D5DB'),
    )

    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = center_align

    # Data Rows
    for row_idx, r in enumerate(records, start=2):
        branch_name = r.branch.name if r.branch else f"Branch #{r.branch_id}"
        row_values = [
            r.guard_ticket_no,
            r.guard_name,
            branch_name,
            f"{r.installment_number}/2",
            r.deduction_month,
            float(r.amount),
            r.status.value,
        ]
        ws.append(row_values)

        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=row_idx, column=col_idx)
            cell.border = thin_border
            if col_idx in (1, 4, 5, 7):
                cell.alignment = center_align
            elif col_idx == 6:
                cell.number_format = '₹#,##0.00'

    # Auto-adjust column widths
    for col in ws.columns:
        max_len = max(len(str(cell.value or '')) for cell in col)
        col_letter = openpyxl.utils.get_column_letter(col[0].column)
        ws.column_dimensions[col_letter].width = max(max_len + 4, 14)

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)

    filename = f"Uniform_Salary_Deductions_{month or 'export'}.xlsx"
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


# Backward-compatibility alias
router = payrollRouter
