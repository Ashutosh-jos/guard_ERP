import random
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database.database import get_db
from database.models import User, UserRole, Branch, PasswordResetRequest, AuditLog
from utils.jwt_helper import require_ho_admin, get_password_hash
from modules.auth.auth_service import serialize_user

usersRouter = APIRouter(prefix="/api/users", tags=["User Management (HO Admin)"])


class ApproveUserPayload(BaseModel):
    role: UserRole
    branch_id: Optional[int] = None


class RejectUserPayload(BaseModel):
    rejection_reason: str


class UpdateUserPayload(BaseModel):
    name: Optional[str] = None
    role: Optional[UserRole] = None
    branch_id: Optional[int] = None
    phone: Optional[str] = None
    designation: Optional[str] = None
    is_active: Optional[bool] = None


class AdminResetPasswordPayload(BaseModel):
    new_password: Optional[str] = None


@usersRouter.get("")
def list_users_and_requests(
    approval_status: Optional[str] = Query("ALL", description="PENDING | APPROVED | REJECTED | ALL"),
    current_user: User = Depends(require_ho_admin),
    db: Session = Depends(get_db),
):
    query = db.query(User)
    status_norm = (approval_status or "ALL").strip().upper()
    if status_norm in ("PENDING", "APPROVED", "REJECTED"):
        query = query.filter(User.approval_status == status_norm)

    users = query.order_by(User.created_at.desc(), User.id.desc()).all()

    pending_resets = (
        db.query(PasswordResetRequest)
        .filter(PasswordResetRequest.status == "PENDING")
        .order_by(PasswordResetRequest.requested_at.desc())
        .all()
    )

    reset_list = [
        {
            "id": r.id,
            "user_id": r.user_id,
            "user_name": r.user.name if r.user else "",
            "employee_id": r.user.employee_id if r.user else None,
            "email": r.user.email if r.user else "",
            "phone": r.user.phone if r.user else "",
            "role": r.user.role.value if r.user else "",
            "branch_name": r.user.branch.name if (r.user and r.user.branch) else None,
            "status": r.status,
            "requested_at": r.requested_at,
        }
        for r in pending_resets
    ]

    pending_approvals_count = db.query(User).filter(User.approval_status == "PENDING").count()
    pending_resets_count = len(reset_list)
    total_users = db.query(User).count()

    return {
        "users": [serialize_user(u) for u in users],
        "pending_reset_requests": reset_list,
        "counts": {
            "pending_approvals": pending_approvals_count,
            "pending_resets": pending_resets_count,
            "total_badge": pending_approvals_count + pending_resets_count,
            "total_users": total_users,
        },
    }


