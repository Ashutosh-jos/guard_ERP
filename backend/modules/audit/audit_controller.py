from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database.database import get_db
from database.models import AuditLog, User
from schemas import AuditLogResponse
from utils.jwt_helper import require_ho_admin

auditRouter = APIRouter(prefix="/api/audit", tags=["Audit Trail"])


@auditRouter.get("/logs", response_model=List[AuditLogResponse])
def get_audit_logs(
    module: Optional[str] = None,
    action: Optional[str] = None,
    branch_id: Optional[int] = None,
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),  # HO_ADMIN only
):
    """
    Searchable global Audit Trail page for HO_ADMIN:
    Tracks dispatches, branch receiving, FOC approvals, and cash settlements.
    """
    query = db.query(AuditLog)

    if module:
        query = query.filter(AuditLog.module == module.upper())

    if action:
        query = query.filter(AuditLog.action == action.upper())

    if branch_id:
        query = query.filter(AuditLog.branch_id == branch_id)

    return query.order_by(AuditLog.id.desc()).limit(limit).all()


# Backward-compatibility alias
router = auditRouter
