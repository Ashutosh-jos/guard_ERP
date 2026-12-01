import os
from datetime import datetime, timedelta
from typing import Optional, List
import bcrypt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from database.database import get_db
from database.models import User, UserRole

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY", "super-secret-uniform-erp-key-2026-secure-jwt")
ALGORITHM = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        pwd_bytes = plain_password.encode("utf-8")[:72]
        hash_bytes = hashed_password.encode("utf-8")
        return bcrypt.checkpw(pwd_bytes, hash_bytes)
    except Exception:
        return False


def get_password_hash(password: str) -> str:
    pwd_bytes = password.encode("utf-8")[:72]
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(pwd_bytes, salt).decode("utf-8")


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id_str: str = payload.get("sub")
        if user_id_str is None:
            raise credentials_exception
        user_id = int(user_id_str)
    except (JWTError, ValueError):
        raise credentials_exception

    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
    if user is None:
        raise credentials_exception
    return user


def require_role(*allowed_roles: UserRole):
    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access forbidden: role '{current_user.role.value}' does not have required permissions."
            )
        return current_user
    return role_checker


# Shortcuts for role enforcement
require_ho_admin = require_role(UserRole.HO_ADMIN)
require_branch_manager = require_role(UserRole.BRANCH_MANAGER)
require_accounts = require_role(UserRole.ACCOUNTS)
require_branch_manager_or_ho = require_role(UserRole.HO_ADMIN, UserRole.BRANCH_MANAGER)
require_accounts_or_ho = require_role(UserRole.HO_ADMIN, UserRole.ACCOUNTS)
require_branch_manager_or_accounts = require_role(UserRole.BRANCH_MANAGER, UserRole.ACCOUNTS)
require_any_authenticated_user = require_role(UserRole.HO_ADMIN, UserRole.BRANCH_MANAGER, UserRole.ACCOUNTS)


def verify_branch_access(current_user: User, branch_id: int):
    """
    Ensure a BRANCH_MANAGER cannot access or modify resources belonging to another branch.
    HO_ADMIN and ACCOUNTS have global read/write access.
    """
    if current_user.role == UserRole.BRANCH_MANAGER:
        if current_user.branch_id is None or current_user.branch_id != branch_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You are not authorized to view or manage another branch's data."
            )
