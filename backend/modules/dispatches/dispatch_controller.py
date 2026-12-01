from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session

from database.database import get_db
from database.models import (
    Dispatch,
    DispatchItem,
    MasterInventory,
    BranchInventory,
    Branch,
    User,
    UserRole,
    DispatchStatus,
    Notification,
    resolve_item_price,
)
from schemas import (
    DispatchCreate,
    DispatchMarkDispatched,
    DispatchEdit,
    DispatchCancel,
    DispatchReceiveRequest,
    DispatchResponse,
)
from utils.jwt_helper import (
    get_current_user,
    require_ho_admin,
    require_branch_manager_or_ho,
    verify_branch_access,
)
from utils.audit_helper import record_audit

dispatchRouter = APIRouter(prefix="/api/dispatches", tags=["Dispatch Management"])


def generate_challan_no(db: Session) -> str:
    current_year = datetime.utcnow().strftime("%Y")
    prefix = f"CH-{current_year}-"
    last_dispatch = (
        db.query(Dispatch)
        .filter(Dispatch.challan_no.like(f"{prefix}%"))
        .order_by(Dispatch.id.desc())
        .first()
    )
    if last_dispatch and last_dispatch.challan_no:
        try:
            last_num = int(last_dispatch.challan_no.split("-")[-1])
            new_num = last_num + 1
        except ValueError:
            new_num = 1
    else:
        new_num = 1
    return f"{prefix}{new_num:04d}"


