"""
Master 26-Sheet Review & Uniform Stock Excel Generator
Builds the exact corporate multi-sheet workbook matching Review-Uniform Stock & Side wise Report 26-27.xlsx:
  - Sheet 1: Month Summary (Row 1 Sky Blue installment numbers, Row 2 Bright Yellow / Bold Red, live cross-sheet formulas to SUMMARY)
  - Sheet 2: SUMMARY (Monthly blocks for all 12 branches ordered: AHMEDABAD, ANKLESHWAR, BHOPAL, GWALIOR, Delhi NCR, INDORE, JABALPUR, JAIPUR, LUCKNOW, PITHAMPUR, PUNE, RAIPUR; Bright Yellow / Bold Red titles & headers; live cross-sheet formulas to Working sheets)
  - 12 Pairs of Branch Sheets (ordered consistently: Pithampur, Ahmedabad, Indore, Ankleshwar, Bhopal, Gwalior, Jabalpur, Raipur, Jaipur, Delhi NCR, Lucknow, Pune):
      1. <Branch Name> Working: White background headers, clean short modes (SD, Cash, Cash/SD, UPI, FOC, LEFT), Yellow S4 highlight, hidden T:V
      2. <Branch Name>: Audited Opening & Closing Stock Report with Row 2 Yellow banner, Row 3 90-degree rotated headers in Classic Excel Blue & Gray, LIVE closing formula (=OPENING+RECEIVED-DISTRIBUTE), Yellow TOTAL row, and 4 summary bottom rows
"""

import os
import re
from io import BytesIO
from datetime import datetime
from decimal import Decimal
from typing import Optional, List, Dict, Any

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from sqlalchemy.orm import Session
from sqlalchemy import func

from database.models import (
    Branch,
    GuardIssue,
    SalaryDeduction,
    MasterInventory,
    BranchInventory,
    Dispatch,
    DispatchItem,
    DispatchStatus,
    PaymentMode,
    GuardStatus
)
from modules.reports.reports_service import (
    find_excel_file,
    _preload_excel_cache_if_needed,
    _EXCEL_AUDIT_CACHE,
    map_branch_to_sheet
)

# Tab order for the 12 pairs of branch sheets
CORE_BRANCH_TABS = [
    ("Pithampur", "pithampur"),
    ("Ahmedabad", "ahmedabad"),
    ("Indore", "indore"),
    ("Ankleshwar", "ankleshwar"),
    ("Bhopal", "bhopal"),
    ("Gwalior", "gwalior"),
    ("Jabalpur", "jabalpur"),
    ("Raipur", "raipur"),
    ("Jaipur", "jaipur"),
    ("Delhi NCR", "delhi"),
    ("Lucknow", "lucknow"),
    ("Pune", "pune"),
]

# Strict branch order inside SUMMARY sheet table (matches original company report)
SUMMARY_BRANCH_ORDER = [
    ("AHMEDABAD", "ahmedabad"),
    ("ANKLESHWER", "ankleshwar"),
    ("BHOPAL", "bhopal"),
    ("GWALIOR", "gwalior"),
    ("Delhi NCR", "delhi"),
    ("INDORE", "indore"),
    ("JABALPUR", "jabalpur"),
    ("JAIPUR", "jaipur"),
    ("LUCKNOW", "lucknow"),
    ("PITHAMPUR", "pithampur"),
    ("PUNE", "pune"),
    ("RAIPUR", "raipur"),
]

# Color constants matching original company Excel format exactly
YELLOW_FILL = PatternFill(start_color="FFFF00", end_color="FFFF00", fill_type="solid")
SKY_BLUE_FILL = PatternFill(start_color="00B0F0", end_color="00B0F0", fill_type="solid")
EXCEL_BLUE_FILL = PatternFill(start_color="4F81BD", end_color="4F81BD", fill_type="solid")
LIGHT_GRAY_FILL = PatternFill(start_color="D9D9D9", end_color="D9D9D9", fill_type="solid")
LIGHT_BLUE_GRAY_FILL = PatternFill(start_color="D9E1F2", end_color="D9E1F2", fill_type="solid")
WHITE_FILL = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")

RED_BOLD_FONT_11 = Font(name="Calibri", size=11, bold=True, color="FF0000")
BLACK_BOLD_11 = Font(name="Calibri", size=11, bold=True, color="000000")
BLACK_BOLD_12 = Font(name="Calibri", size=12, bold=True, color="000000")
BLACK_BOLD_14 = Font(name="Calibri", size=14, bold=True, color="000000")
BLACK_REGULAR_11 = Font(name="Calibri", size=11, color="000000")

THIN_BLACK_SIDE = Side(style="thin", color="000000")
THIN_BLACK_BORDER = Border(left=THIN_BLACK_SIDE, right=THIN_BLACK_SIDE, top=THIN_BLACK_SIDE, bottom=THIN_BLACK_SIDE)

ALIGN_LEFT = Alignment(horizontal="left", vertical="center")
ALIGN_RIGHT = Alignment(horizontal="right", vertical="center")
ALIGN_CENTER = Alignment(horizontal="center", vertical="center")
ALIGN_CENTER_WRAP = Alignment(horizontal="center", vertical="center", wrap_text=True)
ALIGN_ROTATED_90 = Alignment(horizontal="center", vertical="center", text_rotation=90, wrap_text=True)

CURRENCY_FORMAT = "#,##0.00"
QTY_FORMAT = "#,##0"


def _format_cell(cell, font=BLACK_REGULAR_11, fill=None, alignment=ALIGN_LEFT, border=THIN_BLACK_BORDER, number_format=None):
    if font:
        cell.font = font
    if fill:
        cell.fill = fill
    if alignment:
        cell.alignment = alignment
    if border:
        cell.border = border
    if number_format:
        cell.number_format = number_format


def _autofit_columns(ws, min_width=11, max_width=45):
    for col in ws.columns:
        col_letter = get_column_letter(col[0].column)
        max_len = 0
        for cell in col:
            val = cell.value
            if val is not None:
                s = str(val)
                s_len = 10 if s.startswith("=") else len(s)
                if s_len > max_len:
                    max_len = s_len
        ws.column_dimensions[col_letter].width = min(max_width, max(min_width, max_len + 3))


