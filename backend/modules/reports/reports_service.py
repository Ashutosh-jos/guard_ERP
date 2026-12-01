import os
import openpyxl
from io import BytesIO
from datetime import datetime
from decimal import Decimal
from typing import Optional, Dict, Any, List
from fastapi import HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func

from database.models import (
    Branch,
    MasterInventory,
    BranchInventory,
    Dispatch,
    DispatchItem,
    DispatchStatus,
    GuardIssue,
    GuardStatus,
    SalaryDeduction,
    SalaryDeductionStatus,
    User,
    UserRole
)

BRANCH_SHEET_MAP = [
    ('indore', 'Indore'), ('bhopal', 'Bhopal'), ('pithampur', 'Pithampur'),
    ('ahmedabad', 'Ahmedabad'), ('ankleshwar', 'Ankleshwar'), ('gwalior', 'Gwalior'),
    ('jabalpur', 'Jabalpur'), ('raipur', 'Raipur'), ('jaipur', 'Jaipur'),
    ('delhi', 'Delhi NCR'), ('lucknow', 'Lucknow'), ('pune', 'Pune')
]

_EXCEL_AUDIT_CACHE: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}


def find_excel_file() -> Optional[str]:
    candidates = [
        os.path.join(os.path.dirname(__file__), "..", "..", "data", "Review-Uniform Stock & Side wise Report 26-27.xlsx"),
        os.path.join(os.path.dirname(__file__), "..", "data", "Review-Uniform Stock & Side wise Report 26-27.xlsx"),
        os.path.join(os.getcwd(), "backend", "data", "Review-Uniform Stock & Side wise Report 26-27.xlsx"),
        os.path.join(os.getcwd(), "data", "Review-Uniform Stock & Side wise Report 26-27.xlsx"),
    ]
    for p in candidates:
        norm = os.path.normpath(p)
        if os.path.exists(norm):
            return norm
    return None


def map_branch_to_sheet(branch_name: str) -> Optional[str]:
    b_clean = branch_name.lower()
    for k, v in BRANCH_SHEET_MAP:
        if k in b_clean:
            return v
    return None


def get_month_columns(sheet_name: str, month_key: str):
    is_indore = 'indore' in sheet_name.lower()
    if is_indore:
        col_map = {
            '2026-04': {'opening': 3, 'received': None, 'closing': 4, 'amount': 5, 'distributed': 6},
            '2026-05': {'opening': 8, 'received': 9, 'closing': 10, 'amount': 11, 'distributed': 12},
            '2026-06': {'opening': 14, 'received': 15, 'closing': 16, 'amount': 17, 'distributed': 18},
            '2026-07': {'opening': 20, 'received': 21, 'closing': 22, 'amount': 23, 'distributed': 24},
        }
    else:
        col_map = {
            '2026-04': {'opening': 3, 'received': 4, 'closing': 5, 'amount': 6, 'distributed': 7},
            '2026-05': {'opening': 9, 'received': 10, 'closing': 11, 'amount': 12, 'distributed': 13},
            '2026-06': {'opening': 15, 'received': 16, 'closing': 17, 'amount': 18, 'distributed': 19},
            '2026-07': {'opening': 21, 'received': 22, 'closing': 23, 'amount': 24, 'distributed': 25},
        }
    return col_map.get(month_key, col_map['2026-07'])