@usersRouter.post("/{user_id}/approve")
def approve_user(
    user_id: int,
    payload: ApproveUserPayload,
    current_user: User = Depends(require_ho_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    if payload.role == UserRole.BRANCH_MANAGER:
        if not payload.branch_id:
            raise HTTPException(status_code=400, detail="Assigned Branch is mandatory for Branch Manager role.")
        branch = db.query(Branch).filter(Branch.id == payload.branch_id, Branch.is_active == True).first()
        if not branch:
            raise HTTPException(status_code=400, detail="Selected branch does not exist or is inactive.")
        assigned_branch_id = branch.id
    else:
        assigned_branch_id = None

    user.role = payload.role
    user.branch_id = assigned_branch_id
    user.approval_status = "APPROVED"
    user.is_active = True
    user.rejection_reason = None
    user.approved_by = current_user.id
    user.approved_at = datetime.utcnow()

    audit = AuditLog(
        action="APPROVE_USER",
        module="USERS",
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        branch_id=assigned_branch_id,
        details={
            "target_user_id": user.id,
            "email": user.email,
            "employee_id": user.employee_id,
            "assigned_role": payload.role.value,
            "assigned_branch_id": assigned_branch_id,
        },
    )
    db.add(audit)
    db.commit()
    db.refresh(user)

    return {"message": f"{user.name} approved successfully.", "user": serialize_user(user)}


@usersRouter.post("/{user_id}/reject")
def reject_user(
    user_id: int,
    payload: RejectUserPayload,
    current_user: User = Depends(require_ho_admin),
    db: Session = Depends(get_db),
):
    reason = (payload.rejection_reason or "").strip()
    if not reason:
        raise HTTPException(status_code=400, detail="Rejection reason is mandatory.")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    user.approval_status = "REJECTED"
    user.is_active = False
    user.rejection_reason = reason
    user.approved_by = current_user.id
    user.approved_at = datetime.utcnow()

    audit = AuditLog(
        action="REJECT_USER",
        module="USERS",
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        details={
            "target_user_id": user.id,
            "email": user.email,
            "reason": reason,
        },
    )
    db.add(audit)
    db.commit()
    db.refresh(user)

    return {"message": f"{user.name} registration rejected.", "user": serialize_user(user)}


@usersRouter.patch("/{user_id}")
def update_user(
    user_id: int,
    payload: UpdateUserPayload,
    current_user: User = Depends(require_ho_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    if user.id == current_user.id and payload.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own HO Admin account.")

    if payload.name is not None and payload.name.strip():
        user.name = payload.name.strip()
    if payload.phone is not None:
        user.phone = payload.phone.strip() or None
    if payload.designation is not None:
        user.designation = payload.designation.strip() or None
    if payload.is_active is not None:
        user.is_active = payload.is_active

    if payload.role is not None:
        if payload.role == UserRole.BRANCH_MANAGER:
            target_branch_id = payload.branch_id if payload.branch_id is not None else user.branch_id
            if not target_branch_id:
                raise HTTPException(status_code=400, detail="Branch ID is mandatory for Branch Manager role.")
            branch = db.query(Branch).filter(Branch.id == target_branch_id, Branch.is_active == True).first()
            if not branch:
                raise HTTPException(status_code=400, detail="Selected branch does not exist or is inactive.")
            user.role = UserRole.BRANCH_MANAGER
            user.branch_id = branch.id
        else:
            user.role = payload.role
            user.branch_id = None
    elif payload.branch_id is not None and user.role == UserRole.BRANCH_MANAGER:
        branch = db.query(Branch).filter(Branch.id == payload.branch_id, Branch.is_active == True).first()
        if not branch:
            raise HTTPException(status_code=400, detail="Selected branch does not exist or is inactive.")
        user.branch_id = branch.id

    audit = AuditLog(
        action="UPDATE_USER",
        module="USERS",
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        branch_id=user.branch_id,
        details={
            "target_user_id": user.id,
            "role": user.role.value,
            "branch_id": user.branch_id,
            "is_active": user.is_active,
        },
    )
    db.add(audit)
    db.commit()
    db.refresh(user)

    return {"message": "User updated successfully.", "user": serialize_user(user)}


@usersRouter.post("/{user_id}/admin-reset-password")
def admin_reset_password(
    user_id: int,
    payload: Optional[AdminResetPasswordPayload] = None,
    current_user: User = Depends(require_ho_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    custom_pwd = (payload.new_password or "").strip() if payload else ""
    if custom_pwd:
        if len(custom_pwd) < 6:
            raise HTTPException(status_code=400, detail="Temporary password must be at least 6 characters.")
        temp_password = custom_pwd
    else:
        temp_password = f"Balaji@{random.randint(1000, 9999)}"

    user.password_hash = get_password_hash(temp_password)
    user.must_change_password = True

    # Mark any pending password reset requests for this user as COMPLETED
    pending_reqs = (
        db.query(PasswordResetRequest)
        .filter(PasswordResetRequest.user_id == user.id, PasswordResetRequest.status == "PENDING")
        .all()
    )
    now = datetime.utcnow()
    for req in pending_reqs:
        req.status = "COMPLETED"
        req.resolved_by = current_user.id
        req.resolved_at = now

    audit = AuditLog(
        action="ADMIN_RESET_PASSWORD",
        module="USERS",
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        branch_id=user.branch_id,
        details={"target_user_id": user.id, "email": user.email, "employee_id": user.employee_id},
    )
    db.add(audit)
    db.commit()

    return {
        "message": f"Password reset successfully for {user.name}. User must change password on next login.",
        "temp_password": temp_password,
        "user_id": user.id,
        "name": user.name,
        "phone": user.phone,
        "email": user.email,
        "employee_id": user.employee_id,
    }
