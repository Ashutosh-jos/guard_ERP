import enum
from typing import Optional
from datetime import datetime
from sqlalchemy import (
    Column,
    Integer,
    SmallInteger,
    String,
    Text,
    DECIMAL,
    Boolean,
    DateTime,
    ForeignKey,
    UniqueConstraint,
    JSON,
    Enum as SAEnum,
)
from sqlalchemy.orm import relationship
from .database import Base


class UserRole(str, enum.Enum):
    HO_ADMIN = "HO_ADMIN"
    BRANCH_MANAGER = "BRANCH_MANAGER"
    ACCOUNTS = "ACCOUNTS"


class DispatchStatus(str, enum.Enum):
    READY_TO_DISPATCH = "READY_TO_DISPATCH"
    IN_TRANSIT = "IN_TRANSIT"
    RECEIVED = "RECEIVED"
    DISCREPANCY = "DISCREPANCY"
    CANCELLED = "CANCELLED"


class PaymentMode(str, enum.Enum):
    FULL_CASH = "FULL_CASH"
    FULL_UPI = "FULL_UPI"
    SALARY_2_MONTH_SPLIT = "SALARY_2_MONTH_SPLIT"
    PARTIAL_CASH_AND_SALARY = "PARTIAL_CASH_AND_SALARY"
    FOC = "FOC"


class GuardIssueStatus(str, enum.Enum):
    COMPLETED = "COMPLETED"
    PENDING_FOC_APPROVAL = "PENDING_FOC_APPROVAL"
    REJECTED = "REJECTED"


class GuardStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    LEFT_LOSS = "LEFT_LOSS"
    UNIFORM_RETURNED = "UNIFORM_RETURNED"
    REJOINING = "REJOINING"
    UNIFORM_NOT_ISSUED = "UNIFORM_NOT_ISSUED"


class SalaryDeductionStatus(str, enum.Enum):
    PENDING = "PENDING"
    DEDUCTED = "DEDUCTED"
    FNF_RECOVERY = "FNF_RECOVERY"


class FocStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


