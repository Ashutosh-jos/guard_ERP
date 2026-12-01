from decimal import Decimal
from datetime import datetime, timedelta
from database.database import engine, SessionLocal, Base, DATABASE_URL, ensure_mysql_database_exists
from database.models import (
    Branch,
    User,
    UserRole,
    MasterInventory,
    BranchInventory,
    Dispatch,
    DispatchItem,
    DispatchStatus,
)
from utils.jwt_helper import get_password_hash


def seed_database():
    print("=" * 60)
    print("Seeding Uniform Management & Financial Ledger Database...")
    print("=" * 60)

    # Auto create database if MySQL, then tables
    ensure_mysql_database_exists(DATABASE_URL)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    try:
        # 1. Seed Branches
        indore_branch = db.query(Branch).filter(Branch.code == "IND-MAH-01").first()
        if not indore_branch:
            indore_branch = Branch(
                name="Indore – Mahalaxmi Branch",
                code="IND-MAH-01",
                city="Indore",
                manager_name="Rajesh Sharma",
                phone="9876543210",
                pending_cash_balance=Decimal("0.00"),
                total_settled_amount=Decimal("0.00"),
            )
            db.add(indore_branch)
            db.flush()
            print(" Created: Indore – Mahalaxmi Branch")

        bhopal_branch = db.query(Branch).filter(Branch.code == "BPL-MPN-02").first()
        if not bhopal_branch:
            bhopal_branch = Branch(
                name="Bhopal – MP Nagar Branch",
                code="BPL-MPN-02",
                city="Bhopal",
                manager_name="Amit Verma",
                phone="9823456789",
                pending_cash_balance=Decimal("0.00"),
                total_settled_amount=Decimal("0.00"),
            )
            db.add(bhopal_branch)
            db.flush()
            print(" Created: Bhopal – MP Nagar Branch")

        # 2. Seed Users
        # HO_ADMIN
        admin_user = db.query(User).filter(User.email == "admin@securityerp.com").first()
        if not admin_user:
            admin_user = User(
                name="Head Office Super Admin",
                email="admin@securityerp.com",
                password_hash=get_password_hash("adminpassword123"),
                role=UserRole.HO_ADMIN,
                branch_id=None,
                is_active=True,
            )
            db.add(admin_user)
            print(" Created User: admin@securityerp.com (HO_ADMIN / adminpassword123)")

        # BRANCH_MANAGER (Indore)
        manager_user = db.query(User).filter(User.email == "manager.indore@securityerp.com").first()
        if not manager_user:
            manager_user = User(
                name="Rajesh Sharma",
                email="manager.indore@securityerp.com",
                password_hash=get_password_hash("managerpassword123"),
                role=UserRole.BRANCH_MANAGER,
                branch_id=indore_branch.id,
                is_active=True,
            )
            db.add(manager_user)
            print(" Created User: manager.indore@securityerp.com (BRANCH_MANAGER / managerpassword123)")

        # ACCOUNTS
        accounts_user = db.query(User).filter(User.email == "accounts@securityerp.com").first()
        if not accounts_user:
            accounts_user = User(
                name="Accounts & Payroll Lead",
                email="accounts@securityerp.com",
                password_hash=get_password_hash("accountspassword123"),
                role=UserRole.ACCOUNTS,
                branch_id=None,
                is_active=True,
            )
            db.add(accounts_user)
            print(" Created User: accounts@securityerp.com (ACCOUNTS / accountspassword123)")

        db.flush()

        # 3. Seed Master Inventory Items
        master_items_data = [
            ("Shirt", "38", Decimal("450.00"), 150),
            ("Shirt", "40", Decimal("450.00"), 180),
            ("Shirt", "42", Decimal("450.00"), 120),
            ("Shirt", "44", Decimal("450.00"), 90),
            ("Pant", "30", Decimal("550.00"), 100),
            ("Pant", "32", Decimal("550.00"), 150),
            ("Pant", "34", Decimal("550.00"), 130),
            ("Pant", "36", Decimal("550.00"), 80),
            ("Shoes", "7", Decimal("850.00"), 60),
            ("Shoes", "8", Decimal("850.00"), 90),
            ("Shoes", "9", Decimal("850.00"), 100),
            ("Shoes", "10", Decimal("850.00"), 50),
            ("Cap", "Free", Decimal("120.00"), 250),
            ("Belt", "Free", Decimal("150.00"), 200),
            ("Lanyard", "Free", Decimal("50.00"), 300),
            ("Whistle", "Free", Decimal("40.00"), 300),
        ]

        master_records = []
        for name, size, price, qty in master_items_data:
            m_item = db.query(MasterInventory).filter(
                MasterInventory.item_name == name,
                MasterInventory.size == size
            ).first()
            if not m_item:
                m_item = MasterInventory(
                    item_name=name,
                    size=size,
                    unit_price=price,
                    quantity_available=qty,
                    min_stock_threshold=10,
                )
                db.add(m_item)
                db.flush()
                print(f"  Created Master Stock: {name} - Size {size} (₹{price})")
            master_records.append(m_item)

        # 4. Seed Initial Branch Inventory for Indore Branch
        for m_item in master_records:
            b_inv = db.query(BranchInventory).filter(
                BranchInventory.branch_id == indore_branch.id,
                BranchInventory.master_item_id == m_item.id,
            ).first()
            if not b_inv:
                b_inv = BranchInventory(
                    branch_id=indore_branch.id,
                    master_item_id=m_item.id,
                    quantity_available=25,
                    returned_used_quantity=0,
                    min_stock_threshold=5,
                )
                db.add(b_inv)
        print(" Seeded Branch Inventory (25 units each) for Indore – Mahalaxmi Branch")

        # 5. Seed a Sample IN_TRANSIT Dispatch for Testing Overdue Alert
        existing_dispatch = db.query(Dispatch).filter(Dispatch.challan_no == "CH-2026-0001").first()
        if not existing_dispatch and admin_user:
            dispatch_time = datetime.utcnow() - timedelta(hours=26)  # 26 hours ago to test 24h overdue alert
            test_item1 = master_records[0]
            test_item2 = master_records[4]
            total_val = (test_item1.unit_price * Decimal("10")) + (test_item2.unit_price * Decimal("10"))

            sample_dispatch = Dispatch(
                challan_no="CH-2026-0001",
                branch_id=indore_branch.id,
                total_value=total_val,
                status=DispatchStatus.IN_TRANSIT,
                dispatched_at=dispatch_time,
                dispatched_by=admin_user.id,
            )
            db.add(sample_dispatch)
            db.flush()

            item1 = DispatchItem(
                dispatch_id=sample_dispatch.id,
                master_item_id=test_item1.id,
                qty_sent=10,
                qty_received=0,
                unit_price=test_item1.unit_price,
            )
            item2 = DispatchItem(
                dispatch_id=sample_dispatch.id,
                master_item_id=test_item2.id,
                qty_sent=10,
                qty_received=0,
                unit_price=test_item2.unit_price,
            )
            db.add(item1)
            db.add(item2)
            print(" Created Sample Overdue Dispatch: CH-2026-0001 (IN_TRANSIT, 26h ago)")

        db.commit()
        print("\n Seeding completed successfully!")
        print("\n--- Demo Logins Ready ---")
        print("HO Admin       : admin@securityerp.com / adminpassword123")
        print("Branch Manager : manager.indore@securityerp.com / managerpassword123")
        print("Accounts Lead  : accounts@securityerp.com / accountspassword123")
        print("=" * 60)

    except Exception as e:
        db.rollback()
        print(f"\n Seeding failed: {e}")
        raise e
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
