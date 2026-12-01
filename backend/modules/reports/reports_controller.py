import os
import openpyxl
from io import BytesIO
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, Query, HTTPException
from fastapi.responses import StreamingResponse, FileResponse
from sqlalchemy.orm import Session

from database.database import get_db
from database.models import User, UserRole, AuditLog
from utils.jwt_helper import require_branch_manager_or_ho, require_accounts_or_ho
from modules.reports.reports_service import (
    find_excel_file,
    get_monthly_stock_data,
    get_executive_summary_data
)
from modules.reports.master_report_excel import generate_master_review_workbook

reportsRouter = APIRouter(prefix="/api/reports", tags=["Executive Reports"])


@reportsRouter.get("/stock-monthly")
def get_monthly_stock_report(
    branch_id: Optional[int] = None,
    month: str = Query("2026-07", description="Report month (e.g. 2026-04, 2026-05, 2026-06, 2026-07)"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho)
):
    return get_monthly_stock_data(branch_id=branch_id, month=month, db=db, current_user=current_user)


@reportsRouter.get("/stock-monthly/export-excel")
def export_monthly_stock_excel(
    branch_id: Optional[int] = None,
    month: str = Query("2026-07"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho)
):
    report = get_monthly_stock_data(branch_id=branch_id, month=month, db=db, current_user=current_user)

    wb = openpyxl.Workbook()
    ws = wb.active
    b_name = report["branch"]["name"] if report["branch"] else "All Branches"
    ws.title = f"Stock-{report['month']}"

    ws.append([f"BALAJI GROUP - UNIFORM ERP STOCK REPORT: {b_name} ({report['month']})"])
    ws.append([])
    ws.append(["Item Name", "Size Variant", "Rate (INR)", "Opening Stock", "Received", "Distributed", "Closing Stock", "Closing Value (INR)", "Used Returns"])

    for r in report["rows"]:
        ws.append([
            r["item_name"],
            r["size"],
            r["rate"],
            r["opening"],
            r["received"],
            r["distributed"],
            r["closing"],
            r["closing_value"],
            r["returned_used_qty"]
        ])

    ws.append([])
    s = report["summary"]
    ws.append(["TOTAL", "", "", s.get("total_opening", 0), s.get("total_received", 0), s.get("total_distributed", 0), s.get("total_closing", 0), s.get("total_closing_value", 0), ""])

    output = BytesIO()
    wb.save(output)
    output.seek(0)

    # Sanitize branch name to ASCII-safe characters for HTTP headers (removes en-dashes \u2013, special chars)
    safe_b_name = "".join(c if c.isalnum() or c in "._-" else "_" for c in b_name.replace("–", "-").replace("—", "-"))
    filename = f"Uniform_Stock_Report_{safe_b_name}_{month}.xlsx"
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )


@reportsRouter.get("/executive-summary")
def get_executive_summary_report(
    month: Optional[str] = Query(None, description="Optional month filter, e.g. 2026-04, 2026-05, etc."),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho)
):
    return get_executive_summary_data(month=month, db=db, current_user=current_user)


@reportsRouter.get("/executive-summary/export-excel")
def export_executive_summary_excel(
    month: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho)
):
    report = get_executive_summary_data(month=month, db=db, current_user=current_user)

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Executive Summary"

    ws.append(["BALAJI GROUP - UNIFORM ERP HO EXECUTIVE SUMMARY REPORT"])
    ws.append([f"Period: {report['month']}"])
    ws.append([])
    ws.append([
        "Branch Code",
        "Branch Name",
        "State",
        "Incharge Name",
        "Contact Phone",
        "Total Guard Joining",
        "Total Sales (INR)",
        "FOC Uniforms",
        "Left / Loss Guards",
        "Total Recovered (INR)",
        "Pending Balance (INR)"
    ])

    for r in report["rows"]:
        ws.append([
            r["branch_code"],
            r["branch_name"],
            r["state"],
            r["incharge"],
            r["phone"],
            r["joining_count"],
            r["total_sales"],
            r["foc_count"],
            r["left_loss_count"],
            r["recovered_amount"],
            r["pending_balance"]
        ])

    ws.append([])
    s = report["summary"]
    ws.append([
        "TOTAL",
        f"{s['total_branches']} Branches",
        "",
        "",
        "",
        s["total_joining"],
        s["total_sales"],
        s["total_foc"],
        s["total_left_loss"],
        s["total_recovered"],
        s["total_pending_balance"]
    ])

    output = BytesIO()
    wb.save(output)
    output.seek(0)

    filename = f"Balaji_HO_Executive_Summary_{datetime.now().strftime('%Y%m%d')}.xlsx"
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