# 1. branches
class Branch(Base):
    __tablename__ = "branches"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    code = Column(String(50), unique=True, nullable=False, index=True)
    city = Column(String(100), nullable=False)
    state = Column(String(100), default="Madhya Pradesh", nullable=False)
    branch_address = Column(Text, nullable=True)
    office_coordinator_name = Column(String(150), nullable=True)
    coordinator_phone = Column(String(20), nullable=True)
    coordinator_email = Column(String(150), nullable=True)
    manager_name = Column(String(100), nullable=True)
    phone = Column(String(20), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    pending_cash_balance = Column(DECIMAL(10, 2), default=0.00, nullable=False)
    total_settled_amount = Column(DECIMAL(10, 2), default=0.00, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    users = relationship("User", foreign_keys="[User.branch_id]", back_populates="branch")
    inventory = relationship("BranchInventory", back_populates="branch")
    dispatches = relationship("Dispatch", back_populates="branch")
    guard_issues = relationship("GuardIssue", back_populates="branch")
    settlements = relationship("BranchSettlement", back_populates="branch")


# 2. users
class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    employee_id = Column(String(50), unique=True, nullable=True, index=True)
    email = Column(String(120), unique=True, nullable=False, index=True)
    phone = Column(String(20), nullable=True)
    designation = Column(String(100), nullable=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(SAEnum(UserRole), nullable=False, default=UserRole.BRANCH_MANAGER)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    requested_branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    approval_status = Column(String(30), default="APPROVED", nullable=False)
    rejection_reason = Column(Text, nullable=True)
    approved_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    must_change_password = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    branch = relationship("Branch", foreign_keys=[branch_id], back_populates="users")
    requested_branch = relationship("Branch", foreign_keys=[requested_branch_id])
    approver = relationship("User", remote_side=[id], foreign_keys=[approved_by])


# 2b. password_reset_requests
class PasswordResetRequest(Base):
    __tablename__ = "password_reset_requests"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    status = Column(String(20), default="PENDING", nullable=False)  # PENDING, COMPLETED, REJECTED
    requested_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    resolved_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    resolved_at = Column(DateTime, nullable=True)

    user = relationship("User", foreign_keys=[user_id])
    resolver = relationship("User", foreign_keys=[resolved_by])


# 3. master_inventory
class MasterInventory(Base):
    __tablename__ = "master_inventory"

    id = Column(Integer, primary_key=True, index=True)
    item_name = Column(String(100), nullable=False)
    size = Column(String(20), nullable=False)
    unit_price = Column(DECIMAL(10, 2), nullable=False, default=0.00)
    quantity_available = Column(Integer, default=0, nullable=False)
    min_stock_threshold = Column(Integer, default=10, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("item_name", "size", name="uq_master_inventory_item_size"),
    )


# 4. branch_inventory
class BranchInventory(Base):
    __tablename__ = "branch_inventory"

    id = Column(Integer, primary_key=True, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=False, index=True)
    master_item_id = Column(Integer, ForeignKey("master_inventory.id"), nullable=False, index=True)
    quantity_available = Column(Integer, default=0, nullable=False)
    returned_used_quantity = Column(Integer, default=0, nullable=False)
    min_stock_threshold = Column(Integer, default=5, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    branch = relationship("Branch", back_populates="inventory")
    master_item = relationship("MasterInventory")

    __table_args__ = (
        UniqueConstraint("branch_id", "master_item_id", name="uq_branch_master_item"),
    )


# 5. dispatches
class Dispatch(Base):
    __tablename__ = "dispatches"

    id = Column(Integer, primary_key=True, index=True)
    challan_no = Column(String(50), unique=True, nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=False, index=True)
    total_value = Column(DECIMAL(10, 2), nullable=False, default=0.00)
    status = Column(SAEnum(DispatchStatus), default=DispatchStatus.READY_TO_DISPATCH, nullable=False)
    courier_name = Column(String(150), nullable=True)
    courier_tracking_no = Column(String(100), nullable=True)
    docket_no = Column(String(100), nullable=True)
    dispatch_date = Column(DateTime, nullable=True)
    dispatched_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    dispatched_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    received_at = Column(DateTime, nullable=True)
    received_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    discrepancy_note = Column(Text, nullable=True)
    last_reminder_sent_at = Column(DateTime, nullable=True)
    overdue_reminder_count = Column(Integer, default=0, nullable=False)
    cancel_reason = Column(Text, nullable=True)
    cancelled_at = Column(DateTime, nullable=True)
    cancelled_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    edit_remarks = Column(Text, nullable=True)
    updated_at = Column(DateTime, nullable=True, onupdate=datetime.utcnow)

    branch = relationship("Branch", back_populates="dispatches")
    sender = relationship("User", foreign_keys=[dispatched_by])
    receiver = relationship("User", foreign_keys=[received_by])
    canceller = relationship("User", foreign_keys=[cancelled_by])
    items = relationship("DispatchItem", back_populates="dispatch", cascade="all, delete-orphan")

    @property
    def cancelled_by_name(self) -> Optional[str]:
        return self.canceller.name if self.canceller else None


# 6. dispatch_items
class DispatchItem(Base):
    __tablename__ = "dispatch_items"

    id = Column(Integer, primary_key=True, index=True)
    dispatch_id = Column(Integer, ForeignKey("dispatches.id"), nullable=False, index=True)
    master_item_id = Column(Integer, ForeignKey("master_inventory.id"), nullable=False)
    qty_sent = Column(Integer, nullable=False)
    qty_received = Column(Integer, default=0, nullable=False)
    unit_price = Column(DECIMAL(10, 2), nullable=False, default=0.00)

    dispatch = relationship("Dispatch", back_populates="items")
    master_item = relationship("MasterInventory")


# 7. guard_issues
class GuardIssue(Base):
    __tablename__ = "guard_issues"

    id = Column(Integer, primary_key=True, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=False, index=True)
    guard_ticket_no = Column(String(50), nullable=False, index=True)
    guard_name = Column(String(100), nullable=False)
    guard_phone = Column(String(20), nullable=True)
    site_name = Column(String(100), nullable=True)
    uniform_amount = Column(DECIMAL(10, 2), nullable=False, default=0.00)
    other_charges = Column(DECIMAL(10, 2), nullable=False, default=0.00)
    total_amount = Column(DECIMAL(10, 2), nullable=False, default=0.00)
    cash_paid_now = Column(DECIMAL(10, 2), nullable=False, default=0.00)
    installment_count = Column(Integer, nullable=False, default=0)
    item_summary = Column(String(255), nullable=True)
    remarks = Column(Text, nullable=True)
    guard_status = Column(SAEnum(GuardStatus), default=GuardStatus.ACTIVE, nullable=False)
    is_legacy_import = Column(Boolean, nullable=False, default=False)
    payment_mode = Column(SAEnum(PaymentMode), nullable=False)
    status = Column(SAEnum(GuardIssueStatus), default=GuardIssueStatus.COMPLETED, nullable=False)
    issued_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    issued_by = Column(Integer, ForeignKey("users.id"), nullable=False)

    branch = relationship("Branch", back_populates="guard_issues")
    issuer = relationship("User")
    items = relationship("GuardIssueItem", back_populates="guard_issue", cascade="all, delete-orphan")
    salary_deductions = relationship("SalaryDeduction", back_populates="guard_issue")
    foc_request = relationship("FocRequest", uselist=False, back_populates="guard_issue")


# 8. guard_issue_items
class GuardIssueItem(Base):
    __tablename__ = "guard_issue_items"

    id = Column(Integer, primary_key=True, index=True)
    guard_issue_id = Column(Integer, ForeignKey("guard_issues.id"), nullable=False, index=True)
    master_item_id = Column(Integer, ForeignKey("master_inventory.id"), nullable=False)
    qty = Column(Integer, nullable=False, default=1)
    unit_price = Column(DECIMAL(10, 2), nullable=False, default=0.00)

    guard_issue = relationship("GuardIssue", back_populates="items")
    master_item = relationship("MasterInventory")


# 9. salary_deductions
class SalaryDeduction(Base):
    __tablename__ = "salary_deductions"

    id = Column(Integer, primary_key=True, index=True)
    guard_issue_id = Column(Integer, ForeignKey("guard_issues.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=False, index=True)
    guard_ticket_no = Column(String(50), nullable=False, index=True)
    guard_name = Column(String(100), nullable=False)
    installment_number = Column(SmallInteger, nullable=False)
    amount = Column(DECIMAL(10, 2), nullable=False)
    actual_deducted_amount = Column(DECIMAL(10, 2), nullable=False, default=0.00)
    deduction_month = Column(String(7), nullable=False)
    status = Column(SAEnum(SalaryDeductionStatus), default=SalaryDeductionStatus.PENDING, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    guard_issue = relationship("GuardIssue", back_populates="salary_deductions")
    branch = relationship("Branch")


# 10. foc_requests
class FocRequest(Base):
    __tablename__ = "foc_requests"

    id = Column(Integer, primary_key=True, index=True)
    guard_issue_id = Column(Integer, ForeignKey("guard_issues.id"), nullable=False, unique=True, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=False, index=True)
    reason = Column(Text, nullable=False)
    status = Column(SAEnum(FocStatus), default=FocStatus.PENDING, nullable=False)
    approval_attachment_url = Column(String(500), nullable=True)
    request_attachment_url = Column(String(500), nullable=True)
    requested_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    requested_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    reviewed_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    review_note = Column(Text, nullable=True)

    guard_issue = relationship("GuardIssue", back_populates="foc_request")
    requester = relationship("User", foreign_keys=[requested_by])
    reviewer = relationship("User", foreign_keys=[reviewed_by])
    branch = relationship("Branch")


# 11. branch_settlements
class BranchSettlement(Base):
    __tablename__ = "branch_settlements"

    id = Column(Integer, primary_key=True, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=False, index=True)
    previous_balance = Column(DECIMAL(10, 2), nullable=False)
    amount_settled = Column(DECIMAL(10, 2), nullable=False)
    remaining_balance = Column(DECIMAL(10, 2), nullable=False)
    payment_ref_no = Column(String(100), nullable=False)
    payment_mode = Column(String(50), nullable=False, default="BANK_TRANSFER")
    remarks = Column(Text, nullable=True)
    settled_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    settled_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    branch = relationship("Branch", back_populates="settlements")
    settler = relationship("User")


# 12. notifications
class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    dispatch_id = Column(Integer, ForeignKey("dispatches.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=False)
    target_role = Column(String(30), default="HO_ADMIN", nullable=False)
    message = Column(Text, nullable=False)
    alert_cycle = Column(Integer, default=1, nullable=False)
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    dispatch = relationship("Dispatch")
    branch = relationship("Branch")


# 13. audit_logs
class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    action = Column(String(100), nullable=False)
    module = Column(String(50), nullable=False)
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    actor_role = Column(String(30), nullable=True)
    branch_id = Column(Integer, nullable=True)
    details = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    actor = relationship("User")


# 14. item_price_rules
class ItemPriceRule(Base):
    __tablename__ = "item_price_rules"

    id = Column(Integer, primary_key=True, index=True)
    master_item_id = Column(Integer, ForeignKey("master_inventory.id"), nullable=False, index=True)
    state = Column(String(100), nullable=True, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True, index=True)
    custom_price = Column(DECIMAL(10, 2), nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    master_item = relationship("MasterInventory")
    branch = relationship("Branch")


def resolve_item_price(db, master_item, branch):
    """
    Strict 3-level priority pricing resolver:
    1. Branch-specific rule (branch_id == branch.id) -> returns (custom_price, "BRANCH_RATE")
    2. State-specific rule (state == branch.state and branch_id IS NULL) -> returns (custom_price, "STATE_RATE")
    3. Fallback (master_item.unit_price) -> returns (master_item.unit_price, "MASTER_RATE")
    """
    if branch and getattr(branch, "id", None):
        branch_rule = (
            db.query(ItemPriceRule)
            .filter(
                ItemPriceRule.master_item_id == master_item.id,
                ItemPriceRule.branch_id == branch.id,
            )
            .first()
        )
        if branch_rule:
            return branch_rule.custom_price, "BRANCH_RATE"

    if branch and getattr(branch, "state", None):
        state_rule = (
            db.query(ItemPriceRule)
            .filter(
                ItemPriceRule.master_item_id == master_item.id,
                ItemPriceRule.state == branch.state,
                ItemPriceRule.branch_id.is_(None),
            )
            .first()
        )
        if state_rule:
            return state_rule.custom_price, "STATE_RATE"

    return master_item.unit_price, "MASTER_RATE"
