import json
from sqlalchemy.orm import Session
from database.models import AuditLog


def record_audit(
    db: Session,
    user_id: int,
    action: str,
    target_type: str,
    target_id: int,
    details: dict = None
):
    """Utility function to log all mutation events into audit_logs table."""
    audit_entry = AuditLog(
        user_id=user_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        details=json.dumps(details) if details else None
    )
    db.add(audit_entry)
    db.commit()