@reportsRouter.get("/master-review-excel")
def export_master_review_excel(
    fy_start_year: int = Query(2026, description="Financial Year Start Year (e.g. 2026 for FY 2026-27)"),
    month: Optional[str] = Query(None, description="Selected month (e.g. 2026-04, 2026-05, 2026-11)"),
    filter_mode: str = Query("single", description="Filter mode: 'single' (only selected month) or 'cumulative' (Apr up to selected month)"),
    include_sizes: bool = Query(False, description="Whether to include size breakdown in branch stock sheets"),
    up_to_month: Optional[str] = Query(None, description="Alias for month for backward compatibility"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_accounts_or_ho)
):
    # Only HO Super Admin or Accounts are authorized to download the complete 26-sheet workbook
    if current_user.role not in [UserRole.HO_ADMIN, UserRole.ACCOUNTS]:
        raise HTTPException(
            status_code=403,
            detail="Access Denied: Only Head Office Super Admin or Accounts can generate the Master 26-Sheet Review Excel."
        )

    # Resolve target month (accept either 'month' or 'up_to_month')
    target_month = month or up_to_month or "2026-07"
    norm_filter_mode = "cumulative" if str(filter_mode).lower().strip() in ["cumulative", "upto"] else "single"
    fy_suffix = f"FY{str(fy_start_year)[-2:]}-{str(fy_start_year+1)[-2:]}"
    
    # Map target month to clean name for filename
    month_names_map = {
        f"{fy_start_year}-04": "April",
        f"{fy_start_year}-05": "May",
        f"{fy_start_year}-06": "June",
        f"{fy_start_year}-07": "July",
        f"{fy_start_year}-08": "August",
        f"{fy_start_year}-09": "September",
        f"{fy_start_year}-10": "October",
        f"{fy_start_year}-11": "November",
        f"{fy_start_year}-12": "December",
        f"{fy_start_year+1}-01": "January",
        f"{fy_start_year+1}-02": "February",
        f"{fy_start_year+1}-03": "March",
    }
    month_name = month_names_map.get(target_month, target_month.replace("-", "_"))
    mode_tag = "single" if norm_filter_mode == "single" else "upto"
    granularity_tag = "sizes" if include_sizes else "items"

    # Exact standard filename requested by company
    filename = f"Review-Uniform_Report_{fy_suffix}_{month_name}_{mode_tag}_{granularity_tag}.xlsx"

    # Log to audit trail
    actor_role_str = current_user.role.value if hasattr(current_user.role, "value") else str(current_user.role)
    audit_entry = AuditLog(
        action="EXPORT_MASTER_26_SHEET_EXCEL",
        module="REPORTS",
        actor_id=current_user.id,
        actor_role=actor_role_str,
        branch_id=current_user.branch_id,
        details=f"Master 26-sheet review workbook generated for {fy_suffix} month={target_month} mode={norm_filter_mode} (include_sizes={include_sizes})"
    )
    db.add(audit_entry)
    try:
        db.commit()
    except Exception:
        db.rollback()

    # 100% Live DB Generation - Zero Static File Bypass
    wb = generate_master_review_workbook(
        db=db,
        fy_start_year=fy_start_year,
        month=target_month,
        filter_mode=norm_filter_mode,
        include_sizes=include_sizes
    )

    output = BytesIO()
    wb.save(output)
    output.seek(0)

    # Return with explicit no-cache headers so browser never caches stale Excel data
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store, no-cache, must-revalidate",
            "Pragma": "no-cache",
            "Expires": "0"
        }
    )

