import re
from datetime import timedelta, datetime
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func, or_

from database.models import User, UserRole, Branch, PasswordResetRequest, AuditLog
from utils.jwt_helper import (
    verify_password,
    get_password_hash,
    create_access_token,
    ACCESS_TOKEN_EXPIRE_MINUTES,
)


def serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "user_id": user.id,
        "email": user.email,
        "name": user.name,
        "full_name": user.name,
        "employee_id": user.employee_id,
        "phone": user.phone,
        "designation": user.designation,
        "role": user.role,
        "branch_id": user.branch_id,
        "branch_name": user.branch.name if user.branch else None,
        "requested_branch_id": user.requested_branch_id,
        "requested_branch_name": user.requested_branch.name if user.requested_branch else None,
        "approval_status": user.approval_status or "APPROVED",
        "rejection_reason": user.rejection_reason,
        "must_change_password": bool(user.must_change_password),
        "is_active": bool(user.is_active),
        "created_at": user.created_at,
    }


def authenticate_user(identifier: str, password: str, db: Session) -> dict:
    ident_clean = (identifier or "").strip().lower()
    if not ident_clean:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Email / Employee ID or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = (
        db.query(User)
        .filter(
            or_(
                func.lower(User.email) == ident_clean,
                func.lower(User.employee_id) == ident_clean,
            )
        )
        .first()
    )

    if not user or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Email / Employee ID or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    approval = (user.approval_status or "APPROVED").upper()
    if approval == "PENDING":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is pending Head Office approval. Please contact HO Admin.",
        )
    if approval == "REJECTED":
        reason = user.rejection_reason or "Not specified"
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Your registration was rejected. Reason: {reason}",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated by Head Office.",
        )

    branch_name = user.branch.name if user.branch else None
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    token_payload = {
        "sub": str(user.id),
        "user_id": user.id,
        "email": user.email,
        "name": user.name,
        "full_name": user.name,
        "employee_id": user.employee_id,
        "role": user.role.value,
        "branch_id": user.branch_id,
        "branch_name": branch_name,
        "must_change_password": bool(user.must_change_password),
    }
    access_token = create_access_token(token_payload, expires_delta=access_token_expires)

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": serialize_user(user),
    }


def register_new_user(payload, db: Session) -> dict:
    email_clean = payload.email.strip().lower()
    emp_clean = payload.employee_id.strip()
    full_name_clean = payload.full_name.strip()
    phone_digits = re.sub(r"\D", "", payload.phone or "")

    if not full_name_clean:
        raise HTTPException(status_code=400, detail="Full name is required.")
    if not emp_clean:
        raise HTTPException(status_code=400, detail="Employee ID is required.")
    if len(phone_digits) != 10:
        raise HTTPException(status_code=400, detail="Please enter a valid 10-digit mobile number.")
    if len(payload.password or "") < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters long.")
    if payload.password != payload.confirm_password:
        raise HTTPException(status_code=400, detail="Password and Confirm Password do not match.")

    existing_email = db.query(User).filter(func.lower(User.email) == email_clean).first()
    if existing_email:
        raise HTTPException(status_code=400, detail="An account with this email already exists.")

    existing_emp = db.query(User).filter(func.lower(User.employee_id) == emp_clean.lower()).first()
    if existing_emp:
        raise HTTPException(status_code=400, detail="An account with this Employee ID already exists.")

    if payload.requested_branch_id:
        branch = db.query(Branch).filter(Branch.id == payload.requested_branch_id, Branch.is_active == True).first()
        if not branch:
            raise HTTPException(status_code=400, detail="Selected branch does not exist or is inactive.")

    new_user = User(
        name=full_name_clean,
        employee_id=emp_clean,
        email=email_clean,
        phone=phone_digits,
        designation=(payload.designation or "").strip() or None,
        password_hash=get_password_hash(payload.password),
        role=UserRole.BRANCH_MANAGER,  # Provisional until HO Admin approves
        branch_id=None,  # Confirmed by HO Admin upon approval
        requested_branch_id=payload.requested_branch_id,
        approval_status="PENDING",
        is_active=False,
        must_change_password=False,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    return {
        "message": "Registration submitted! Please wait for Head Office Admin approval.",
        "user_id": new_user.id,
        "approval_status": new_user.approval_status,
    }


def submit_forgot_password(email_or_emp_id: str, phone: str, db: Session) -> dict:
    ident_clean = (email_or_emp_id or "").strip().lower()
    phone_digits = re.sub(r"\D", "", phone or "")[-10:]

    if not ident_clean or len(phone_digits) != 10:
        raise HTTPException(
            status_code=400,
            detail="Please provide both Email/Employee ID and your registered 10-digit contact number.",
        )

    user = (
        db.query(User)
        .filter(
            or_(
                func.lower(User.email) == ident_clean,
                func.lower(User.employee_id) == ident_clean,
            )
        )
        .first()
    )

    if not user or (user.approval_status or "APPROVED").upper() != "APPROVED":
        raise HTTPException(
            status_code=404,
            detail="No matching approved user found with that Email / Employee ID and Contact Number.",
        )

    user_phone_digits = re.sub(r"\D", "", user.phone or "")[-10:]
    if not user_phone_digits or user_phone_digits != phone_digits:
        raise HTTPException(
            status_code=400,
            detail="Registered contact number does not match our records.",
        )

    existing_pending = (
        db.query(PasswordResetRequest)
        .filter(PasswordResetRequest.user_id == user.id, PasswordResetRequest.status == "PENDING")
        .first()
    )
    if not existing_pending:
        req = PasswordResetRequest(
            user_id=user.id,
            status="PENDING",
            requested_at=datetime.utcnow(),
        )
        db.add(req)
        db.commit()

    return {
        "message": "Password reset request submitted! Head Office Admin has been notified to reset your password."
    }


def change_user_password(current_user: User, current_password: str, new_password: str, confirm_password: str, db: Session) -> dict:
    if not verify_password(current_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    if len(new_password or "") < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")
    if new_password != confirm_password:
        raise HTTPException(status_code=400, detail="New password and confirm password do not match.")

    current_user.password_hash = get_password_hash(new_password)
    current_user.must_change_password = False

    audit = AuditLog(
        action="CHANGE_PASSWORD",
        module="AUTH",
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        branch_id=current_user.branch_id,
        details={"email": current_user.email, "employee_id": current_user.employee_id},
    )
    db.add(audit)
    db.commit()

    return {"message": "Password changed successfully."}
