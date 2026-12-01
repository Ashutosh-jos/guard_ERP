from decimal import Decimal
from datetime import datetime
from typing import List, Optional, Any
from pydantic import BaseModel, EmailStr
from database.models import (
    UserRole,
    DispatchStatus,
    PaymentMode,
    GuardIssueStatus,
    SalaryDeductionStatus,
    FocStatus,
    GuardStatus,
)


# Token & Auth Schemas
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class TokenData(BaseModel):
    user_id: Optional[int] = None
    role: Optional[UserRole] = None
    branch_id: Optional[int] = None


class UserLogin(BaseModel):
    email: EmailStr
    password: str


# Alias for auth router
LoginRequest = UserLogin


class UserBase(BaseModel):
    name: str
    email: EmailStr
    role: UserRole
    branch_id: Optional[int] = None
    is_active: bool = True


class UserCreate(UserBase):
    password: str


class UserResponse(UserBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


# Branch Schemas
class BranchBase(BaseModel):
    name: str
    code: str
    city: str
    state: Optional[str] = "Madhya Pradesh"
    branch_address: Optional[str] = None
    office_coordinator_name: Optional[str] = None
    coordinator_phone: Optional[str] = None
    coordinator_email: Optional[str] = None
    manager_name: Optional[str] = None
    phone: Optional[str] = None
    is_active: bool = True


class BranchCreate(BranchBase):
    pass


class BranchUpdate(BaseModel):
    phone: Optional[str] = None
    manager_name: Optional[str] = None
    coordinator_phone: Optional[str] = None
    office_coordinator_name: Optional[str] = None


class BranchResponse(BranchBase):
    id: int
    pending_cash_balance: Decimal
    total_settled_amount: Decimal
    created_at: datetime

    class Config:
        from_attributes = True


# Master Inventory Schemas
class MasterInventoryBase(BaseModel):
    item_name: str
    size: str
    unit_price: Decimal
    quantity_available: int
    min_stock_threshold: int = 10


class MasterInventoryCreate(MasterInventoryBase):
    pass


class MasterInventoryUpdate(BaseModel):
    unit_price: Optional[Decimal] = None
    quantity_available: Optional[int] = None
    min_stock_threshold: Optional[int] = None


class MasterInventoryResponse(MasterInventoryBase):
    id: int
    updated_at: datetime

    class Config:
        from_attributes = True


# Branch Inventory Schemas
class BranchInventoryResponse(BaseModel):
    id: int
    branch_id: int
    master_item_id: int
    quantity_available: int
    returned_used_quantity: int
    min_stock_threshold: int
    updated_at: datetime
    master_item: Optional[MasterInventoryResponse] = None

    class Config:
        from_attributes = True


class BranchReturnCreate(BaseModel):
    master_item_id: int
    qty: int
    guard_ticket_no: Optional[str] = None
    notes: Optional[str] = None


# Dispatch Schemas
class DispatchItemCreate(BaseModel):
    master_item_id: int
    qty_sent: int
    unit_price: Optional[Decimal] = None


class DispatchCreate(BaseModel):
    branch_id: int
    courier_name: Optional[str] = None
    courier_tracking_no: Optional[str] = None
    docket_no: Optional[str] = None
    dispatch_date: Optional[datetime] = None
    items: List[DispatchItemCreate]


class DispatchMarkDispatched(BaseModel):
    courier_name: str
    docket_no: Optional[str] = None
    dispatch_date: Optional[datetime] = None


class DispatchEdit(BaseModel):
    branch_id: Optional[int] = None
    courier_name: Optional[str] = None
    docket_no: Optional[str] = None
    dispatch_date: Optional[datetime] = None
    edit_remarks: Optional[str] = None
    items: List[DispatchItemCreate]


class DispatchCancel(BaseModel):
    cancel_reason: str


class DispatchItemReceive(BaseModel):
    master_item_id: int
    qty_received: int


class DispatchReceiveRequest(BaseModel):
    items: List[DispatchItemReceive]
    discrepancy_note: Optional[str] = None


class DispatchItemResponse(BaseModel):
    id: int
    dispatch_id: int
    master_item_id: int
    qty_sent: int
    qty_received: int
    unit_price: Decimal
    master_item: Optional[MasterInventoryResponse] = None

    class Config:
        from_attributes = True


class DispatchResponse(BaseModel):
    id: int
    challan_no: str
    branch_id: int
    total_value: Decimal
    status: DispatchStatus
    courier_name: Optional[str] = None
    courier_tracking_no: Optional[str] = None
    docket_no: Optional[str] = None
    dispatch_date: Optional[datetime] = None
    dispatched_at: datetime
    dispatched_by: int
    received_at: Optional[datetime] = None
    received_by: Optional[int] = None
    discrepancy_note: Optional[str] = None
    overdue_reminder_count: int
    cancel_reason: Optional[str] = None
    cancelled_at: Optional[datetime] = None
    cancelled_by: Optional[int] = None
    cancelled_by_name: Optional[str] = None
    edit_remarks: Optional[str] = None
    updated_at: Optional[datetime] = None
    branch: Optional[BranchResponse] = None
    items: List[DispatchItemResponse] = []

    class Config:
        from_attributes = True


# Guard Issue Schemas
class GuardIssueItemCreate(BaseModel):
    master_item_id: int
    qty: int
    unit_price: Optional[Decimal] = None


class GuardIssueCreate(BaseModel):
    guard_ticket_no: str
    guard_name: str
    guard_phone: Optional[str] = None
    site_name: Optional[str] = None
    payment_mode: PaymentMode
    items: List[GuardIssueItemCreate]
    uniform_amount: Optional[Decimal] = Decimal("0.00")
    other_charges: Optional[Decimal] = Decimal("0.00")
    cash_paid_now: Optional[Decimal] = Decimal("0.00")
    installment_count: Optional[int] = 0
    item_summary: Optional[str] = None
    remarks: Optional[str] = None
    guard_status: Optional[GuardStatus] = GuardStatus.ACTIVE
    foc_reason: Optional[str] = None  # Mandatory if payment_mode is FOC


class GuardIssueItemResponse(BaseModel):
    id: int
    guard_issue_id: int
    master_item_id: int
    qty: int
    unit_price: Decimal
    master_item: Optional[MasterInventoryResponse] = None

    class Config:
        from_attributes = True


class SalaryDeductionResponse(BaseModel):
    id: int
    guard_issue_id: int
    branch_id: int
    guard_ticket_no: str
    guard_name: str
    installment_number: int
    amount: Decimal
    actual_deducted_amount: Decimal = Decimal("0.00")
    deduction_month: str
    status: SalaryDeductionStatus
    created_at: datetime

    class Config:
        from_attributes = True


class SalaryDeductionStatusUpdate(BaseModel):
    status: SalaryDeductionStatus


class GuardIssueResponse(BaseModel):
    id: int
    branch_id: int
    guard_ticket_no: str
    guard_name: str
    guard_phone: Optional[str] = None
    site_name: Optional[str] = None
    uniform_amount: Decimal = Decimal("0.00")
    other_charges: Decimal = Decimal("0.00")
    total_amount: Decimal
    cash_paid_now: Decimal = Decimal("0.00")
    installment_count: int = 0
    item_summary: Optional[str] = None
    remarks: Optional[str] = None
    guard_status: GuardStatus = GuardStatus.ACTIVE
    is_legacy_import: bool = False
    payment_mode: PaymentMode
    status: GuardIssueStatus
    issued_at: datetime
    issued_by: int
    branch: Optional[BranchResponse] = None
    items: List[GuardIssueItemResponse] = []
    salary_deductions: List[SalaryDeductionResponse] = []

    class Config:
        from_attributes = True


# FOC Schemas
class FocRequestCreate(BaseModel):
    guard_issue_id: int
    reason: str


class FocReviewRequest(BaseModel):
    review_note: Optional[str] = None


class FocRequestResponse(BaseModel):
    id: int
    guard_issue_id: int
    branch_id: int
    reason: str
    status: FocStatus
    approval_attachment_url: Optional[str] = None
    request_attachment_url: Optional[str] = None
    requested_by: int
    requested_at: datetime
    reviewed_by: Optional[int] = None
    reviewed_at: Optional[datetime] = None
    review_note: Optional[str] = None
    guard_issue: Optional[GuardIssueResponse] = None
    branch: Optional[BranchResponse] = None

    class Config:
        from_attributes = True


# Branch Settlement (HO ONLY)
class BranchSettlementCreate(BaseModel):
    payment_ref_no: str
    payment_mode: str = "BANK_TRANSFER"
    remarks: Optional[str] = None


class BranchSettlementResponse(BaseModel):
    id: int
    branch_id: int
    previous_balance: Decimal
    amount_settled: Decimal
    remaining_balance: Decimal
    payment_ref_no: str
    payment_mode: str
    remarks: Optional[str] = None
    settled_by: int
    settled_at: datetime
    branch: Optional[BranchResponse] = None

    class Config:
        from_attributes = True


# Notifications
class NotificationResponse(BaseModel):
    id: int
    dispatch_id: int
    branch_id: int
    target_role: str
    message: str
    alert_cycle: int
    is_read: bool
    created_at: datetime
    dispatch: Optional[DispatchResponse] = None
    branch: Optional[BranchResponse] = None

    class Config:
        from_attributes = True


# Audit Log
class AuditLogResponse(BaseModel):
    id: int
    action: str
    module: str
    actor_id: Optional[int] = None
    actor_role: Optional[str] = None
    branch_id: Optional[int] = None
    details: Optional[Any] = None
    created_at: datetime

    class Config:
        from_attributes = True


# Pricing Rules Schemas
class ItemPriceRuleBase(BaseModel):
    master_item_id: int
    state: Optional[str] = None
    branch_id: Optional[int] = None
    custom_price: Decimal


class ItemPriceRuleCreate(ItemPriceRuleBase):
    pass


class ItemPriceRuleItemInput(BaseModel):
    master_item_id: int
    custom_price: Decimal


class ItemPriceRuleBulkUpsert(BaseModel):
    state: Optional[str] = None
    branch_id: Optional[int] = None
    items: List[ItemPriceRuleItemInput]


class ItemPriceRuleResponse(ItemPriceRuleBase):
    id: int
    updated_at: datetime
    master_item: Optional[MasterInventoryResponse] = None
    branch: Optional[BranchResponse] = None

    class Config:
        from_attributes = True


class EffectivePriceItem(BaseModel):
    master_item_id: int
    item_name: str
    size: str
    base_price: Decimal
    effective_price: Decimal
    price_source: str  # "BRANCH_RATE" | "STATE_RATE" | "MASTER_RATE"
    quantity_available: int


# Recovery Matrix Schemas (Uniform Issue & Recovery Status Format)
class MonthlyRecoveryCell(BaseModel):
    deduction_id: Optional[int] = None
    scheduled_amount: Decimal = Decimal("0.00")
    actual_deducted_amount: Decimal = Decimal("0.00")
    status: Optional[str] = None


class RecoveryGuardRow(BaseModel):
    issue_id: int
    date: str
    s_no: int
    ticket_no: str
    employee_name: str
    client_unit_name: str
    item_name: str
    rate: Decimal
    installments: int
    cash: Decimal
    monthly_deductions: Any
    total_recovered: Decimal
    balance: Decimal
    remarks: Optional[str] = None
    branch_id: int
    branch_name: str
    is_legacy_import: bool = False


class RecoveryMatrixResponse(BaseModel):
    months: List[str]
    month_labels: List[str]
    rows: List[RecoveryGuardRow]
    summary: dict


class RecoveryUpdatePayload(BaseModel):
    remarks: Optional[str] = None
    deductions: Optional[List[dict]] = None


# Split Size Schemas
class SplitSizeAllocation(BaseModel):
    size: str
    quantity: int


class SplitSizeRequest(BaseModel):
    branch_id: int
    item_name: str
    allocations: List[SplitSizeAllocation]