def _preload_excel_cache_if_needed():
    global _EXCEL_AUDIT_CACHE
    if _EXCEL_AUDIT_CACHE:
        return
    excel_path = find_excel_file()
    if not excel_path:
        return

    try:
        wb = openpyxl.load_workbook(excel_path, read_only=True, data_only=True)
        for _, sheet_name in BRANCH_SHEET_MAP:
            if sheet_name not in wb.sheetnames:
                continue
            ws = wb[sheet_name]
            sheet_rows = list(ws.iter_rows(values_only=True))
            _EXCEL_AUDIT_CACHE[sheet_name] = {}

            for m_key in ['2026-04', '2026-05', '2026-06', '2026-07']:
                cols = get_month_columns(sheet_name, m_key)
                m_rows = []

                for r in sheet_rows[3:]:
                    if not r or len(r) < 3 or not r[1]:
                        continue
                    item_name = str(r[1]).strip()
                    if any(k in item_name.lower() for k in ['total', 'amount', 'cash', 'salary', 'received', 'balance', 'joining', '5177']):
                        continue

                    def to_num(idx):
                        if idx is None or len(r) <= idx or r[idx] is None:
                            return 0
                        try:
                            clean_str = str(r[idx]).replace(',', '').strip()
                            return int(float(clean_str)) if clean_str else 0
                        except Exception:
                            return 0

                    def to_float(idx):
                        if idx is None or len(r) <= idx or r[idx] is None:
                            return 0.0
                        try:
                            clean_str = str(r[idx]).replace(',', '').strip()
                            return float(clean_str) if clean_str else 0.0
                        except Exception:
                            return 0.0

                    rate = to_float(2)
                    opening = to_num(cols['opening'])
                    received = to_num(cols['received'])
                    closing = to_num(cols['closing'])
                    distributed = to_num(cols['distributed'])
                    closing_val = float(round(Decimal(str(rate * closing)), 2))

                    name_lower = item_name.lower()
                    is_wearable = any(w in name_lower for w in ['shirt', 'pant', 'trouser', 'shoe', 'boot', 'jacket', 'sweater', 't-shirt', 'ceremonial', 'fire'])
                    size = 'Unassigned' if is_wearable else 'Free'

                    m_rows.append({
                        "master_item_id": 0,
                        "item_name": item_name,
                        "size": size,
                        "rate": float(rate),
                        "opening": opening,
                        "received": received,
                        "distributed": distributed,
                        "closing": closing,
                        "closing_value": closing_val,
                        "returned_used_qty": 0
                    })
                _EXCEL_AUDIT_CACHE[sheet_name][m_key] = m_rows
    except Exception as e:
        print(f"[Reports Cache] Failed to preload Excel audit sheet: {e}")


def get_monthly_stock_data(branch_id: Optional[int], month: str, db: Session, current_user: User) -> Dict[str, Any]:
    if current_user.role == UserRole.BRANCH_MANAGER:
        branch_id = current_user.branch_id

    if not branch_id:
        first_branch = db.query(Branch).order_by(Branch.id).first()
        branch_id = first_branch.id if first_branch else None

    if not branch_id:
        return {"branch": None, "month": month, "rows": [], "summary": {}}

    branch = db.query(Branch).filter(Branch.id == branch_id).first()
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found.")

    _preload_excel_cache_if_needed()

    sheet_name = map_branch_to_sheet(branch.name)
    rows: List[Dict[str, Any]] = []

    # Check if cached Excel data is available for this branch and audited month
    if sheet_name and sheet_name in _EXCEL_AUDIT_CACHE and month in _EXCEL_AUDIT_CACHE[sheet_name]:
        cached_rows = _EXCEL_AUDIT_CACHE[sheet_name][month]
        rows = [dict(r) for r in cached_rows]

    # Fallback to dynamic database query if not in Excel cache
    if not rows:
        inventory_records = (
            db.query(BranchInventory, MasterInventory)
            .join(MasterInventory, BranchInventory.master_item_id == MasterInventory.id)
            .filter(BranchInventory.branch_id == branch_id)
            .order_by(MasterInventory.item_name, MasterInventory.size)
            .all()
        )

        for b_inv, m_item in inventory_records:
            rate = float(m_item.unit_price)

            # Calculate actual received dispatches in the given month for this item
            received_qty = (
                db.query(func.coalesce(func.sum(DispatchItem.qty_sent), 0))
                .join(Dispatch, DispatchItem.dispatch_id == Dispatch.id)
                .filter(
                    Dispatch.branch_id == branch_id,
                    Dispatch.status == DispatchStatus.RECEIVED,
                    DispatchItem.master_item_id == m_item.id,
                    func.strftime('%Y-%m', func.coalesce(Dispatch.received_at, Dispatch.dispatch_date, Dispatch.dispatched_at)) == month
                )
                .scalar()
            ) or 0

            # Calculate actual distributed uniforms to guards in the given month for this item
            distributed_qty = (
                db.query(func.coalesce(func.sum(GuardIssue.quantity), 0))
                .filter(
                    GuardIssue.branch_id == branch_id,
                    GuardIssue.master_item_id == m_item.id,
                    func.strftime('%Y-%m', GuardIssue.issued_at) == month
                )
                .scalar()
            ) or 0

            closing = b_inv.quantity_available
            opening = max(0, closing + distributed_qty - received_qty)
            closing_val = round(rate * closing, 2)

            rows.append({
                "master_item_id": m_item.id,
                "item_name": m_item.item_name,
                "size": m_item.size,
                "rate": rate,
                "opening": opening,
                "received": received_qty,
                "distributed": distributed_qty,
                "closing": closing,
                "closing_value": closing_val,
                "returned_used_qty": b_inv.returned_used_quantity
            })

    tot_opening = sum(r["opening"] for r in rows)
    tot_received = sum(r["received"] for r in rows)
    tot_dist = sum(r["distributed"] for r in rows)
    tot_closing = sum(r["closing"] for r in rows)
    tot_closing_val = round(sum(r["closing_value"] for r in rows), 2)

    summary = {
        "total_items": len(rows),
        "total_opening": tot_opening,
        "total_received": tot_received,
        "total_distributed": tot_dist,
        "total_closing": tot_closing,
        "total_closing_value": tot_closing_val
    }

    return {
        "branch": {
            "id": branch.id,
            "name": branch.name,
            "code": branch.code,
            "state": branch.state,
            "city": branch.city,
            "incharge": branch.manager_name
        },
        "month": month,
        "rows": rows,
        "summary": summary
    }


