from datetime import datetime
from typing import Optional
from pydantic import BaseModel, EmailStr
from database.models import UserRole


class LoginRequest(BaseModel):
    email_or_emp_id: Optional[str] = None
    email: Optional[str] = None
    password: str


class RegisterRequest(BaseModel):
    full_name: str
    employee_id: str
    email: EmailStr
    phone: str
    designation: Optional[str] = None
    requested_branch_id: Optional[int] = None
    password: str
    confirm_password: str


class ForgotPasswordRequest(BaseModel):
    email_or_emp_id: str
    phone: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str
    confirm_password: str


class UserResponse(BaseModel):
    id: int
    user_id: int
    email: str
    name: str
    full_name: str
    employee_id: Optional[str] = None
    phone: Optional[str] = None
    designation: Optional[str] = None
    role: UserRole
    branch_id: Optional[int] = None
    branch_name: Optional[str] = None
    requested_branch_id: Optional[int] = None
    requested_branch_name: Optional[str] = None
    approval_status: str = "APPROVED"
    rejection_reason: Optional[str] = None
    must_change_password: bool = False
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class Token(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse
