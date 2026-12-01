from datetime import datetime, timedelta
import urllib.parse
from typing import List
from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from database.database import SessionLocal, get_db
from database.models import Dispatch, Notification, Branch, User, UserRole, DispatchStatus
from utils.jwt_helper import require_ho_admin

scheduler = BackgroundScheduler(daemon=True)
notification_router = APIRouter(prefix="/api/notifications", tags=["Notifications & Overdue Alerts"])


def check_overdue_dispatches():
    """
    Automated background job running every 1 hour:
    Finds IN_TRANSIT dispatches pending for >= 24 hours.
    Creates HO_ADMIN notification alert, increments overdue_reminder_count,
    and updates last_reminder_sent_at.
    """
    db = SessionLocal()
    try:
        now = datetime.utcnow()
        twenty_four_hours_ago = now - timedelta(hours=24)

        in_transit_dispatches = (
            db.query(Dispatch)
            .filter(Dispatch.status == DispatchStatus.IN_TRANSIT)
            .all()
        )

        for d in in_transit_dispatches:
            effective_dispatch_time = d.dispatch_date or d.dispatched_at
            if effective_dispatch_time > twenty_four_hours_ago:
                continue

            if d.last_reminder_sent_at and (now - d.last_reminder_sent_at < timedelta(hours=24)):
                continue

            hours_elapsed = int((now - effective_dispatch_time).total_seconds() // 3600)
            d.overdue_reminder_count += 1
            d.last_reminder_sent_at = now

            branch_name = d.branch.name if d.branch else f"Branch #{d.branch_id}"
            alert_message = (
                f"🚨 Overdue Receiving Alert: Challan {d.challan_no} sent to '{branch_name}' "
                f"is still IN_TRANSIT after {hours_elapsed} hours. Please follow up with branch manager."
            )

            notif = Notification(
                dispatch_id=d.id,
                branch_id=d.branch_id,
                target_role="HO_ADMIN",
                message=alert_message,
                is_read=False,
                created_at=now
            )
            db.add(notif)
            db.commit()
    except Exception as e:
        db.rollback()
        print(f"[Scheduler Error] Overdue dispatch check failed: {e}")
    finally:
        db.close()


def start_scheduler():
    """Initialize and start background jobs safely."""
    if not scheduler.running:
        scheduler.add_job(
            check_overdue_dispatches,
            "interval",
            hours=1,
            id="overdue_dispatch_check",
            replace_existing=True,
            next_run_time=datetime.now() + timedelta(seconds=15)
        )
        scheduler.start()
        print("[Scheduler] Background scheduler initialized and active (Overdue checks running).")


@notification_router.get("/", response_model=List[dict])
def get_unread_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin)
):
    """Retrieve all unread HO admin overdue notifications with precomputed WhatsApp action link."""
    notifications = (
        db.query(Notification)
        .filter(Notification.is_read == False)
        .order_by(Notification.created_at.desc())
        .all()
    )

    results = []
    for n in notifications:
        phone = ""
        mgr_name = "Manager"
        branch_name = f"Branch #{n.branch_id}"
        if n.branch:
            branch_name = n.branch.name
            phone = n.branch.phone or ""
            mgr_name = n.branch.manager_name or "Manager"

        clean_phone = "".join(filter(str.isdigit, phone))
        if len(clean_phone) == 10:
            clean_phone = "91" + clean_phone

        challan_no = n.dispatch.challan_no if n.dispatch else "your pending challan"
        wa_text = (
            f"Hello {mgr_name},\n"
            f"Challan *{challan_no}* sent to {branch_name} is overdue for receiving confirmation. "
            f"Please verify stock arrival in your Uniform ERP dashboard immediately."
        )
        encoded_wa = urllib.parse.quote(wa_text)
        whatsapp_link = f"https://wa.me/{clean_phone}?text={encoded_wa}" if clean_phone else None

        results.append({
            "id": n.id,
            "dispatch_id": n.dispatch_id,
            "branch_id": n.branch_id,
            "branch_name": branch_name,
            "manager_phone": phone,
            "target_role": n.target_role,
            "message": n.message,
            "is_read": n.is_read,
            "created_at": n.created_at.isoformat(),
            "whatsapp_link": whatsapp_link
        })

    return results


@notification_router.put("/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin)
):
    notif = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    return {"message": "Notification marked as read."}