def get_executive_summary_data(month: Optional[str], db: Session, current_user: User) -> Dict[str, Any]:
    branch_q = db.query(Branch)
    if current_user.role == UserRole.BRANCH_MANAGER:
        branch_q = branch_q.filter(Branch.id == current_user.branch_id)
    branches = branch_q.order_by(Branch.id).all()
    rows = []

    grand_joining = 0
    grand_sales = Decimal("0.00")
    grand_foc = 0
    grand_left = 0
    grand_recovered = Decimal("0.00")
    grand_balance = Decimal("0.00")

    for b in branches:
        issues_q = db.query(GuardIssue).filter(GuardIssue.branch_id == b.id)
        if month and month != "All Time":
            issues_q = issues_q.filter(func.strftime('%Y-%m', GuardIssue.issued_at) == month)
        issues = issues_q.all()

        joining_count = len(issues)
        total_sales = sum((i.total_amount for i in issues), Decimal("0.00"))
        foc_count = sum(1 for i in issues if (i.payment_mode and i.payment_mode.value == 'FOC') or i.total_amount == Decimal("0.00"))
        left_loss_count = sum(1 for i in issues if i.guard_status == GuardStatus.LEFT_LOSS)

        deductions_q = db.query(SalaryDeduction).filter(
            SalaryDeduction.branch_id == b.id,
            SalaryDeduction.status == SalaryDeductionStatus.DEDUCTED
        )
        if month and month != "All Time":
            deductions_q = deductions_q.filter(SalaryDeduction.deduction_month == month)
        deductions = deductions_q.all()

        recovered_amt = sum((d.actual_deducted_amount or d.amount for d in deductions), Decimal("0.00"))
        cash_paid_direct = sum((i.cash_paid_now for i in issues), Decimal("0.00"))
        total_rec = recovered_amt + cash_paid_direct

        pending_bal = total_sales - total_rec
        if pending_bal < Decimal("0.00"):
            pending_bal = Decimal("0.00")

        rows.append({
            "branch_id": b.id,
            "branch_name": b.name,
            "branch_code": b.code,
            "state": b.state,
            "city": b.city,
            "incharge": b.manager_name or b.office_coordinator_name or "N/A",
            "phone": b.phone or b.coordinator_phone or "",
            "joining_count": joining_count,
            "total_sales": float(total_sales),
            "foc_count": foc_count,
            "left_loss_count": left_loss_count,
            "recovered_amount": float(total_rec),
            "pending_balance": float(pending_bal)
        })

        grand_joining += joining_count
        grand_sales += total_sales
        grand_foc += foc_count
        grand_left += left_loss_count
        grand_recovered += total_rec
        grand_balance += pending_bal

    summary = {
        "total_branches": len(branches),
        "total_joining": grand_joining,
        "total_sales": float(grand_sales),
        "total_foc": grand_foc,
        "total_left_loss": grand_left,
        "total_recovered": float(grand_recovered),
        "total_pending_balance": float(grand_balance)
    }

    return {
        "month": month or "All Time (26-27)",
        "rows": rows,
        "summary": summary
    }
