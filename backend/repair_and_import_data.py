"""
Repair and re-import real ERP data with 100% precision:
1. Fix double-counting of Total as 4th installment.
2. Fix column shifts for Indore, Ahmedabad, etc.
3. Update Master Inventory unit rates to match company rates.
4. Update Branch Incharges to real company incharges.
"""

import os
import sys
import re
from decimal import Decimal
from datetime import datetime
import openpyxl

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from database.database import get_db, engine
from database.models import (
    Base,
    Branch,
    User,
    UserRole,
    MasterInventory,
    BranchInventory,
    ItemPriceRule,
    GuardIssue,
    GuardIssueStatus,
    GuardStatus,
    PaymentMode,
    SalaryDeduction,
    SalaryDeductionStatus
)

EXCEL_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "Review-Uniform Stock & Side wise Report 26-27.xlsx")

RATES_UPDATE = {
    "Enrollment Form": Decimal("25.00"),
    "ID Card": Decimal("10.00"),
    "ID Card Cover": Decimal("5.00"),
    "Fireman Uniform": Decimal("1530.00"),
    "Whistle": Decimal("25.00"),
    "Gola Shoes": Decimal("500.00"),
    "Gum Boots": Decimal("500.00"),
    "HK Shirt": Decimal("565.00"),
    "HK Trouser": Decimal("440.00"),
    "HK Salwar Suit": Decimal("850.00"),
    "Khadi Saree": Decimal("715.00"),
    "Umbrella": Decimal("220.00"),
    "Lady SG Shirt Cloth": Decimal("860.00"),
    "Lady SG Shirt Cloth 3.00": Decimal("860.00"),
}

BRANCH_INCHARGES = {
    "Pithampur": "Shambhu Nath",
    "Ahmedabad": "Rohit Sharma",
    "Ankleshwar": "Rohit Sharma",
    "Jaipur": "Rohit Sharma",
    "Indore": "Shailendra Mishra",
    "Bhopal": "Sourav Tiwari",
    "Gwalior": "B.S. Tomar",
    "Jabalpur": "Jagan nath",
    "Raipur": "Arun Kumar Swain",
    "Delhi NCR": "Devendra Singh Tomar",
    "Lucknow": "Deepak Mishra",
    "Pune": "Sachin Modi",
}

BRANCH_WORKING_SHEETS = [
    ("Pithampur", "Pithampur Working"),
    ("Ahmedabad", "Ahmedabad WOrking"),
    ("Indore", "Indore Working "),
    ("Ankleshwar", "Ankleshwar Working"),
    ("Bhopal", "Bhopal Working"),
    ("Gwalior", "Gwalior Working"),
    ("Jabalpur", "Jabalpur Working"),
    ("Raipur", "Raipur Working"),
    ("Jaipur", "Jaipur Wroking"),
    ("Delhi NCR", "Delhi NCR Wroking"),
    ("Lucknow", "Lucknow Wroking"),
    ("Pune", "Pune Wroking"),
]

def to_dec(val):
    if val is None or str(val).strip() == "":
        return Decimal("0.00")
    clean_str = re.sub(r"[^\d.]", "", str(val))
    if not clean_str:
        return Decimal("0.00")
    try:
        return Decimal(clean_str).quantize(Decimal("0.01"))
    except:
        return Decimal("0.00")


