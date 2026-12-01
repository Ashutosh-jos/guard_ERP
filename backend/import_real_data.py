"""
Real Data Importer Script for Uniform ERP
Loads the 26-27 Review-Uniform Stock & Side wise Report workbook into the ERP database.
Normalized size variants, real branch catalogs, July closing live inventory,
and 1,794 guard historical working & deduction records.
"""

import os
import re
import openpyxl
from decimal import Decimal
from datetime import datetime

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
from utils.jwt_helper import get_password_hash

EXCEL_PATH = os.path.join(os.path.dirname(__file__), "data", "Review-Uniform Stock & Side wise Report 26-27.xlsx")

ITEM_NAME_MAP = {
    "cape": "Cap",
    "ceremonial dress": "Ceremonial Dress",
    "fire main uniform": "Fireman Uniform",
    "gola shoes": "Gola Shoes",
    "gum boot": "Gum Boots",
    "hk salwar suit": "HK Salwar Suit",
    "hk laddy shalwar shuit": "HK Salwar Suit",
    "hk shirt": "HK Shirt",
    "hk trouser": "HK Trouser",
    "hk laddy shoes": "Lady Safety Shoes",
    "laddy safety shoes": "Lady Safety Shoes",
    "lady safety shoes": "Lady Safety Shoes",
    "lady sg shoes": "Lady Safety Shoes",
    "lady shoes": "Lady Shoes",
    "lady shose": "Lady Shoes",
    "id card cover": "ID Card Cover",
    "id card": "ID Card",
    "new id card": "New ID Card",
    "lady sg shirt cloth 3.00": "Lady SG Shirt Cloth",
    "lady sg shirt cloth": "Lady SG Shirt Cloth",
    "lady sg salwar cloth": "Lady SG Salwar Cloth",
    "new lanyard sg": "New Lanyard SG",
    "rain wear st": "Rain Wear ST",
    "sky blue shrit": "Sky Blue Shirt",
    "safari shirt": "Safari Shirt",
    "safari trouser": "Safari Trouser",
    "safety shoes": "Safety Shoes",
    "salwar suit with dupptta": "Salwar Suit With Dupatta",
    "salwar suit with dupptta cloth": "Salwar Suit With Dupatta",
    "security shirt full": "Security Shirt Full",
    "security trouser": "Security Trouser",
    "shoes": "Shoes",
    "shoulde mono": "Shoulder Mono",
    "star bright": "Star Bright",
    "swetor": "Sweater",
    "t-shirt": "T-Shirt",
    "umbrella": "Umbrella",
    "winter jacket balaji": "Winter Jacket Balaji",
    "enrollment form": "Enrollment Form",
    "khadi saree": "Khadi Saree",
    "lanyard": "Lanyard",
    "whistle": "Whistle",
    "belt": "Belt",
}

BASE_PRICES = {
    "Belt": 175.0,
    "Cap": 225.0,
    "Ceremonial Dress": 1500.0,
    "Fireman Uniform": 1200.0,
    "Gola Shoes": 350.0,
    "Gum Boots": 550.0,
    "HK Salwar Suit": 750.0,
    "HK Shirt": 550.0,
    "HK Trouser": 475.0,
    "ID Card Cover": 15.0,
    "ID Card": 20.0,
    "New ID Card": 20.0,
    "Lady Safety Shoes": 750.0,
    "Lady Shoes": 450.0,
    "Lady SG Shirt Cloth": 800.0,
    "Lady SG Salwar Cloth": 650.0,
    "New Lanyard SG": 30.0,
    "Lanyard": 25.0,
    "Rain Wear ST": 750.0,
    "Safari Shirt": 550.0,
    "Safari Trouser": 475.0,
    "Safety Shoes": 750.0,
    "Salwar Suit With Dupatta": 800.0,
    "Security Shirt Full": 450.0,
    "Security Trouser": 400.0,
    "Shoes": 450.0,
    "Shoulder Mono": 50.0,
    "Star Bright": 40.0,
    "Sweater": 550.0,
    "T-Shirt": 300.0,
    "Umbrella": 250.0,
    "Whistle": 30.0,
    "Winter Jacket Balaji": 950.0,
    "Enrollment Form": 15.0,
    "Khadi Saree": 850.0,
    "Sky Blue Shirt": 450.0,
}

# Size variant definitions
SIZED_SHIRTS = {
    "Security Shirt Full", "Sky Blue Shirt", "HK Shirt", "Safari Shirt",
    "T-Shirt", "Sweater", "Winter Jacket Balaji", "Ceremonial Dress", "Fireman Uniform"
}
SIZED_TROUSERS = {"Security Trouser", "HK Trouser", "Safari Trouser"}
SIZED_SHOES = {"Shoes", "Safety Shoes", "Lady Shoes", "Lady Safety Shoes", "Gola Shoes", "Gum Boots"}

