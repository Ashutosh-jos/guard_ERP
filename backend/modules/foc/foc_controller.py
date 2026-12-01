import os
import uuid
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Form, File, UploadFile
from sqlalchemy.orm import Session

from database.database import get_db
from database.models import (
    FocRequest,
    GuardIssue,
    BranchInventory,
    User,
    UserRole,
    FocStatus,
    GuardIssueStatus,
)
from schemas import FocRequestResponse
from utils.jwt_helper import (
    get_current_user,
    require_ho_admin,
    verify_branch_access,
)
from utils.audit_helper import record_audit

focRouter = APIRouter(prefix="/api/foc", tags=["FOC (Free of Cost) Approvals"])

# Allowed attachment mime types and extensions
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".pdf"}
MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024  # 5MB


def get_upload_dir() -> str:
    base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    upload_dir = os.path.join(base_dir, "uploads", "foc_attachments")
    os.makedirs(upload_dir, exist_ok=True)
    return upload_dir


@focRouter.get("/requests", response_model=List[FocRequestResponse])
def list_foc_requests(
    status_filter: Optional[FocStatus] = None,
    branch_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    List FOC requests.
    Branch Manager can view requests from their own branch.
    HO_ADMIN and ACCOUNTS can view all requests.
    """
    query = db.query(FocRequest)

    if current_user.role == UserRole.BRANCH_MANAGER:
        query = query.filter(FocRequest.branch_id == current_user.branch_id)
    elif branch_id:
        query = query.filter(FocRequest.branch_id == branch_id)

    if status_filter:
        query = query.filter(FocRequest.status == status_filter)

    return query.order_by(FocRequest.id.desc()).all()


@focRouter.post("/{foc_id}/approve", response_model=FocRequestResponse)
async def approve_foc_request(
    foc_id: int,
    review_note: Optional[str] = Form(None),
    attachment: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """
    HO_ADMIN ONLY: Approve FOC Request with optional approval proof attachment.
    - Validates file type (.jpg, .jpeg, .png, .pdf) & size (<= 5MB).
    - Saves attachment with UUID to backend/uploads/foc_attachments/.
    - Atomically verifies and deducts branch inventory.
    - Updates guard_issues.status = COMPLETED and foc_requests.status = APPROVED.
    - Logs audit with attachment metadata.
    """
    foc_req = db.query(FocRequest).filter(FocRequest.id == foc_id).first()
    if not foc_req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="FOC request not found.")

    if foc_req.status != FocStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"FOC request is already {foc_req.status.value}."
        )

    guard_issue = db.query(GuardIssue).filter(GuardIssue.id == foc_req.guard_issue_id).first()
    if not guard_issue:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Associated guard issue record not found.")

    attachment_relative_url = None
    saved_filename = None

    # Handle file upload if provided
    if attachment and attachment.filename:
        file_ext = os.path.splitext(attachment.filename)[1].lower()
        if file_ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid file type '{file_ext}'. Allowed types: {', '.join(ALLOWED_EXTENSIONS)}"
            )

        # Read content and check size
        contents = await attachment.read()
        if len(contents) > MAX_FILE_SIZE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"File exceeds maximum allowed size of 5MB."
            )

        unique_filename = f"foc_approval_{uuid.uuid4().hex}{file_ext}"
        upload_path = os.path.join(get_upload_dir(), unique_filename)

        with open(upload_path, "wb") as f:
            f.write(contents)

        attachment_relative_url = f"/uploads/foc_attachments/{unique_filename}"
        saved_filename = unique_filename

    try:
        # Validate branch inventory availability
        for item in guard_issue.items:
            branch_stock = (
                db.query(BranchInventory)
                .filter(
                    BranchInventory.branch_id == foc_req.branch_id,
                    BranchInventory.master_item_id == item.master_item_id
                )
                .with_for_update()
                .first()
            )

            available = branch_stock.quantity_available if branch_stock else 0
            if available < item.qty:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Cannot approve: Insufficient stock for item ID {item.master_item_id}. "
                        f"Available: {available}, Required: {item.qty}"
                    )
                )

            # Deduct stock on approval
            branch_stock.quantity_available -= item.qty

        foc_req.status = FocStatus.APPROVED
        foc_req.reviewed_by = current_user.id
        foc_req.reviewed_at = datetime.utcnow()
        foc_req.review_note = review_note.strip() if review_note else None
        if attachment_relative_url:
            foc_req.approval_attachment_url = attachment_relative_url

        guard_issue.status = GuardIssueStatus.COMPLETED

        record_audit(
            db,
            action="APPROVE_FOC",
            module="FOC",
            actor=current_user,
            branch_id=foc_req.branch_id,
            details={
                "foc_id": foc_req.id,
                "guard_issue_id": guard_issue.id,
                "guard_ticket_no": guard_issue.guard_ticket_no,
                "review_note": foc_req.review_note,
                "attachment_filename": saved_filename,
                "attachment_url": attachment_relative_url,
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(foc_req)
    return foc_req


@focRouter.post("/{foc_id}/reject", response_model=FocRequestResponse)
def reject_foc_request(
    foc_id: int,
    review_note: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """
    HO_ADMIN ONLY: Reject FOC Request. Stock remains untouched.
    """
    foc_req = db.query(FocRequest).filter(FocRequest.id == foc_id).first()
    if not foc_req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="FOC request not found.")

    if foc_req.status != FocStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"FOC request is already {foc_req.status.value}."
        )

    guard_issue = db.query(GuardIssue).filter(GuardIssue.id == foc_req.guard_issue_id).first()

    try:
        foc_req.status = FocStatus.REJECTED
        foc_req.reviewed_by = current_user.id
        foc_req.reviewed_at = datetime.utcnow()
        foc_req.review_note = review_note.strip() if review_note else None

        if guard_issue:
            guard_issue.status = GuardIssueStatus.REJECTED

        record_audit(
            db,
            action="REJECT_FOC",
            module="FOC",
            actor=current_user,
            branch_id=foc_req.branch_id,
            details={
                "foc_id": foc_req.id,
                "guard_issue_id": guard_issue.id if guard_issue else None,
                "review_note": foc_req.review_note,
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(foc_req)
    return foc_req


# Backward-compatibility alias
router = focRouter