def run_repair():
    db = next(get_db())
    print("🚀 Starting data repair and clean import...")

    # 1. Update Master Inventory Rates
    print("\n📦 Updating Master Inventory unit prices...")
    for item_name, rate in RATES_UPDATE.items():
        items = db.query(MasterInventory).filter(
            (MasterInventory.item_name.ilike(f"%{item_name}%")) |
            (MasterInventory.item_name == item_name)
        ).all()
        for it in items:
            it.unit_price = rate
            print(f"   Updated {it.item_name} -> ₹{rate}")
    db.commit()

    # 2. Update Branch Incharges
    print("\n🏢 Updating Branch Incharges...")
    for b_name, incharge in BRANCH_INCHARGES.items():
        br = db.query(Branch).filter(
            (Branch.name.ilike(f"%{b_name}%")) | (Branch.name == b_name)
        ).first()
        if br:
            br.manager_name = incharge
            br.office_coordinator_name = incharge
            print(f"   Updated branch {br.name} -> incharge: {incharge}")
    db.commit()

    # Get admin user for audit
    admin_user = db.query(User).filter(User.role == UserRole.HO_ADMIN).first()
    if not admin_user:
        admin_user = db.query(User).first()
    admin_id = admin_user.id if admin_user else 1

    # 3. Clean and Re-import Legacy Guard Issues and Salary Deductions
    print("\n🧹 Clearing legacy imported deductions and issues to eliminate double-counts...")
    legacy_issue_ids = [i.id for i in db.query(GuardIssue.id).filter(GuardIssue.is_legacy_import == True).all()]
    if legacy_issue_ids:
        db.query(SalaryDeduction).filter(SalaryDeduction.guard_issue_id.in_(legacy_issue_ids)).delete(synchronize_session=False)
        db.query(GuardIssue).filter(GuardIssue.id.in_(legacy_issue_ids)).delete(synchronize_session=False)
        db.commit()
        print(f"   Cleared {len(legacy_issue_ids)} legacy issues and their deductions.")

    # Load original workbook
    print(f"\n📖 Loading company Excel: {EXCEL_PATH}...")
    wb = openpyxl.load_workbook(EXCEL_PATH, data_only=True)

    total_issues_created = 0
    total_deductions_created = 0

    for b_name, sheet_name in BRANCH_WORKING_SHEETS:
        if sheet_name not in wb.sheetnames:
            print(f"⚠️ Sheet {sheet_name} not found in workbook, skipping.")
            continue

        branch = db.query(Branch).filter(Branch.name.ilike(f"%{b_name}%")).first()
        if not branch:
            print(f"⚠️ Branch {b_name} not found in DB, skipping.")
            continue

        ws = wb[sheet_name]
        print(f"\n--- Processing {b_name} ({sheet_name}) ---")

        # Parse header row (Row 3)
        row3 = [str(ws.cell(3, c).value or "").strip() for c in range(1, 30)]
        row3_lower = [h.lower() for h in row3]

        # Find column indices (0-based)
        cash_idx = None
        total_idx = None
        uniform_idx = None
        other_idx = None
        remarks_idx = None
        mode_idx = None

        for idx, h in enumerate(row3_lower):
            if "cash" in h and cash_idx is None:
                cash_idx = idx
            elif "total" in h and total_idx is None:
                total_idx = idx
            elif "uniform" in h and uniform_idx is None:
                uniform_idx = idx
            elif "other" in h and other_idx is None:
                other_idx = idx
            elif "remarks" in h and remarks_idx is None:
                remarks_idx = idx
            elif any(k in h for k in ["installment", "mode", "foc"]) and mode_idx is None and idx < 7:
                mode_idx = idx

        # Default fallbacks if header names slightly differ
        if cash_idx is None:
            cash_idx = 7
        if total_idx is None:
            # Look for column before balance
            for idx, h in enumerate(row3_lower):
                if "balance" in h:
                    total_idx = idx - 1
                    break
            if total_idx is None:
                total_idx = 11

        if uniform_idx is None:
            uniform_idx = total_idx + 2
        if other_idx is None:
            other_idx = total_idx + 3

        print(f"   Cols detected: Cash={cash_idx}, Total={total_idx}, Uniform={uniform_idx}, Other={other_idx}")

        work_rows = list(ws.iter_rows(values_only=True))
        current_block_date = datetime(2026, 4, 1)

        branch_issues = 0
        branch_deductions = 0

        for r in work_rows:
            if not r or not any(r):
                continue

            v0 = r[0]
            # Detect month block
            if isinstance(v0, datetime):
                current_block_date = datetime(v0.year, v0.month, 1)
                continue
            elif isinstance(v0, str) and re.match(r"^202\d-\d\d", v0.strip()):
                try:
                    parts = [int(p) for p in v0.strip()[:7].split("-")]
                    current_block_date = datetime(parts[0], parts[1], 1)
                    continue
                except:
                    pass

            if not v0 or not str(v0).strip().isdigit() or len(r) < 3 or not r[2]:
                continue

            # Skip summary / total rows
            if any(k in str(r[2]).lower() for k in ["total", "amount", "month no deduction"]):
                continue

            ticket_no = str(r[1]).strip() if r[1] is not None else f"LEG-{r[0]}"
            guard_name = str(r[2]).strip()
            unit_name = str(r[3]).strip() if len(r) > 3 and r[3] is not None else ""

            # Values
            total_amount = to_dec(r[4]) if len(r) > 4 else Decimal("0.00")
            cash_val = to_dec(r[cash_idx]) if len(r) > cash_idx else Decimal("0.00")
            uniform_amount = to_dec(r[uniform_idx]) if len(r) > uniform_idx else Decimal("0.00")
            other_charges = to_dec(r[other_idx]) if len(r) > other_idx else Decimal("0.00")

            remarks = ""
            if remarks_idx is not None and len(r) > remarks_idx and r[remarks_idx] is not None:
                remarks = str(r[remarks_idx]).strip()

            # Mode detection
            raw_mode = ""
            if mode_idx is not None and len(r) > mode_idx and r[mode_idx] is not None:
                raw_mode = str(r[mode_idx]).strip()
            elif len(r) > 5 and r[5] is not None and str(r[5]).strip() != "":
                raw_mode = str(r[5]).strip()

            if uniform_amount == Decimal("0.00") and other_charges == Decimal("0.00"):
                uniform_amount = total_amount

            # Status classification
            rem_upper = (remarks + " " + raw_mode).upper()
            if "LEFT" in rem_upper:
                g_status = GuardStatus.LEFT_LOSS
            elif "RETURN" in rem_upper:
                g_status = GuardStatus.UNIFORM_RETURNED
            elif "REJOIN" in rem_upper:
                g_status = GuardStatus.REJOINING
            elif "NOT" in rem_upper and "ISSUE" in rem_upper:
                g_status = GuardStatus.UNIFORM_NOT_ISSUED
            else:
                g_status = GuardStatus.ACTIVE

            # Payment mode
            inst_text = (raw_mode + " " + remarks).upper()
            if "UPI" in inst_text:
                p_mode = PaymentMode.FULL_UPI
            elif "CASH/ SD" in inst_text or "CASH / SD" in inst_text or (cash_val > Decimal("0.00") and total_amount > cash_val):
                p_mode = PaymentMode.PARTIAL_CASH_AND_SALARY
            elif "CASH" in inst_text or (cash_val >= total_amount and total_amount > Decimal("0.00")):
                p_mode = PaymentMode.FULL_CASH
            elif "FREE" in inst_text or total_amount == Decimal("0.00") or "FOC" in inst_text:
                p_mode = PaymentMode.FOC
            else:
                p_mode = PaymentMode.SALARY_2_MONTH_SPLIT

            issue = GuardIssue(
                branch_id=branch.id,
                guard_ticket_no=ticket_no,
                guard_name=guard_name,
                site_name=unit_name,
                uniform_amount=uniform_amount,
                other_charges=other_charges,
                total_amount=total_amount,
                cash_paid_now=cash_val,
                installment_count=2 if p_mode in (PaymentMode.SALARY_2_MONTH_SPLIT, PaymentMode.PARTIAL_CASH_AND_SALARY) else 0,
                remarks=remarks,
                guard_status=g_status,
                is_legacy_import=True,
                payment_mode=p_mode,
                status=GuardIssueStatus.COMPLETED,
                issued_at=current_block_date,
                issued_by=admin_id
            )
            db.add(issue)
            db.flush()
            branch_issues += 1
            total_issues_created += 1

            # Read installments strictly between cash_idx and total_idx!
            # Example: for Pithampur, cash_idx=7, total_idx=11.
            # Installment columns are 8 (1st), 9 (2nd), 10 (3rd).
            # Column 11 is Total and will NEVER be read as an installment!
            ins_num = 1
            for col_i in range(cash_idx + 1, total_idx):
                ded_amt = to_dec(r[col_i]) if len(r) > col_i else Decimal("0.00")
                if ded_amt > Decimal("0.00"):
                    # Calculate deduction month
                    offset = ins_num - 1
                    m_num = current_block_date.month + offset
                    y_num = current_block_date.year
                    while m_num > 12:
                        m_num -= 12
                        y_num += 1
                    d_month = f"{y_num:04d}-{m_num:02d}"

                    sd = SalaryDeduction(
                        guard_issue_id=issue.id,
                        branch_id=branch.id,
                        guard_ticket_no=ticket_no,
                        guard_name=guard_name,
                        installment_number=ins_num,
                        amount=ded_amt,
                        actual_deducted_amount=ded_amt,
                        deduction_month=d_month,
                        status=SalaryDeductionStatus.DEDUCTED
                    )
                    db.add(sd)
                    branch_deductions += 1
                    total_deductions_created += 1
                ins_num += 1

        db.commit()
        print(f"   Done: {branch_issues} issues, {branch_deductions} deductions created.")

    print(f"\n🎉 Successfully imported {total_issues_created} Guard Issues and {total_deductions_created} Salary Deductions!")


if __name__ == "__main__":
    run_repair()
