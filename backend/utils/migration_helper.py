from sqlalchemy import text
from database.database import engine
from database.models import Base


def migrate_database_schema():
    """Ensure all tables and newly added columns exist safely."""
    Base.metadata.create_all(bind=engine)

    table_columns_map = {
        "branches": [
            ("state", "VARCHAR(100) DEFAULT 'Madhya Pradesh'"),
            ("branch_address", "TEXT"),
            ("office_coordinator_name", "VARCHAR(150)"),
            ("coordinator_phone", "VARCHAR(20)"),
            ("coordinator_email", "VARCHAR(150)"),
            ("is_active", "BOOLEAN DEFAULT 1"),
        ],
        "guard_issues": [
            ("cash_paid_now", "DECIMAL(10, 2) DEFAULT 0.00"),
            ("installment_count", "INT DEFAULT 0"),
            ("item_summary", "VARCHAR(255)"),
            ("remarks", "TEXT"),
            ("is_legacy_import", "BOOLEAN DEFAULT 0"),
            ("uniform_amount", "DECIMAL(10, 2) DEFAULT 0.00"),
            ("other_charges", "DECIMAL(10, 2) DEFAULT 0.00"),
            ("guard_status", "VARCHAR(30) DEFAULT 'ACTIVE'"),
        ],
        "salary_deductions": [
            ("actual_deducted_amount", "DECIMAL(10, 2) DEFAULT 0.00"),
        ],
        "dispatches": [
            ("courier_name", "VARCHAR(150)"),
            ("courier_tracking_no", "VARCHAR(100)"),
            ("docket_no", "VARCHAR(100)"),
            ("dispatch_date", "DATETIME"),
            ("cancel_reason", "TEXT"),
            ("cancelled_at", "DATETIME"),
            ("cancelled_by", "INT"),
            ("edit_remarks", "TEXT"),
            ("updated_at", "DATETIME"),
        ],
        "users": [
            ("employee_id", "VARCHAR(50)"),
            ("phone", "VARCHAR(20)"),
            ("designation", "VARCHAR(100)"),
            ("requested_branch_id", "INT"),
            ("approval_status", "VARCHAR(30) DEFAULT 'APPROVED'"),
            ("rejection_reason", "TEXT"),
            ("approved_by", "INT"),
            ("approved_at", "DATETIME"),
            ("must_change_password", "BOOLEAN DEFAULT 0"),
        ],
    }

    with engine.connect() as conn:
        for table_name, cols in table_columns_map.items():
            for col_name, col_type in cols:
                try:
                    conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_type};"))
                    conn.commit()
                except Exception:
                    # Column already exists or table doesn't support ALTER
                    pass
        try:
            conn.execute(text("CREATE UNIQUE INDEX ix_users_employee_id ON users(employee_id);"))
            conn.commit()
        except Exception:
            pass
        try:
            conn.execute(text("UPDATE users SET approval_status = 'APPROVED' WHERE approval_status IS NULL;"))
            conn.commit()
        except Exception:
            pass
        try:
            conn.execute(text("UPDATE branches SET is_active = 1 WHERE is_active IS NULL;"))
            conn.execute(text("UPDATE branches SET state = 'Madhya Pradesh' WHERE UPPER(TRIM(state)) = 'MP';"))
            conn.execute(text("""
                UPDATE branches SET is_active = 0
                WHERE (name LIKE '%Dewas%' OR name LIKE '%Ujjain%')
                  AND NOT EXISTS (SELECT 1 FROM guard_issues gi WHERE gi.branch_id = branches.id)
                  AND COALESCE((SELECT SUM(bi.quantity_available) FROM branch_inventory bi WHERE bi.branch_id = branches.id), 0) = 0;
            """))
            conn.commit()
        except Exception:
            pass
