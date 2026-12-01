from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import or_
from sqlalchemy.orm import Session

from database.database import get_db
from database.models import User, Branch
from utils.jwt_helper import get_current_user
from modules.auth.auth_DTO import (
    Token,
    LoginRequest,
    RegisterRequest,
    ForgotPasswordRequest,
    ChangePasswordRequest,
    UserResponse,
)
from modules.auth.auth_service import (
    authenticate_user,
    register_new_user,
    submit_forgot_password,
    change_user_password,
    serialize_user,
)

authRouter = APIRouter(prefix="/api/auth", tags=["Authentication"])


@authRouter.get("/public-branches")
def get_public_branches(db: Session = Depends(get_db)):
    """Public endpoint returning active branches sorted alphabetically for the registration dropdown."""
    branches = (
        db.query(Branch)
        .filter(or_(Branch.is_active == True, Branch.is_active.is_(None)))
        .order_by(Branch.state.asc(), Branch.name.asc())
        .all()
    )
    return [
        {
            "id": b.id,
            "branch_code": b.code,
            "branch_name": b.name,
            "city": b.city,
            "state": b.state,
        }
        for b in branches
    ]


@authRouter.post("/register")
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    return register_new_user(payload, db)


@authRouter.post("/login", response_model=Token)
def login_json(payload: LoginRequest, db: Session = Depends(get_db)):
    identifier = payload.email_or_emp_id or payload.email
    if not identifier:
        raise HTTPException(status_code=400, detail="Email or Employee ID is required.")
    return authenticate_user(identifier, payload.password, db)


@authRouter.post("/token", response_model=Token)
def login_for_access_token(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    return authenticate_user(form_data.username, form_data.password, db)


@authRouter.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    return submit_forgot_password(payload.email_or_emp_id, payload.phone, db)


@authRouter.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return change_user_password(
        current_user=current_user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        confirm_password=payload.confirm_password,
        db=db,
    )


@authRouter.get("/me", response_model=UserResponse)
def get_authenticated_user_profile(current_user: User = Depends(get_current_user)):
    return serialize_user(current_user)