BRANCH_SPECS = [
    {"name": "Indore", "code": "INDR", "state": "MP", "city": "Indore", "address": "Mahalaxmi Nagar, Indore", "incharge": "Sunil Sharma", "phone": "9826011111", "email": "indore@balajigrup.com", "sheet_stock": "Indore", "sheet_working": "Indore Working "},
    {"name": "Pithampur", "code": "PITH", "state": "MP", "city": "Pithampur", "address": "Sector 3 Industrial Area, Pithampur", "incharge": "Rajesh Verma", "phone": "9826022222", "email": "pithampur@balajigrup.com", "sheet_stock": "Pithampur", "sheet_working": "Pithampur Working"},
    {"name": "Bhopal", "code": "BHOP", "state": "MP", "city": "Bhopal", "address": "MP Nagar Zone 2, Bhopal", "incharge": "Manoj Singh", "phone": "9826033333", "email": "bhopal@balajigrup.com", "sheet_stock": "Bhopal", "sheet_working": "Bhopal Working"},
    {"name": "Gwalior", "code": "GWAL", "state": "MP", "city": "Gwalior", "address": "City Center, Gwalior", "incharge": "Dharmendra Tomar", "phone": "9826044444", "email": "gwalior@balajigrup.com", "sheet_stock": "Gwalior", "sheet_working": "Gwalior Working"},
    {"name": "Jabalpur", "code": "JABL", "state": "MP", "city": "Jabalpur", "address": "Wright Town, Jabalpur", "incharge": "Pradeep Patel", "phone": "9826055555", "email": "jabalpur@balajigrup.com", "sheet_stock": "Jabalpur", "sheet_working": "Jabalpur Working"},
    {"name": "Ahmedabad", "code": "AHMD", "state": "Gujarat", "city": "Ahmedabad", "address": "SG Highway, Ahmedabad", "incharge": "Amit Shah", "phone": "9826066666", "email": "ahmedabad@balajigrup.com", "sheet_stock": "Ahmedabad", "sheet_working": "Ahmedabad WOrking"},
    {"name": "Ankleshwar", "code": "ANKL", "state": "Gujarat", "city": "Ankleshwar", "address": "GIDC Industrial Estate, Ankleshwar", "incharge": "Vikas Desai", "phone": "9826077777", "email": "ankleshwar@balajigrup.com", "sheet_stock": "Ankleshwar", "sheet_working": "Ankleshwar Working"},
    {"name": "Raipur", "code": "RAIP", "state": "Chhattisgarh", "city": "Raipur", "address": "Pandri, Raipur", "incharge": "Ramesh Dewangan", "phone": "9826088888", "email": "raipur@balajigrup.com", "sheet_stock": "Raipur", "sheet_working": "Raipur Working"},
    {"name": "Jaipur", "code": "JAIP", "state": "Rajasthan", "city": "Jaipur", "address": "Mansarovar, Jaipur", "incharge": "Sanjay Rathore", "phone": "9826099999", "email": "jaipur@balajigrup.com", "sheet_stock": "Jaipur", "sheet_working": "Jaipur Wroking"},
    {"name": "Delhi NCR", "code": "DELH", "state": "Delhi", "city": "Delhi", "address": "Okhla Phase 3, New Delhi", "incharge": "Vikram Chaudhary", "phone": "9826012345", "email": "delhincr@balajigrup.com", "sheet_stock": "Delhi NCR", "sheet_working": "Delhi NCR Wroking"},
    {"name": "Lucknow", "code": "LUCK", "state": "Uttar Pradesh", "city": "Lucknow", "address": "Gomti Nagar, Lucknow", "incharge": "Anand Shukla", "phone": "9826054321", "email": "lucknow@balajigrup.com", "sheet_stock": "Lucknow", "sheet_working": "Lucknow Wroking"},
    {"name": "Pune", "code": "PUNE", "state": "Maharashtra", "city": "Pune", "address": "Hinjewadi Phase 1, Pune", "incharge": "Sachin Jadhav", "phone": "9826098765", "email": "pune@balajigrup.com", "sheet_stock": "Pune", "sheet_working": "Pune Wroking"}
]


def normalize_item_name(raw_name: str) -> str:
    if not raw_name:
        return ""
    clean = str(raw_name).strip()
    clean_lower = clean.lower()
    return ITEM_NAME_MAP.get(clean_lower, clean)