@dispatchRouter.post("/", response_model=DispatchResponse, status_code=status.HTTP_201_CREATED)
def create_dispatch(
    payload: DispatchCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """
    HO_ADMIN only: Create dispatch to a branch.
    Atomically checks master inventory stock, deducts dispatched qty,
    calculates total value with DECIMAL(10,2), and creates Dispatch + DispatchItems.
    """
    branch = db.query(Branch).filter(Branch.id == payload.branch_id).first()
    if not branch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target branch not found.")

    if not payload.items:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Dispatch must contain at least one item.")

    try:
        challan_no = generate_challan_no(db)
        total_value = Decimal("0.00")
        line_items_to_create = []

        for item_in in payload.items:
            if item_in.qty_sent <= 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Quantity sent must be greater than zero."
                )

            master_item = (
                db.query(MasterInventory)
                .filter(MasterInventory.id == item_in.master_item_id)
                .with_for_update()
                .first()
            )
            if not master_item:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Master item ID {item_in.master_item_id} not found."
                )

            if master_item.quantity_available < item_in.qty_sent:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Insufficient stock for '{master_item.item_name} ({master_item.size})'. "
                        f"Available: {master_item.quantity_available}, Requested: {item_in.qty_sent}"
                    )
                )

            # Resolve dynamic item price based on branch / state / master rate, with optional override
            if item_in.unit_price is not None and item_in.unit_price > 0:
                unit_price_to_use = Decimal(str(item_in.unit_price))
            else:
                unit_price_to_use, _ = resolve_item_price(db, master_item, branch)

            # Atomically deduct stock from HO master inventory
            master_item.quantity_available -= item_in.qty_sent
            item_cost = unit_price_to_use * Decimal(str(item_in.qty_sent))
            total_value += item_cost

            line_items_to_create.append({
                "master_item_id": master_item.id,
                "qty_sent": item_in.qty_sent,
                "qty_received": 0,
                "unit_price": unit_price_to_use,
            })

        docket_val = None
        if payload.docket_no and payload.docket_no.strip():
            docket_val = payload.docket_no.strip()
        elif payload.courier_tracking_no and payload.courier_tracking_no.strip():
            docket_val = payload.courier_tracking_no.strip()

        new_dispatch = Dispatch(
            challan_no=challan_no,
            branch_id=branch.id,
            total_value=total_value,
            status=DispatchStatus.READY_TO_DISPATCH,
            courier_name=payload.courier_name.strip() if payload.courier_name and payload.courier_name.strip() else None,
            courier_tracking_no=docket_val,
            docket_no=docket_val,
            dispatch_date=payload.dispatch_date,
            dispatched_at=datetime.utcnow(),
            dispatched_by=current_user.id,
        )
        db.add(new_dispatch)
        db.flush()

        for line_item in line_items_to_create:
            dispatch_item = DispatchItem(
                dispatch_id=new_dispatch.id,
                master_item_id=line_item["master_item_id"],
                qty_sent=line_item["qty_sent"],
                qty_received=0,
                unit_price=line_item["unit_price"],
            )
            db.add(dispatch_item)

        record_audit(
            db,
            action="CREATE_DISPATCH",
            module="DISPATCH",
            actor=current_user,
            branch_id=branch.id,
            details={
                "dispatch_id": new_dispatch.id,
                "challan_no": challan_no,
                "total_value": str(total_value),
                "items_count": len(line_items_to_create),
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(new_dispatch)
    return new_dispatch


@dispatchRouter.get("/", response_model=List[DispatchResponse])
def list_dispatches(
    branch_id: Optional[int] = None,
    status_filter: Optional[DispatchStatus] = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    List dispatches. Branch managers see only their branch.
    HO_ADMIN and ACCOUNTS can filter by any branch.
    Supports optional status query filter (?status=CANCELLED, etc.).
    """
    query = db.query(Dispatch)

    if current_user.role == UserRole.BRANCH_MANAGER:
        query = query.filter(Dispatch.branch_id == current_user.branch_id)
    elif branch_id:
        query = query.filter(Dispatch.branch_id == branch_id)

    if status_filter:
        query = query.filter(Dispatch.status == status_filter)

    return query.order_by(Dispatch.id.desc()).all()


@dispatchRouter.put("/{dispatch_id}", response_model=DispatchResponse)
def edit_dispatch(
    dispatch_id: int,
    payload: DispatchEdit,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """
    HO_ADMIN only: Edit an active dispatch challan (READY_TO_DISPATCH or IN_TRANSIT).
    Performs atomic HO stock reconciliation inside a single DB transaction:
    1. Restores all previous dispatch_items.qty_sent back to master inventory.
    2. Validates new requested quantities against available master stock.
    3. Atomically deducts new quantities from master inventory.
    4. Updates dispatch items, recalculates total value, and logs audit diff.
    """
    dispatch = db.query(Dispatch).filter(Dispatch.id == dispatch_id).first()
    if not dispatch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dispatch not found.")

    if dispatch.status in (DispatchStatus.RECEIVED, DispatchStatus.DISCREPANCY, DispatchStatus.CANCELLED):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot edit dispatch in '{dispatch.status.value}' status. Only READY_TO_DISPATCH and IN_TRANSIT challans can be edited."
        )

    if not payload.items:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Dispatch must contain at least one item.")

    target_branch = dispatch.branch
    if payload.branch_id and payload.branch_id != dispatch.branch_id:
        target_branch = db.query(Branch).filter(Branch.id == payload.branch_id).first()
        if not target_branch:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target branch not found.")

    try:
        # Capture old state for audit logging diff
        old_items_diff = [
            {
                "master_item_id": it.master_item_id,
                "item_name": it.master_item.item_name if it.master_item else f"Item #{it.master_item_id}",
                "size": it.master_item.size if it.master_item else "-",
                "qty_sent": it.qty_sent,
                "unit_price": str(it.unit_price),
            }
            for it in dispatch.items
        ]
        old_total_value = str(dispatch.total_value)

        # Step 1: Restore all previous dispatch_items.qty_sent back to master_inventory
        for old_item in dispatch.items:
            m_item = (
                db.query(MasterInventory)
                .filter(MasterInventory.id == old_item.master_item_id)
                .with_for_update()
                .first()
            )
            if m_item:
                m_item.quantity_available += old_item.qty_sent

        # Step 2 & 3: Validate new items and deduct atomically
        new_total_value = Decimal("0.00")
        new_line_items = []

        for item_in in payload.items:
            if item_in.qty_sent <= 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Quantity sent must be greater than zero."
                )

            m_item = (
                db.query(MasterInventory)
                .filter(MasterInventory.id == item_in.master_item_id)
                .with_for_update()
                .first()
            )
            if not m_item:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Master item ID {item_in.master_item_id} not found."
                )

            if m_item.quantity_available < item_in.qty_sent:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Insufficient HO stock for '{m_item.item_name} ({m_item.size})'. "
                        f"Available: {m_item.quantity_available}, Requested: {item_in.qty_sent}"
                    )
                )

            # Price calculation
            if item_in.unit_price is not None and item_in.unit_price > 0:
                unit_price_to_use = Decimal(str(item_in.unit_price))
            else:
                unit_price_to_use, _ = resolve_item_price(db, m_item, target_branch)

            m_item.quantity_available -= item_in.qty_sent
            item_cost = unit_price_to_use * Decimal(str(item_in.qty_sent))
            new_total_value += item_cost

            new_line_items.append({
                "master_item_id": m_item.id,
                "qty_sent": item_in.qty_sent,
                "qty_received": 0,
                "unit_price": unit_price_to_use,
                "item_name": m_item.item_name,
                "size": m_item.size,
            })

        # Step 4: Replace line items and update dispatch record
        for old_item in list(dispatch.items):
            db.delete(old_item)
        db.flush()

        for n_item in new_line_items:
            dispatch_item = DispatchItem(
                dispatch_id=dispatch.id,
                master_item_id=n_item["master_item_id"],
                qty_sent=n_item["qty_sent"],
                qty_received=0,
                unit_price=n_item["unit_price"],
            )
            db.add(dispatch_item)

        if payload.branch_id:
            dispatch.branch_id = payload.branch_id
        if payload.courier_name is not None:
            dispatch.courier_name = payload.courier_name.strip() or None
        if payload.docket_no is not None:
            d_val = payload.docket_no.strip() or None
            dispatch.docket_no = d_val
            dispatch.courier_tracking_no = d_val
        if payload.dispatch_date is not None:
            dispatch.dispatch_date = payload.dispatch_date
        if payload.edit_remarks is not None:
            dispatch.edit_remarks = payload.edit_remarks.strip() or None

        dispatch.total_value = new_total_value
        dispatch.updated_at = datetime.utcnow()

        # Step 5: Audit Log with diff
        record_audit(
            db,
            action="EDIT_DISPATCH",
            module="DISPATCH",
            actor=current_user,
            branch_id=dispatch.branch_id,
            details={
                "dispatch_id": dispatch.id,
                "challan_no": dispatch.challan_no,
                "old_total_value": old_total_value,
                "new_total_value": str(new_total_value),
                "old_items": old_items_diff,
                "new_items": [
                    {
                        "master_item_id": it["master_item_id"],
                        "item_name": it["item_name"],
                        "size": it["size"],
                        "qty_sent": it["qty_sent"],
                        "unit_price": str(it["unit_price"]),
                    }
                    for it in new_line_items
                ],
                "edit_remarks": dispatch.edit_remarks,
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(dispatch)
    return dispatch


@dispatchRouter.post("/{dispatch_id}/cancel", response_model=DispatchResponse)
def cancel_dispatch(
    dispatch_id: int,
    payload: DispatchCancel,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """
    HO_ADMIN only: Cancel an active dispatch challan (READY_TO_DISPATCH or IN_TRANSIT).
    Requires mandatory cancel_reason (trimmed length >= 5).
    Atomically restores all dispatched items back into HO master inventory.
    Marks linked unread notifications as read and logs audit action.
    """
    dispatch = db.query(Dispatch).filter(Dispatch.id == dispatch_id).first()
    if not dispatch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dispatch not found.")

    if dispatch.status in (DispatchStatus.RECEIVED, DispatchStatus.DISCREPANCY, DispatchStatus.CANCELLED):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel dispatch in '{dispatch.status.value}' status."
        )

    reason = payload.cancel_reason.strip() if payload.cancel_reason else ""
    if len(reason) < 5:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Cancellation reason is mandatory and must be at least 5 characters."
        )

    try:
        restored_items_summary = []
        # Atomic stock reversal: restore items to HO master inventory
        for item in dispatch.items:
            m_item = (
                db.query(MasterInventory)
                .filter(MasterInventory.id == item.master_item_id)
                .with_for_update()
                .first()
            )
            if m_item:
                m_item.quantity_available += item.qty_sent
                restored_items_summary.append({
                    "master_item_id": m_item.id,
                    "item_name": m_item.item_name,
                    "size": m_item.size,
                    "qty_restored": item.qty_sent,
                })

        now = datetime.utcnow()
        dispatch.status = DispatchStatus.CANCELLED
        dispatch.cancel_reason = reason
        dispatch.cancelled_at = now
        dispatch.cancelled_by = current_user.id
        dispatch.updated_at = now

        # Mark any linked unread notifications as read so they disappear from overdue alerts
        db.query(Notification).filter(
            Notification.dispatch_id == dispatch.id,
            Notification.is_read == False
        ).update({"is_read": True})

        # Record Audit Log
        record_audit(
            db,
            action="CANCEL_DISPATCH",
            module="DISPATCH",
            actor=current_user,
            branch_id=dispatch.branch_id,
            details={
                "dispatch_id": dispatch.id,
                "challan_no": dispatch.challan_no,
                "cancel_reason": reason,
                "cancelled_at": now.isoformat(),
                "cancelled_by": current_user.name,
                "restored_items": restored_items_summary,
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(dispatch)
    return dispatch


@dispatchRouter.get("/{dispatch_id}", response_model=DispatchResponse)
def get_dispatch_detail(
    dispatch_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get single dispatch with all line items (used for printable challan view)."""
    dispatch = db.query(Dispatch).filter(Dispatch.id == dispatch_id).first()
    if not dispatch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dispatch not found.")

    verify_branch_access(current_user, dispatch.branch_id)
    return dispatch


@dispatchRouter.patch("/{dispatch_id}/mark-dispatched", response_model=DispatchResponse)
def mark_dispatch_dispatched(
    dispatch_id: int,
    payload: DispatchMarkDispatched,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """
    HO_ADMIN only (Step 2 of Dispatch Workflow):
    Update Courier/Transport details, set actual handover dispatch_date,
    and transition status to IN_TRANSIT.
    Allows editing courier/docket if status is READY_TO_DISPATCH or IN_TRANSIT.
    """
    dispatch = db.query(Dispatch).filter(Dispatch.id == dispatch_id).first()
    if not dispatch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dispatch not found.")

    if dispatch.status not in (DispatchStatus.READY_TO_DISPATCH, DispatchStatus.IN_TRANSIT):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot update dispatch details for shipment in status '{dispatch.status.value}'."
        )

    c_name = payload.courier_name.strip() if payload.courier_name else ""
    if not c_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Courier or Transport name is required.")

    d_no = payload.docket_no.strip() if payload.docket_no else ""
    # Allow docket_no to be optional if sent 'By Hand', but required for couriers
    if c_name.lower() != "by hand" and not d_no:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Docket / LR / Tracking No. is required when dispatching via courier or transport."
        )

    handover_date = payload.dispatch_date or datetime.utcnow()

    dispatch.courier_name = c_name
    dispatch.docket_no = d_no if d_no else None
    dispatch.courier_tracking_no = d_no if d_no else None
    dispatch.dispatch_date = handover_date
    dispatch.status = DispatchStatus.IN_TRANSIT

    record_audit(
        db,
        action="MARK_DISPATCHED",
        module="DISPATCH",
        actor=current_user,
        branch_id=dispatch.branch_id,
        details={
            "dispatch_id": dispatch.id,
            "challan_no": dispatch.challan_no,
            "courier_name": c_name,
            "docket_no": d_no,
            "dispatch_date": handover_date.isoformat(),
            "status": DispatchStatus.IN_TRANSIT.value,
        }
    )
    db.commit()
    db.refresh(dispatch)
    return dispatch


@dispatchRouter.post("/{dispatch_id}/receive", response_model=DispatchResponse)
def receive_dispatch(
    dispatch_id: int,
    payload: DispatchReceiveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho),
):
    """
    Branch Receiving Guard:
    Only allow BRANCH_MANAGER to receive dispatches whose status is IN_TRANSIT.
    Branch Manager confirms received quantities.
    If any qty_received < qty_sent, mandatory discrepancy_note is enforced.
    Atomically increments branch_inventory.quantity_available and updates status.
    """
    dispatch = db.query(Dispatch).filter(Dispatch.id == dispatch_id).first()
    if not dispatch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dispatch not found.")

    verify_branch_access(current_user, dispatch.branch_id)

    if dispatch.status != DispatchStatus.IN_TRANSIT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only IN_TRANSIT dispatches can be received by branch. Current status is '{dispatch.status.value}' (Packing at HO)."
        )

    try:
        has_discrepancy = False
        items_map = {item.master_item_id: item for item in dispatch.items}

        for rec_item in payload.items:
            if rec_item.master_item_id not in items_map:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Item ID {rec_item.master_item_id} does not belong to this dispatch."
                )

            d_item = items_map[rec_item.master_item_id]
            if rec_item.qty_received < 0:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Received quantity cannot be negative.")

            if rec_item.qty_received < d_item.qty_sent:
                has_discrepancy = True

            d_item.qty_received = rec_item.qty_received

            # Atomically increment branch stock
            branch_stock = (
                db.query(BranchInventory)
                .filter(
                    BranchInventory.branch_id == dispatch.branch_id,
                    BranchInventory.master_item_id == rec_item.master_item_id
                )
                .with_for_update()
                .first()
            )

            if not branch_stock:
                branch_stock = BranchInventory(
                    branch_id=dispatch.branch_id,
                    master_item_id=rec_item.master_item_id,
                    quantity_available=rec_item.qty_received,
                    returned_used_quantity=0,
                )
                db.add(branch_stock)
            else:
                branch_stock.quantity_available += rec_item.qty_received

        if has_discrepancy:
            if not payload.discrepancy_note or not payload.discrepancy_note.strip():
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Discrepancy detected (qty received < qty sent). A mandatory discrepancy note is required."
                )
            dispatch.status = DispatchStatus.DISCREPANCY
            dispatch.discrepancy_note = payload.discrepancy_note.strip()
        else:
            dispatch.status = DispatchStatus.RECEIVED
            if payload.discrepancy_note:
                dispatch.discrepancy_note = payload.discrepancy_note.strip()

        dispatch.received_at = datetime.utcnow()
        dispatch.received_by = current_user.id

        record_audit(
            db,
            action="RECEIVE_DISPATCH",
            module="DISPATCH",
            actor=current_user,
            branch_id=dispatch.branch_id,
            details={
                "dispatch_id": dispatch.id,
                "challan_no": dispatch.challan_no,
                "status": dispatch.status.value,
                "discrepancy_note": dispatch.discrepancy_note,
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(dispatch)
    return dispatch


# Backward-compatibility alias
router = dispatchRouter