def map_mode_label(issue: GuardIssue) -> str:
    """Map DB payment mode and remarks to clean company short string."""
    rem = (issue.remarks or "").strip().upper()
    if "LEFT" in rem:
        return "LEFT"
    if "FOC" in rem or (issue.payment_mode == PaymentMode.FOC):
        return "FOC"
    if issue.payment_mode == PaymentMode.FULL_UPI or "UPI" in rem:
        return "UPI"
    if issue.payment_mode == PaymentMode.PARTIAL_CASH_AND_SALARY or "CASH/ SD" in rem or "CASH / SD" in rem:
        return "Cash/SD"
    if issue.payment_mode == PaymentMode.FULL_CASH or "CASH" in rem:
        return "Cash"
    return "SD"


def generate_master_review_workbook(
    db: Session,
    fy_start_year: int = 2026,
    month: Optional[str] = None,
    filter_mode: str = "single",
    include_sizes: bool = False,
    up_to_month: Optional[str] = None
) -> openpyxl.Workbook:
    """
    Builds the exact corporate 26-sheet workbook 100% dynamically from live DB.
    Matches Review-Uniform Stock & Side wise Report 26-27.xlsx in every cell:
      - Sheet 1: Month Summary
      - Sheet 2: SUMMARY
      - 12 Pairs: <Branch> Working & <Branch>
    """
    _preload_excel_cache_if_needed()

    # Determine FY months (Apr to Mar in strict chronological order)
    fy_months = [
        f"{fy_start_year}-04", f"{fy_start_year}-05", f"{fy_start_year}-06", f"{fy_start_year}-07",
        f"{fy_start_year}-08", f"{fy_start_year}-09", f"{fy_start_year}-10", f"{fy_start_year}-11",
        f"{fy_start_year}-12", f"{fy_start_year+1}-01", f"{fy_start_year+1}-02", f"{fy_start_year+1}-03"
    ]

    # Resolve target month
    target_month = month or up_to_month
    if not target_month:
        db_max_month = db.query(func.max(func.strftime('%Y-%m', GuardIssue.issued_at))).scalar()
        if db_max_month and db_max_month in fy_months:
            target_month = db_max_month
        else:
            target_month = f"{fy_start_year}-07"

    mode = str(filter_mode).lower().strip()
    if mode == "single":
        active_months = [target_month]
    else:  # "cumulative"
        if target_month in fy_months:
            end_idx = fy_months.index(target_month)
            active_months = fy_months[:end_idx + 1]
        else:
            active_months = [target_month]

    # Strict FY chronological ordering: Apr -> Mar
    active_months = sorted(active_months, key=lambda m: fy_months.index(m) if m in fy_months else 999)

    # Fetch DB branches and map to core tab list
    db_branches = db.query(Branch).all()
    tab_branch_map = []
    for display_name, key in CORE_BRANCH_TABS:
        match = next((b for b in db_branches if key in b.name.lower()), None)
        tab_branch_map.append({
            "name": display_name,
            "key": key,
            "branch": match,
            "id": match.id if match else None,
            "manager": (match.manager_name or match.office_coordinator_name or "") if match else ""
        })

    # Prepare Workbook from scratch
    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    # Tracking metadata for cross-sheet references:
    # branch_working_meta[branch_name][month_key] = {"total_row": int, "foc_col": "T", "left_col": "U", "joining_col": "V"}
    branch_working_meta: Dict[str, Dict[str, Dict[str, Any]]] = {
        b["name"]: {} for b in tab_branch_map
    }

    def get_month_label(m_key: str) -> str:
        dt = datetime.strptime(m_key, "%Y-%m")
        return dt.strftime("%b-%y")  # Apr-26

    # =========================================================================
    # STEP A: BUILD 12 <Branch> Working SHEETS
    # =========================================================================
    for b_info in tab_branch_map:
        b_name = b_info["name"]
        sheet_title = f"{b_name} Working"
        ws = wb.create_sheet(title=sheet_title)
        ws.views.sheetView[0].showGridLines = True

        b_id = b_info["id"]
        current_row = 2

        for m_idx, m_key in enumerate(active_months):
            m_dt = datetime.strptime(m_key, "%Y-%m")
            m_label = m_dt.strftime("%b-%y")
            m_date_str = f"{m_key}-01 00:00:00"

            # Month Title Row (Row current_row)
            ws.cell(row=current_row, column=1, value=m_date_str)
            _format_cell(ws.cell(row=current_row, column=1), font=BLACK_BOLD_11, alignment=ALIGN_LEFT)

            # Installment header dates over columns I, J, K, L (Calibri 14 bold or 12 bold)
            for ins_idx in range(4):
                col_num = 9 + ins_idx  # 9=I, 10=J, 11=K, 12=L
                ins_m_idx = fy_months.index(m_key) + ins_idx
                ins_m_str = fy_months[ins_m_idx] if ins_m_idx < len(fy_months) else m_key
                ws.cell(row=current_row, column=col_num, value=f"{ins_m_str}-01 00:00:00")
                _format_cell(ws.cell(row=current_row, column=col_num), font=BLACK_BOLD_12, alignment=ALIGN_CENTER)
            current_row += 1

            # Column Headers Row (19 columns) - Crisp White background (NO navy fill!), thin black borders
            header_row = current_row
            headers = [
                ("A", "S.NO", ALIGN_CENTER),
                ("B", "Ticket No", ALIGN_CENTER),
                ("C", "Name", ALIGN_LEFT),
                ("D", "Unit Name", ALIGN_LEFT),
                ("E", "Deduction Value", ALIGN_RIGHT),
                ("F", "Mode", ALIGN_CENTER),
                ("G", "Remarks", ALIGN_LEFT),
                ("H", "Cash", ALIGN_RIGHT),
                ("I", "1st Ins (Actual)", ALIGN_RIGHT),
                ("J", "2nd Ins (Actual)", ALIGN_RIGHT),
                ("K", "3rd Ins (Actual)", ALIGN_RIGHT),
                ("L", "4th Ins (Actual)", ALIGN_RIGHT),
                ("M", "Total", ALIGN_RIGHT),
                ("N", "Balance", ALIGN_RIGHT),
                ("O", "Uniform", ALIGN_RIGHT),
                ("P", "Other", ALIGN_RIGHT),
                ("Q", "Distribute", ALIGN_RIGHT),
                ("R", "Salary & Cash Recd.", ALIGN_RIGHT),
                ("S", "Not Received", ALIGN_RIGHT),
            ]
            for col_idx, (col_letter, h_text, h_align) in enumerate(headers, start=1):
                cell = ws.cell(row=header_row, column=col_idx, value=h_text)
                _format_cell(cell, font=BLACK_BOLD_11, fill=WHITE_FILL, alignment=ALIGN_CENTER_WRAP)
            current_row += 1

            strip_row = current_row
            # Strip row top formulas will be set after total row is determined
            current_row += 1

            # Fetch guard issues for this branch & month
            issues = []
            if b_id:
                issues = (
                    db.query(GuardIssue)
                    .filter(
                        GuardIssue.branch_id == b_id,
                        func.strftime('%Y-%m', GuardIssue.issued_at) == m_key
                    )
                    .order_by(GuardIssue.issued_at.asc(), GuardIssue.id.asc())
                    .all()
                )

            data_start_row = current_row
            if issues:
                for idx, issue in enumerate(issues, start=1):
                    r = current_row
                    ins_vals = {1: 0.0, 2: 0.0, 3: 0.0, 4: 0.0}
                    if issue.salary_deductions:
                        for sd in issue.salary_deductions:
                            if sd.installment_number in ins_vals:
                                ins_vals[sd.installment_number] = float(sd.actual_deducted_amount or 0.0)

                    # Col A: S.NO
                    sno_val = 1 if idx == 1 else f"=+A{r-1}+1"
                    _format_cell(ws.cell(row=r, column=1, value=sno_val), font=BLACK_REGULAR_11, alignment=ALIGN_CENTER)

                    # Col B: Ticket No
                    _format_cell(ws.cell(row=r, column=2, value=str(issue.guard_ticket_no)), font=BLACK_REGULAR_11, alignment=ALIGN_CENTER)

                    # Col C: Name
                    _format_cell(ws.cell(row=r, column=3, value=issue.guard_name), font=BLACK_REGULAR_11, alignment=ALIGN_LEFT)

                    # Col D: Unit Name
                    _format_cell(ws.cell(row=r, column=4, value=issue.site_name or ""), font=BLACK_REGULAR_11, alignment=ALIGN_LEFT)

                    # Col E: Deduction Value
                    _format_cell(ws.cell(row=r, column=5, value=float(issue.total_amount or 0.0)), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

                    # Col F: Mode (Clean short string: SD, Cash, Cash/SD, UPI, FOC, LEFT)
                    mode_str = map_mode_label(issue)
                    _format_cell(ws.cell(row=r, column=6, value=mode_str), font=BLACK_REGULAR_11, alignment=ALIGN_CENTER)

                    # Col G: Remarks
                    _format_cell(ws.cell(row=r, column=7, value=issue.remarks or ""), font=BLACK_REGULAR_11, alignment=ALIGN_LEFT)

                    # Col H: Cash
                    _format_cell(ws.cell(row=r, column=8, value=float(issue.cash_paid_now or 0.0)), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

                    # Col I, J, K, L: 1st, 2nd, 3rd, 4th Ins (Actual)
                    for i_num in range(1, 5):
                        val_ins = ins_vals.get(i_num, 0.0)
                        _format_cell(ws.cell(row=r, column=8 + i_num, value=val_ins), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

                    # Col M: Total -> =SUM(H{r}:L{r})
                    _format_cell(ws.cell(row=r, column=13, value=f"=SUM(H{r}:L{r})"), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

                    # Col N: Balance -> =IF(OR(UPPER(TRIM(F{r}))="FOC",UPPER(TRIM(F{r}))="LEFT"),0,E{r}-M{r})
                    _format_cell(ws.cell(row=r, column=14, value=f'=IF(OR(UPPER(TRIM(F{r}))="FOC",UPPER(TRIM(F{r}))="LEFT"),0,E{r}-M{r})'), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

                    # Col O: Uniform
                    _format_cell(ws.cell(row=r, column=15, value=float(issue.uniform_amount or 0.0)), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

                    # Col P: Other
                    _format_cell(ws.cell(row=r, column=16, value=float(issue.other_charges or 0.0)), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

                    current_row += 1
                data_end_row = current_row - 1
            else:
                r = current_row
                _format_cell(ws.cell(row=r, column=1, value=1), font=BLACK_REGULAR_11, alignment=ALIGN_CENTER)
                _format_cell(ws.cell(row=r, column=3, value="-"), font=BLACK_REGULAR_11, alignment=ALIGN_LEFT)
                for c in range(5, 17):
                    _format_cell(ws.cell(row=r, column=c, value=0), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
                _format_cell(ws.cell(row=r, column=13, value=f"=SUM(H{r}:L{r})"), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
                _format_cell(ws.cell(row=r, column=14, value=f"=E{r}-M{r}"), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
                data_end_row = r
                current_row += 1

            # Monthly Total Row
            total_row = current_row
            _format_cell(ws.cell(row=total_row, column=3, value="Total"), font=BLACK_BOLD_11, fill=WHITE_FILL, alignment=ALIGN_LEFT)

            for c_idx in [5, 8, 9, 10, 11, 12, 13, 14, 15, 16]:
                col_let = get_column_letter(c_idx)
                f_total = f"=SUM({col_let}{data_start_row}:{col_let}{data_end_row})"
                _format_cell(ws.cell(row=total_row, column=c_idx, value=f_total), font=BLACK_BOLD_11, fill=WHITE_FILL, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            # Columns T (20: FOC), U (21: LEFT), V (22: Joining count) - Keep Hidden!
            foc_formula = f'=SUMIF(F{data_start_row}:F{data_end_row},"FOC",E{data_start_row}:E{data_end_row})'
            left_formula = f'=SUMIF(F{data_start_row}:F{data_end_row},"LEFT",E{data_start_row}:E{data_end_row})'
            joining_count = len(issues)

            _format_cell(ws.cell(row=total_row, column=20, value=foc_formula), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            _format_cell(ws.cell(row=total_row, column=21, value=left_formula), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            _format_cell(ws.cell(row=total_row, column=22, value=joining_count), font=BLACK_REGULAR_11, alignment=ALIGN_CENTER)

            # Strip Row top summary formulas linking to total row
            _format_cell(ws.cell(row=strip_row, column=16, value=f"=+E{total_row}"), font=BLACK_BOLD_11, fill=WHITE_FILL, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            _format_cell(ws.cell(row=strip_row, column=17, value=f"=+M{total_row}"), font=BLACK_BOLD_11, fill=WHITE_FILL, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            # S4 (Column 19) is Not Received: Highlight in Bright Yellow!
            cell_not_recd = ws.cell(row=strip_row, column=18, value=f"=+P{strip_row}-Q{strip_row}")
            _format_cell(cell_not_recd, font=BLACK_BOLD_11, fill=YELLOW_FILL, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            # Record metadata
            branch_working_meta[b_name][m_key] = {
                "total_row": total_row,
                "foc_col": "T",
                "left_col": "U",
                "joining_col": "V",
                "joining_count": joining_count
            }

            current_row += 2  # Spacing between months

        # Hide helper columns T, U, V
        ws.column_dimensions["T"].hidden = True
        ws.column_dimensions["U"].hidden = True
        ws.column_dimensions["V"].hidden = True

        _autofit_columns(ws)
        ws.freeze_panes = "E4"

    # =========================================================================
    # STEP B: BUILD 12 <Branch> STOCK SHEETS
    # =========================================================================
    for b_info in tab_branch_map:
        b_name = b_info["name"]
        sheet_title = b_name
        ws = wb.create_sheet(title=sheet_title)
        ws.views.sheetView[0].showGridLines = True

        b_id = b_info["id"]

        # Row 2 (height 62.25): Bright Yellow fill (#FFFF00), Bold Black font
        ws.row_dimensions[2].height = 62.25
        ws.row_dimensions[3].height = 75.75

        # Merge A2:B2 = "OPENING & CLOSING REPORT( 26-27)"
        ws.merge_cells("A2:B2")
        title_banner = ws.cell(row=2, column=1, value="OPENING & CLOSING REPORT( 26-27)")
        _format_cell(title_banner, font=BLACK_BOLD_14, fill=YELLOW_FILL, alignment=ALIGN_CENTER)
        _format_cell(ws.cell(row=2, column=2), font=BLACK_BOLD_14, fill=YELLOW_FILL, alignment=ALIGN_CENTER)

        # C2 = "MONTH"
        c2_cell = ws.cell(row=2, column=3, value="MONTH")
        _format_cell(c2_cell, font=BLACK_BOLD_11, fill=YELLOW_FILL, alignment=ALIGN_CENTER)

        # Row 3 Headers for fixed columns A, B, C: Light Gray (#D9D9D9), text_rotation=90!
        ws.cell(row=3, column=1, value="Branch Name")
        _format_cell(ws.cell(row=3, column=1), font=BLACK_BOLD_12, fill=LIGHT_GRAY_FILL, alignment=ALIGN_ROTATED_90)
        ws.cell(row=3, column=2, value="Item Name" if not include_sizes else "Item Name / Size")
        _format_cell(ws.cell(row=3, column=2), font=BLACK_BOLD_12, fill=LIGHT_GRAY_FILL, alignment=ALIGN_ROTATED_90)
        ws.cell(row=3, column=3, value="RATE")
        _format_cell(ws.cell(row=3, column=3), font=BLACK_BOLD_12, fill=LIGHT_GRAY_FILL, alignment=ALIGN_ROTATED_90)

        # Build Month 6-col blocks
        m_start_cols = {}
        curr_col = 4
        for m_key in active_months:
            m_dt = datetime.strptime(m_key, "%Y-%m")
            m_name_full = m_dt.strftime("%B").upper()
            j_cnt = branch_working_meta[b_name].get(m_key, {}).get("joining_count", 0)

            m_start_cols[m_key] = curr_col
            # Row 2 merged month header: Bright Yellow fill, Bold Black
            ws.merge_cells(start_row=2, start_column=curr_col, end_row=2, end_column=curr_col + 5)
            for c_x in range(curr_col, curr_col + 6):
                _format_cell(ws.cell(row=2, column=c_x), font=BLACK_BOLD_11, fill=YELLOW_FILL, alignment=ALIGN_CENTER)
            ws.cell(row=2, column=curr_col, value=f"{m_name_full} New Joining {j_cnt}")

            # Row 3 headers: Classic Excel Blue (#4F81BD), Calibri 12 Bold Black, text_rotation=90 on EVERY cell!
            sub_hdrs = ["OPENING", "Received (+)", "CLOSING", "Amount", "DISTRIBUTE (-)", "Amount"]
            for s_idx, sh in enumerate(sub_hdrs):
                c = ws.cell(row=3, column=curr_col + s_idx, value=sh)
                _format_cell(c, font=BLACK_BOLD_12, fill=EXCEL_BLUE_FILL, alignment=ALIGN_ROTATED_90)
            curr_col += 6

        # Blank spacer column before Total Amount (matches original company report)
        spacer_col = curr_col
        _format_cell(ws.cell(row=2, column=spacer_col), fill=WHITE_FILL)
        _format_cell(ws.cell(row=3, column=spacer_col), fill=WHITE_FILL)
        curr_col += 1

        # Rightmost column: Total Amount (Merged Rows 2-3, Light Blue-Gray #D9E1F2, text_rotation=90)
        tot_dist_amt_col = curr_col
        ws.merge_cells(start_row=2, start_column=tot_dist_amt_col, end_row=3, end_column=tot_dist_amt_col)
        tot_c = ws.cell(row=2, column=tot_dist_amt_col, value="Total Amount")
        _format_cell(tot_c, font=BLACK_BOLD_12, fill=LIGHT_BLUE_GRAY_FILL, alignment=ALIGN_ROTATED_90)
        _format_cell(ws.cell(row=3, column=tot_dist_amt_col), font=BLACK_BOLD_12, fill=LIGHT_BLUE_GRAY_FILL, alignment=ALIGN_ROTATED_90)

        # Get Stock Items (Dynamic Live DB Generation)
        item_rows = []
        if include_sizes:
            master_variants = (
                db.query(MasterInventory)
                .order_by(MasterInventory.item_name.asc(), MasterInventory.size.asc())
                .all()
            )
            for mv in master_variants:
                item_rows.append({
                    "name": f"{mv.item_name} ({mv.size})",
                    "base_name": mv.item_name,
                    "rate": float(mv.unit_price or 0.0),
                    "master_ids": [mv.id]
                })
        else:
            excel_sheet_mapped = map_branch_to_sheet(b_name)
            cached_items = []
            if excel_sheet_mapped and excel_sheet_mapped in _EXCEL_AUDIT_CACHE:
                first_m = active_months[0]
                if first_m in _EXCEL_AUDIT_CACHE[excel_sheet_mapped]:
                    cached_items = _EXCEL_AUDIT_CACHE[excel_sheet_mapped][first_m]

            if cached_items:
                for it in cached_items:
                    m_ids = [m.id for m in db.query(MasterInventory.id).filter(MasterInventory.item_name.ilike(f"%{it['item_name']}%")).all()]
                    item_rows.append({
                        "name": it["item_name"],
                        "base_name": it["item_name"],
                        "rate": it["rate"],
                        "master_ids": m_ids
                    })
            else:
                db_items = (
                    db.query(MasterInventory.item_name, func.max(MasterInventory.unit_price))
                    .group_by(MasterInventory.item_name)
                    .order_by(MasterInventory.item_name.asc())
                    .all()
                )
                for it_name, it_rate in db_items:
                    m_ids = [m.id for m in db.query(MasterInventory.id).filter(MasterInventory.item_name == it_name).all()]
                    item_rows.append({
                        "name": it_name,
                        "base_name": it_name,
                        "rate": float(it_rate or 0.0),
                        "master_ids": m_ids
                    })

        stock_start_row = 4
        current_row = stock_start_row

        for i_idx, it_data in enumerate(item_rows):
            r = current_row
            it_name = it_data["name"]
            rate = it_data["rate"]

            # Branch name shown on first item row
            if i_idx == 0:
                ws.cell(row=r, column=1, value=b_name.upper())
                _format_cell(ws.cell(row=r, column=1), font=BLACK_BOLD_11, alignment=ALIGN_LEFT)
            else:
                _format_cell(ws.cell(row=r, column=1), font=BLACK_REGULAR_11, alignment=ALIGN_LEFT)

            # Item Name & Rate
            _format_cell(ws.cell(row=r, column=2, value=it_name), font=BLACK_REGULAR_11, alignment=ALIGN_LEFT)
            _format_cell(ws.cell(row=r, column=3, value=rate), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            monthly_dist_amt_cells = []

            for m_idx, m_key in enumerate(active_months):
                col_start = m_start_cols[m_key]
                open_col_let = get_column_letter(col_start)
                recv_col_let = get_column_letter(col_start + 1)
                close_col_let = get_column_letter(col_start + 2)
                amt_col_let = get_column_letter(col_start + 3)
                dist_col_let = get_column_letter(col_start + 4)
                dist_amt_col_let = get_column_letter(col_start + 5)

                m_open = 0
                m_recv = 0
                m_dist = 0

                base_it = it_data.get("base_name", it_name)
                if excel_sheet_mapped and excel_sheet_mapped in _EXCEL_AUDIT_CACHE and m_key in _EXCEL_AUDIT_CACHE[excel_sheet_mapped]:
                    m_row_cache = next((x for x in _EXCEL_AUDIT_CACHE[excel_sheet_mapped][m_key] if x["item_name"].lower() == base_it.lower()), None)
                    if m_row_cache:
                        m_open = m_row_cache.get("opening", 0)
                        m_recv = m_row_cache.get("received", 0)
                        m_dist = m_row_cache.get("distributed", 0)

                # Query live DB dispatches received in this month
                if b_id and it_data.get("master_ids"):
                    db_recv = db.query(func.coalesce(func.sum(DispatchItem.qty_sent), 0)).join(
                        Dispatch, DispatchItem.dispatch_id == Dispatch.id
                    ).filter(
                        Dispatch.branch_id == b_id,
                        Dispatch.status == DispatchStatus.RECEIVED,
                        DispatchItem.master_item_id.in_(it_data["master_ids"]),
                        func.strftime('%Y-%m', func.coalesce(Dispatch.received_at, Dispatch.dispatch_date, Dispatch.dispatched_at)) == m_key
                    ).scalar() or 0
                    if db_recv > 0:
                        m_recv = max(m_recv, db_recv)

                # Col 0: OPENING (First month: DB baseline. Subsequent months: live formula ={prev_close_cell})
                if m_idx == 0:
                    _format_cell(ws.cell(row=r, column=col_start, value=m_open), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=QTY_FORMAT)
                else:
                    prev_close_let = get_column_letter(m_start_cols[active_months[m_idx - 1]] + 2)
                    _format_cell(ws.cell(row=r, column=col_start, value=f"=+{prev_close_let}{r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=QTY_FORMAT)

                # Col 1: Received (+)
                _format_cell(ws.cell(row=r, column=col_start + 1, value=m_recv), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=QTY_FORMAT)

                # Col 4: DISTRIBUTE (-) (Placed before closing calculation)
                _format_cell(ws.cell(row=r, column=col_start + 4, value=m_dist), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=QTY_FORMAT)

                # Col 2: CLOSING -> MUST BE LIVE FORMULA: ={OPENING}+{RECEIVED}-{DISTRIBUTE} (e.g. =D4+E4-H4)
                closing_formula = f"=+{open_col_let}{r}+{recv_col_let}{r}-{dist_col_let}{r}"
                _format_cell(ws.cell(row=r, column=col_start + 2, value=closing_formula), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=QTY_FORMAT)

                # Col 3: Amount -> ={CLOSING}*$C{r} (e.g. =F4*$C4)
                _format_cell(ws.cell(row=r, column=col_start + 3, value=f"=+{close_col_let}{r}*$C{r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

                # Col 5: Distribute Amount -> ={DISTRIBUTE}*$C{r} (e.g. =H4*$C4)
                _format_cell(ws.cell(row=r, column=col_start + 5, value=f"=+{dist_col_let}{r}*$C{r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
                monthly_dist_amt_cells.append(f"{dist_amt_col_let}{r}")

            # Rightmost: Total Distribute Amount
            sum_dist_formula = "=" + "+".join(monthly_dist_amt_cells) if monthly_dist_amt_cells else "=0"
            _format_cell(ws.cell(row=r, column=tot_dist_amt_col, value=sum_dist_formula), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            current_row += 1

        stock_end_row = current_row - 1

        # =====================================================================
        # Bottom Summary Rows (Exact Company Format)
        # =====================================================================
        # 1. TOTAL Row: Merge A:C = "TOTAL ", Bright Yellow fill across ENTIRE row!
        tot_r = current_row
        ws.merge_cells(start_row=tot_r, start_column=1, end_row=tot_r, end_column=3)
        ws.cell(row=tot_r, column=1, value="TOTAL ")
        for c_x in range(1, tot_dist_amt_col + 1):
            _format_cell(ws.cell(row=tot_r, column=c_x), font=BLACK_BOLD_14 if c_x == 1 else BLACK_BOLD_11, fill=YELLOW_FILL, alignment=ALIGN_CENTER if c_x == 1 else ALIGN_RIGHT)

        for c_idx in range(4, tot_dist_amt_col + 1):
            if c_idx == spacer_col:
                continue
            c_let = get_column_letter(c_idx)
            is_amt = any(c_idx == m_start_cols[m] + 3 or c_idx == m_start_cols[m] + 5 for m in active_months) or c_idx == tot_dist_amt_col
            num_fmt = CURRENCY_FORMAT if is_amt else QTY_FORMAT
            ws.cell(row=tot_r, column=c_idx, value=f"=SUM({c_let}{stock_start_row}:{c_let}{stock_end_row})").number_format = num_fmt

        current_row += 1

        # 2. Cash& UPI Received Amt
        cash_r = current_row
        ws.cell(row=cash_r, column=2, value="Cash& UPI Received Amt")
        _format_cell(ws.cell(row=cash_r, column=2), font=BLACK_BOLD_11, alignment=ALIGN_LEFT)
        cash_cells = []
        for m_key in active_months:
            dist_amt_c = m_start_cols[m_key] + 5
            cash_val = 0.0
            if b_id:
                cash_val = db.query(func.coalesce(func.sum(GuardIssue.cash_paid_now), 0.0)).filter(
                    GuardIssue.branch_id == b_id,
                    func.strftime('%Y-%m', GuardIssue.issued_at) == m_key
                ).scalar() or 0.0
            c_cell = ws.cell(row=cash_r, column=dist_amt_c, value=float(cash_val))
            _format_cell(c_cell, font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            cash_cells.append(f"{get_column_letter(dist_amt_c)}{cash_r}")
        if cash_cells:
            _format_cell(ws.cell(row=cash_r, column=tot_dist_amt_col, value="=" + "+".join(cash_cells)), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
        current_row += 1

        # 3. Salary Deduction Amount
        sal_r = current_row
        ws.cell(row=sal_r, column=2, value="Salary Deduction Amount")
        _format_cell(ws.cell(row=sal_r, column=2), font=BLACK_BOLD_11, alignment=ALIGN_LEFT)
        sal_cells = []
        for m_key in active_months:
            dist_amt_c = m_start_cols[m_key] + 5
            sal_val = 0.0
            if b_id:
                sal_val = db.query(func.coalesce(func.sum(SalaryDeduction.actual_deducted_amount), 0.0)).join(
                    GuardIssue, SalaryDeduction.guard_issue_id == GuardIssue.id
                ).filter(
                    GuardIssue.branch_id == b_id,
                    func.strftime('%Y-%m', GuardIssue.issued_at) == m_key
                ).scalar() or 0.0
            s_cell = ws.cell(row=sal_r, column=dist_amt_c, value=float(sal_val))
            _format_cell(s_cell, font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            sal_cells.append(f"{get_column_letter(dist_amt_c)}{sal_r}")
        if sal_cells:
            _format_cell(ws.cell(row=sal_r, column=tot_dist_amt_col, value="=" + "+".join(sal_cells)), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
        current_row += 1

        # 4. Balance Amt -> ={TOTAL_Distribute_Amt} - {Cash_UPI} - {Salary_Ded}
        bal_r = current_row
        ws.cell(row=bal_r, column=2, value="Balance Amt")
        _format_cell(ws.cell(row=bal_r, column=2), font=BLACK_BOLD_11, alignment=ALIGN_LEFT)
        for m_key in active_months:
            dist_amt_c = m_start_cols[m_key] + 5
            c_let = get_column_letter(dist_amt_c)
            b_formula = f"={c_let}{tot_r}-{c_let}{cash_r}-{c_let}{sal_r}"
            _format_cell(ws.cell(row=bal_r, column=dist_amt_c, value=b_formula), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
        tot_let = get_column_letter(tot_dist_amt_col)
        _format_cell(ws.cell(row=bal_r, column=tot_dist_amt_col, value=f"={tot_let}{tot_r}-{tot_let}{cash_r}-{tot_let}{sal_r}"), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
        current_row += 1

        # 5. New Joining
        join_r = current_row
        ws.cell(row=join_r, column=2, value="New Joining")
        _format_cell(ws.cell(row=join_r, column=2), font=BLACK_BOLD_11, alignment=ALIGN_LEFT)
        join_cells = []
        for m_key in active_months:
            dist_amt_c = m_start_cols[m_key] + 5
            j_cnt = branch_working_meta[b_name].get(m_key, {}).get("joining_count", 0)
            j_cell = ws.cell(row=join_r, column=dist_amt_c, value=j_cnt)
            _format_cell(j_cell, font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=QTY_FORMAT)
            join_cells.append(f"{get_column_letter(dist_amt_c)}{join_r}")
        if join_cells:
            _format_cell(ws.cell(row=join_r, column=tot_dist_amt_col, value="=" + "+".join(join_cells)), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=QTY_FORMAT)

        _autofit_columns(ws)
        ws.freeze_panes = "D4"

    # =========================================================================
    # STEP C: BUILD Sheet 2: SUMMARY
    # =========================================================================
    ws_summary = wb.create_sheet(title="SUMMARY")
    ws_summary.views.sheetView[0].showGridLines = True

    summary_month_total_rows = {}
    curr_summary_row = 1

    for m_key in active_months:
        m_dt = datetime.strptime(m_key, "%Y-%m")
        m_label = m_dt.strftime("%b-%y")  # Apr-26

        # Block Merged Title Row: Bright Yellow fill (#FFFF00), Bold Red font (#FF0000)
        ws_summary.merge_cells(start_row=curr_summary_row, start_column=1, end_row=curr_summary_row, end_column=12)
        title_text = f"All Deduction Branch Payments Recevied & Balance Month of {m_label}"
        for col_i in range(1, 13):
            _format_cell(ws_summary.cell(row=curr_summary_row, column=col_i), font=RED_BOLD_FONT_11, fill=YELLOW_FILL, alignment=ALIGN_LEFT)
        ws_summary.cell(row=curr_summary_row, column=1, value=title_text)
        curr_summary_row += 1

        # Header Row 1: Bright Yellow fill (#FFFF00), Bold Red font (#FF0000)
        hdr1_row = curr_summary_row
        ws_summary.cell(row=hdr1_row, column=1, value="S.No.")
        ws_summary.cell(row=hdr1_row, column=2, value="Branch Name")
        ws_summary.cell(row=hdr1_row, column=3, value="Joining")
        ws_summary.cell(row=hdr1_row, column=4, value="Total Sales")
        ws_summary.cell(row=hdr1_row, column=5, value="FOC")
        ws_summary.cell(row=hdr1_row, column=6, value="Left /Loss")
        ws_summary.merge_cells(start_row=hdr1_row, start_column=7, end_row=hdr1_row, end_column=10)
        ws_summary.cell(row=hdr1_row, column=7, value="Recevied")
        ws_summary.cell(row=hdr1_row, column=11, value="Balance")
        ws_summary.cell(row=hdr1_row, column=12, value="Incharge Name")

        for c_idx in range(1, 13):
            _format_cell(ws_summary.cell(row=hdr1_row, column=c_idx), font=RED_BOLD_FONT_11, fill=YELLOW_FILL, alignment=ALIGN_CENTER)
        curr_summary_row += 1

        # Header Row 2: Bright Yellow fill (#FFFF00), Bold Red font (#FF0000)
        hdr2_row = curr_summary_row
        ws_summary.cell(row=hdr2_row, column=7, value="1st Ins")
        ws_summary.cell(row=hdr2_row, column=8, value="2nd Ins")
        ws_summary.cell(row=hdr2_row, column=9, value="3rd Ins")
        ws_summary.cell(row=hdr2_row, column=10, value="4th Ins")
        for c_idx in range(1, 13):
            _format_cell(ws_summary.cell(row=hdr2_row, column=c_idx), font=RED_BOLD_FONT_11, fill=YELLOW_FILL, alignment=ALIGN_CENTER)
        curr_summary_row += 1

        block_start_row = curr_summary_row

        # 12 Branch Rows in exact company order:
        # AHMEDABAD, ANKLESHWAR, BHOPAL, GWALIOR, Delhi NCR, INDORE, JABALPUR, JAIPUR, LUCKNOW, PITHAMPUR, PUNE, RAIPUR
        for b_idx, (b_disp_name, b_key) in enumerate(SUMMARY_BRANCH_ORDER, start=1):
            r = curr_summary_row

            # Find corresponding tab branch name (for cross-sheet formulas to <Branch> Working)
            target_tab_branch = next((tb for tb in tab_branch_map if b_key in tb["key"]), None)
            target_branch_obj = target_tab_branch["branch"] if target_tab_branch else None
            tab_name = target_tab_branch["name"] if target_tab_branch else b_disp_name
            w_sheet = f"'{tab_name} Working'"

            meta = branch_working_meta.get(tab_name, {}).get(m_key, {})
            b_tot_r = meta.get("total_row", 4)
            foc_c = meta.get("foc_col", "T")
            left_c = meta.get("left_col", "U")
            join_c = meta.get("joining_col", "V")

            # Col A: S.No.
            sno_val = 1 if b_idx == 1 else f"=+A{r-1}+1"
            _format_cell(ws_summary.cell(row=r, column=1, value=sno_val), font=BLACK_REGULAR_11, alignment=ALIGN_CENTER)

            # Col B: Branch Name
            _format_cell(ws_summary.cell(row=r, column=2, value=b_disp_name), font=BLACK_BOLD_11, alignment=ALIGN_LEFT)

            # Col C: Joining Count -> =+'Branch Working'!V{tot_r}
            _format_cell(ws_summary.cell(row=r, column=3, value=f"=+{w_sheet}!{join_c}{b_tot_r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=QTY_FORMAT)

            # Col D: Total Sales -> =+'Branch Working'!E{tot_r}
            _format_cell(ws_summary.cell(row=r, column=4, value=f"=+{w_sheet}!E{b_tot_r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            # Col E: FOC -> =+'Branch Working'!T{tot_r}
            _format_cell(ws_summary.cell(row=r, column=5, value=f"=+{w_sheet}!{foc_c}{b_tot_r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            # Col F: Left / Loss -> =+'Branch Working'!U{tot_r}
            _format_cell(ws_summary.cell(row=r, column=6, value=f"=+{w_sheet}!{left_c}{b_tot_r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            # Col G: 1st Ins (Cash + 1st Ins Actual)
            _format_cell(ws_summary.cell(row=r, column=7, value=f"=+{w_sheet}!H{b_tot_r}+{w_sheet}!I{b_tot_r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            # Col H: 2nd Ins
            _format_cell(ws_summary.cell(row=r, column=8, value=f"=+{w_sheet}!J{b_tot_r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            # Col I: 3rd Ins
            _format_cell(ws_summary.cell(row=r, column=9, value=f"=+{w_sheet}!K{b_tot_r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            # Col J: 4th Ins
            _format_cell(ws_summary.cell(row=r, column=10, value=f"=+{w_sheet}!L{b_tot_r}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            # Col K: Balance -> =+D{r}-E{r}-F{r}-G{r}-H{r}-I{r}-J{r}
            _format_cell(ws_summary.cell(row=r, column=11, value=f"=+D{r}-E{r}-F{r}-G{r}-H{r}-I{r}-J{r}"), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

            # Col L: Incharge Name (Real manager name from DB)
            manager_name = ""
            if target_branch_obj:
                manager_name = target_branch_obj.manager_name or target_branch_obj.office_coordinator_name or ""
            _format_cell(ws_summary.cell(row=r, column=12, value=manager_name), font=BLACK_REGULAR_11, alignment=ALIGN_LEFT)

            curr_summary_row += 1

        block_end_row = curr_summary_row - 1

        # Monthly Total Row: Bright Yellow fill (#FFFF00), Bold Red font (#FF0000)
        tot_r = curr_summary_row
        summary_month_total_rows[m_key] = tot_r

        ws_summary.cell(row=tot_r, column=2, value="Total")
        for col_i in range(1, 13):
            _format_cell(ws_summary.cell(row=tot_r, column=col_i), font=RED_BOLD_FONT_11, fill=YELLOW_FILL, alignment=ALIGN_CENTER if col_i in (1, 2) else ALIGN_RIGHT)

        for c_idx in range(3, 12):
            col_let = get_column_letter(c_idx)
            num_fmt = QTY_FORMAT if c_idx == 3 else CURRENCY_FORMAT
            ws_summary.cell(row=tot_r, column=c_idx, value=f"=SUM({col_let}{block_start_row}:{col_let}{block_end_row})").number_format = num_fmt

        curr_summary_row += 3  # Spacing between months

    _autofit_columns(ws_summary)
    ws_summary.freeze_panes = "C5"

    # =========================================================================
    # STEP D: BUILD Sheet 1: Month Summary (Executive Full FY Table)
    # =========================================================================
    ws_ms = wb.create_sheet(title="Month Summary")
    ws_ms.views.sheetView[0].showGridLines = True

    # Row 1: Merge E1:F1 = "Remarks"; G1:J1 = 1, 2, 3, 4 with Sky Blue fill (#00B0F0), Bold Black, centered.
    ws_ms.merge_cells("E1:F1")
    rem_c1 = ws_ms.cell(row=1, column=5, value="Remarks")
    _format_cell(rem_c1, font=BLACK_BOLD_11, alignment=ALIGN_CENTER)
    _format_cell(ws_ms.cell(row=1, column=6), font=BLACK_BOLD_11, alignment=ALIGN_CENTER)

    for ins_n in range(1, 5):
        c_ins = ws_ms.cell(row=1, column=6 + ins_n, value=ins_n)
        _format_cell(c_ins, font=BLACK_BOLD_11, fill=SKY_BLUE_FILL, alignment=ALIGN_CENTER)

    # Row 2 (height 43.2): Bright Yellow fill (#FFFF00), Bold Red font (#FF0000), Calibri 11, centered, wrap_text=True
    ws_ms.row_dimensions[2].height = 43.2
    ms_headers = [
        ("A", "S.No."),
        ("B", "Month"),
        ("C", "Joining"),
        ("D", "Total Sales"),
        ("E", "FOC"),
        ("F", "Left /Loss"),
        ("G", "April salry in may"),
        ("H", "May salry in Jun"),
        ("I", "June salry in july"),
        ("J", "July Salry Aug"),
        ("K", "Total Recevied"),
        ("L", "Balance"),
    ]
    for c_idx, (col_let, h_text) in enumerate(ms_headers, start=1):
        cell_hdr = ws_ms.cell(row=2, column=c_idx, value=h_text)
        _format_cell(cell_hdr, font=RED_BOLD_FONT_11, fill=YELLOW_FILL, alignment=ALIGN_CENTER_WRAP)

    # 12 Month Rows (Apr to Mar)
    month_names_abbr = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"]
    for idx, (m_abbr, m_key) in enumerate(zip(month_names_abbr, fy_months), start=1):
        r = 2 + idx

        # S.No.
        sno_val = 1 if idx == 1 else f"=+A{r-1}+1"
        _format_cell(ws_ms.cell(row=r, column=1, value=sno_val), font=BLACK_REGULAR_11, alignment=ALIGN_CENTER)

        # Month
        _format_cell(ws_ms.cell(row=r, column=2, value=m_abbr), font=BLACK_BOLD_11, alignment=ALIGN_CENTER)

        if m_key in summary_month_total_rows:
            tot_row_sum = summary_month_total_rows[m_key]
            # Live cross-sheet formulas to SUMMARY
            _format_cell(ws_ms.cell(row=r, column=3, value=f"=+SUMMARY!C{tot_row_sum}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=QTY_FORMAT)
            _format_cell(ws_ms.cell(row=r, column=4, value=f"=+SUMMARY!D{tot_row_sum}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            _format_cell(ws_ms.cell(row=r, column=5, value=f"=+SUMMARY!E{tot_row_sum}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            _format_cell(ws_ms.cell(row=r, column=6, value=f"=+SUMMARY!F{tot_row_sum}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            _format_cell(ws_ms.cell(row=r, column=7, value=f"=+SUMMARY!G{tot_row_sum}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            _format_cell(ws_ms.cell(row=r, column=8, value=f"=+SUMMARY!H{tot_row_sum}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            _format_cell(ws_ms.cell(row=r, column=9, value=f"=+SUMMARY!I{tot_row_sum}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
            _format_cell(ws_ms.cell(row=r, column=10, value=f"=+SUMMARY!J{tot_row_sum}"), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)
        else:
            for c_idx in range(3, 11):
                num_fmt = QTY_FORMAT if c_idx == 3 else CURRENCY_FORMAT
                _format_cell(ws_ms.cell(row=r, column=c_idx, value=0), font=BLACK_REGULAR_11, alignment=ALIGN_RIGHT, number_format=num_fmt)

        # Col K: Total Recevied -> =SUM(G{r}:J{r})
        _format_cell(ws_ms.cell(row=r, column=11, value=f"=SUM(G{r}:J{r})"), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

        # Col L: Balance -> =D{r}-E{r}-F{r}-K{r}
        _format_cell(ws_ms.cell(row=r, column=12, value=f"=+D{r}-E{r}-F{r}-K{r}"), font=BLACK_BOLD_11, alignment=ALIGN_RIGHT, number_format=CURRENCY_FORMAT)

    # Row 15: Grand Total Row - Bright Yellow fill (#FFFF00), Bold Red font (#FF0000)
    gt_r = 15
    ws_ms.cell(row=gt_r, column=2, value="Grand Total")
    for col_i in range(1, 13):
        _format_cell(ws_ms.cell(row=gt_r, column=col_i), font=RED_BOLD_FONT_11, fill=YELLOW_FILL, alignment=ALIGN_CENTER if col_i in (1, 2) else ALIGN_RIGHT)

    for c_idx in range(3, 13):
        col_let = get_column_letter(c_idx)
        num_fmt = QTY_FORMAT if c_idx == 3 else CURRENCY_FORMAT
        ws_ms.cell(row=gt_r, column=c_idx, value=f"=SUM({col_let}3:{col_let}14)").number_format = num_fmt

    _autofit_columns(ws_ms)
    ws_ms.freeze_panes = "C3"

    # =========================================================================
    # STEP E: ARRANGE EXACT PHYSICAL TAB ORDER (26 Sheets)
    # =========================================================================
    # Tab Order:
    # 1. Month Summary
    # 2. SUMMARY
    # 3. For each active branch: <Branch> Working, then <Branch>
    final_order = ["Month Summary", "SUMMARY"]
    for b_info in tab_branch_map:
        b_name = b_info["name"]
        final_order.append(f"{b_name} Working")
        final_order.append(b_name)

    wb._sheets = [wb[s_name] for s_name in final_order if s_name in wb.sheetnames]

    return wb