def get_sizes_for_item(item_name: str) -> list[str]:
    if item_name in SIZED_SHIRTS:
        return ["38", "40", "42", "44", "46", "Unassigned"]
    elif item_name in SIZED_TROUSERS:
        return ["30", "32", "34", "36", "38", "40", "Unassigned"]
    elif item_name in SIZED_SHOES:
        return ["6", "7", "8", "9", "10", "11", "Unassigned"]
    else:
        return ["Free"]


def import_all():
    print(f"🚀 Starting Real Data Import from: {EXCEL_PATH}")
    if not os.path.exists(EXCEL_PATH):
        raise FileNotFoundError(f"Workbook not found at {EXCEL_PATH}")

    wb = openpyxl.load_workbook(EXCEL_PATH, data_only=True)
    db = next(get_db())

    # Get or create superadmin for audit
    admin_user = db.query(User).filter(User.role == UserRole.HO_ADMIN).first()
    if not admin_user:
        admin_user = User(
            name="Head Office Super Admin",
            email="admin@securityerp.com",
            password_hash=get_password_hash("Admin@123"),
            role=UserRole.HO_ADMIN,
            is_active=True
        )
        db.add(admin_user)
        db.flush()

    # Step 1: Upsert Branches & Branch Manager Logins
    print("\n🏢 Step 1: Upserting 12 Branches and Manager Logins...")
    branch_map = {}  # name -> Branch
    for spec in BRANCH_SPECS:
        branch = db.query(Branch).filter(
            (Branch.code == spec["code"]) | (Branch.name.ilike(f"%{spec['name']}%"))
        ).first()

        if not branch:
            branch = Branch(
                name=f"{spec['name']} Branch",
                code=spec["code"],
                state=spec["state"],
                city=spec["city"],
                branch_address=spec["address"],
                manager_name=spec["incharge"],
                office_coordinator_name=spec["incharge"],
                coordinator_phone=spec["phone"],
                phone=spec["phone"],
                is_active=True
            )
            db.add(branch)
            db.flush()
        else:
            branch.state = spec["state"]
            branch.city = spec["city"]
            branch.branch_address = spec["address"]
            branch.manager_name = spec["incharge"]
            branch.office_coordinator_name = spec["incharge"]
            branch.coordinator_phone = spec["phone"]
            branch.phone = spec["phone"]
            db.flush()

        branch_map[spec["name"]] = branch

        # Upsert Branch Manager User
        mgr = db.query(User).filter(User.email == spec["email"]).first()
        if not mgr:
            mgr = User(
                name=f"{spec['incharge']} ({spec['name']})",
                email=spec["email"],
                password_hash=get_password_hash("Balaji@123"),
                role=UserRole.BRANCH_MANAGER,
                branch_id=branch.id,
                is_active=True
            )
            db.add(mgr)
            db.flush()

    db.commit()
    print(f"✅ Upserted {len(branch_map)} branches with manager logins.")

    # Step 2: Seed Master Inventory with Size Variants & Base Rates
    print("\n📦 Step 2: Seeding Master Inventory with Size Variants...")
    master_map = {}  # (item_name, size) -> MasterInventory
    for item_name, base_rate in BASE_PRICES.items():
        sizes = get_sizes_for_item(item_name)
        for sz in sizes:
            m_item = db.query(MasterInventory).filter(
                MasterInventory.item_name == item_name,
                MasterInventory.size == sz
            ).first()
            if not m_item:
                m_item = MasterInventory(
                    item_name=item_name,
                    size=sz,
                    unit_price=Decimal(str(base_rate)),
                    quantity_available=100 if sz != "Unassigned" else 0,
                    min_stock_threshold=10
                )
                db.add(m_item)
                db.flush()
            else:
                m_item.unit_price = Decimal(str(base_rate))
                db.flush()
            master_map[(item_name, sz)] = m_item

    db.commit()
    print(f"✅ Catalogued {len(master_map)} master size variant items.")

    # Step 3: Seed Branch Price Rules & July Closing Live Inventory
    print("\n📊 Step 3: Loading Branch Price Rules and July Closing Stock...")
    total_opening_units = 0

    for spec in BRANCH_SPECS:
        b_name = spec["name"]
        branch = branch_map[b_name]
        sheet_stock_name = spec["sheet_stock"]

        if sheet_stock_name not in wb.sheetnames:
            print(f"⚠️ Stock sheet '{sheet_stock_name}' not found, skipping stock load.")
            continue

        ws_stock = wb[sheet_stock_name]
        stock_rows = list(ws_stock.iter_rows(values_only=True))

        # Dynamically detect July Closing Stock column from header row
        h_row = stock_rows[2] if len(stock_rows) > 2 else []
        closing_indices = [idx for idx, val in enumerate(h_row) if val and 'closing' in str(val).lower()]
        closing_col_idx = closing_indices[-1] if closing_indices else 23

        for r in stock_rows[3:]:
            if not r or len(r) < 3 or not r[1]:
                continue
            raw_item = str(r[1]).strip()
            item_name = normalize_item_name(raw_item)
            if not item_name or item_name not in BASE_PRICES:
                continue

            # Branch custom rate check
            try:
                rate_val = float(r[2]) if r[2] is not None else BASE_PRICES[item_name]
            except (ValueError, TypeError):
                rate_val = BASE_PRICES[item_name]

            if abs(rate_val - BASE_PRICES[item_name]) > 0.01:
                # Upsert branch rate rule for all sizes of this item
                for sz in get_sizes_for_item(item_name):
                    m_item = master_map.get((item_name, sz))
                    if m_item:
                        rule = db.query(ItemPriceRule).filter(
                            ItemPriceRule.master_item_id == m_item.id,
                            ItemPriceRule.branch_id == branch.id
                        ).first()
                        if not rule:
                            rule = ItemPriceRule(
                                master_item_id=m_item.id,
                                branch_id=branch.id,
                                state=branch.state,
                                custom_price=Decimal(str(rate_val))
                            )
                            db.add(rule)
                        else:
                            rule.custom_price = Decimal(str(rate_val))
                        db.flush()

            # July Closing Stock Quantity (not rupees amount)
            try:
                if len(r) > closing_col_idx and r[closing_col_idx] is not None:
                    raw_q = str(r[closing_col_idx]).strip().split(".")[0]
                    clean_q = re.sub(r"[^\d]", "", raw_q)
                    closing_qty = int(clean_q) if clean_q else 0
                else:
                    closing_qty = 0
            except (ValueError, TypeError):
                closing_qty = 0

            if closing_qty > 0:
                # Wearables go to 'Unassigned', Free-size goes to 'Free'
                target_size = "Free" if item_name not in SIZED_SHIRTS and item_name not in SIZED_TROUSERS and item_name not in SIZED_SHOES else "Unassigned"
                m_item = master_map.get((item_name, target_size))
                if m_item:
                    b_inv = db.query(BranchInventory).filter(
                        BranchInventory.branch_id == branch.id,
                        BranchInventory.master_item_id == m_item.id
                    ).first()
                    if not b_inv:
                        b_inv = BranchInventory(
                            branch_id=branch.id,
                            master_item_id=m_item.id,
                            quantity_available=closing_qty,
                            min_stock_threshold=5
                        )
                        db.add(b_inv)
                    else:
                        b_inv.quantity_available = closing_qty
                    db.flush()
                    total_opening_units += closing_qty

    db.commit()
    print(f"✅ July Closing Live Inventory loaded: {total_opening_units} total physical units across branches.")

    # Step 4: Import Working Records (1,794 Guard historical records)
    print("\n👮 Step 4: Importing Guard Working Sheets and Monthly Deductions...")
    total_guards_imported = 0
    total_deductions_imported = 0

    for spec in BRANCH_SPECS:
        b_name = spec["name"]
        branch = branch_map[b_name]
        sheet_work_name = spec["sheet_working"]

        if sheet_work_name not in wb.sheetnames:
            print(f"⚠️ Working sheet '{sheet_work_name}' not found, skipping.")
            continue

        ws_work = wb[sheet_work_name]
        work_rows = list(ws_work.iter_rows(values_only=True))

        current_block_date = datetime(2026, 4, 1)

        for r in work_rows:
            if not r or not any(r):
                continue

            # Detect month block headers (e.g. 2026-04-01, 2026-05-01, etc.)
            v0 = r[0]
            if isinstance(v0, datetime):
                current_block_date = datetime(v0.year, v0.month, 1)
                continue
            elif isinstance(v0, str) and re.match(r"^202\d-\d\d", v0.strip()):
                try:
                    parts = [int(p) for p in v0.strip()[:7].split("-")]
                    current_block_date = datetime(parts[0], parts[1], 1)
                    continue
                except Exception:
                    pass

            if not v0 or not str(v0).strip().isdigit() or len(r) < 3 or not r[2]:
                continue

            if any(k in str(r[2]).lower() for k in ["total", "amount", "month no deduction"]):
                continue

            ticket_no = str(r[1]).strip() if r[1] is not None else f"LEG-{r[0]}"
            guard_name = str(r[2]).strip()
            unit_name = str(r[3]).strip() if len(r) > 3 and r[3] is not None else ""

            def to_dec(val):
                try:
                    if val is None or str(val).strip() == "":
                        return Decimal("0.00")
                    clean_str = re.sub(r"[^\d.]", "", str(val))
                    return Decimal(clean_str) if clean_str else Decimal("0.00")
                except:
                    return Decimal("0.00")

            total_amount = to_dec(r[4]) if len(r) > 4 else Decimal("0.00")
            remarks = str(r[6]).strip() if len(r) > 6 and r[6] is not None else ""
            cash_val = to_dec(r[7]) if len(r) > 7 else Decimal("0.00")

            uniform_amount = to_dec(r[13]) if len(r) > 13 else Decimal("0.00")
            other_charges = to_dec(r[14]) if len(r) > 14 else Decimal("0.00")

            if uniform_amount == Decimal("0.00") and other_charges == Decimal("0.00"):
                uniform_amount = total_amount

            # Status classification
            rem_upper = remarks.upper()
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

            # Payment mode classification
            inst_text = str(r[5]).strip().upper() if len(r) > 5 and r[5] is not None else ""
            if "CASH" in inst_text or (cash_val >= total_amount and total_amount > 0):
                p_mode = PaymentMode.FULL_CASH
            elif cash_val > 0 and total_amount > cash_val:
                p_mode = PaymentMode.PARTIAL_CASH_AND_SALARY
            elif "FREE" in inst_text or total_amount == Decimal("0.00") or "FOC" in inst_text:
                p_mode = PaymentMode.FOC
            else:
                p_mode = PaymentMode.SALARY_2_MONTH_SPLIT

            # Check if this legacy record already exists for this branch, ticket, and month
            existing_issue = db.query(GuardIssue).filter(
                GuardIssue.branch_id == branch.id,
                GuardIssue.guard_ticket_no == ticket_no,
                GuardIssue.issued_at == current_block_date,
                GuardIssue.is_legacy_import == True
            ).first()

            if not existing_issue:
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
                    issued_by=admin_user.id
                )
                db.add(issue)
                db.flush()
            else:
                issue = existing_issue
                issue.guard_name = guard_name
                issue.site_name = unit_name
                issue.uniform_amount = uniform_amount
                issue.other_charges = other_charges
                issue.total_amount = total_amount
                issue.guard_status = g_status
                issue.issued_at = current_block_date
                db.flush()

            total_guards_imported += 1

            # Deductions from columns: 8 (1st Ins), 9 (2nd Ins), 10 (3rd Ins), 11 (4th Ins)
            ded_1 = to_dec(r[8]) if len(r) > 8 else Decimal("0.00")
            ded_2 = to_dec(r[9]) if len(r) > 9 else Decimal("0.00")
            ded_3 = to_dec(r[10]) if len(r) > 10 else Decimal("0.00")
            ded_4 = to_dec(r[11]) if len(r) > 11 else Decimal("0.00")

            month_str = current_block_date.strftime("%Y-%m")
            m_num = current_block_date.month
            y_num = current_block_date.year

            def get_month_str(offset):
                m = m_num + offset
                y = y_num
                while m > 12:
                    m -= 12
                    y += 1
                return f"{y:04d}-{m:02d}"

            deductions_data = [
                (1, ded_1, get_month_str(0)),
                (2, ded_2, get_month_str(1)),
                (3, ded_3, get_month_str(2)),
                (4, ded_4, get_month_str(3)),
            ]

            for ins_num, ded_amt, d_month in deductions_data:
                if ded_amt > Decimal("0.00"):
                    sd = db.query(SalaryDeduction).filter(
                        SalaryDeduction.guard_issue_id == issue.id,
                        SalaryDeduction.installment_number == ins_num
                    ).first()
                    if not sd:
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
                        total_deductions_imported += 1
                    else:
                        sd.amount = ded_amt
                        sd.actual_deducted_amount = ded_amt
                        sd.deduction_month = d_month
                        db.flush()

    db.commit()
    print(f"✅ Guard Working Records Imported: {total_guards_imported} records.")
    print(f"✅ Real Salary Deductions Imported: {total_deductions_imported} deductions.")

    print("\n========================================================")
    print("🎉 REAL DATA IMPORT FINISHED SUCCESSFULLY!")
    print(f"   • Branches Upserted: {len(branch_map)}")
    print(f"   • Master Catalog Size Variants: {len(master_map)}")
    print(f"   • July Closing Stock Units Loaded: {total_opening_units}")
    print(f"   • Guards Historical Working Records: {total_guards_imported}")
    print(f"   • Monthly Salary Deductions Tracked: {total_deductions_imported}")
    print("========================================================\n")


if __name__ == "__main__":
    import_all()
