from typing import List, Optional
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from database.database import get_db
from database.models import MasterInventory, BranchInventory, Branch, User, UserRole
from schemas import (
    MasterInventoryCreate,
    MasterInventoryUpdate,
    MasterInventoryResponse,
    BranchInventoryResponse,
    BranchReturnCreate,
    SplitSizeRequest,
)
from utils.jwt_helper import (
    get_current_user,
    require_ho_admin,
    require_branch_manager_or_ho,
    verify_branch_access,
)
from utils.audit_helper import record_audit

inventoryRouter = APIRouter(prefix="/api/inventory", tags=["Inventory Management"])


# --- Master Inventory (HO Stock) ---

@inventoryRouter.get("/master", response_model=List[MasterInventoryResponse])
def get_master_inventory(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retrieve all items in Head Office master inventory."""
    items = db.query(MasterInventory).order_by(MasterInventory.item_name, MasterInventory.size).all()
    return items


@inventoryRouter.post("/master", response_model=MasterInventoryResponse, status_code=status.HTTP_201_CREATED)
def add_master_inventory_item(
    payload: MasterInventoryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin)
):
    """Add a new uniform item and size to HO Master Inventory (HO_ADMIN only)."""
    existing = db.query(MasterInventory).filter(
        MasterInventory.item_name == payload.item_name,
        MasterInventory.size == payload.size
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Item '{payload.item_name}' size '{payload.size}' already exists in master inventory."
        )

    try:
        new_item = MasterInventory(
            item_name=payload.item_name,
            size=payload.size,
            unit_price=Decimal(str(payload.unit_price)),
            quantity_available=payload.quantity_available,
            min_stock_threshold=payload.min_stock_threshold,
        )
        db.add(new_item)
        db.flush()

        record_audit(
            db,
            user_id=current_user.id,
            action="CREATE_MASTER_ITEM",
            target_type="INVENTORY",
            target_id=new_item.id,
            details={
                "item_name": new_item.item_name,
                "size": new_item.size,
                "quantity": new_item.quantity_available,
                "unit_price": str(new_item.unit_price),
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(new_item)
    return new_item


@inventoryRouter.put("/master/{item_id}", response_model=MasterInventoryResponse)
def update_master_inventory_item(
    item_id: int,
    payload: MasterInventoryUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin)
):
    """Restock or adjust price/threshold in Master Inventory (HO_ADMIN only)."""
    item = db.query(MasterInventory).filter(MasterInventory.id == item_id).first()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Master inventory item not found.")

    try:
        old_qty = item.quantity_available
        old_price = item.unit_price

        if payload.quantity_available is not None:
            item.quantity_available = payload.quantity_available
        if payload.unit_price is not None:
            item.unit_price = Decimal(str(payload.unit_price))
        if payload.min_stock_threshold is not None:
            item.min_stock_threshold = payload.min_stock_threshold

        record_audit(
            db,
            user_id=current_user.id,
            action="UPDATE_MASTER_ITEM",
            target_type="INVENTORY",
            target_id=item.id,
            details={
                "item_name": item.item_name,
                "size": item.size,
                "old_quantity": old_qty,
                "new_quantity": item.quantity_available,
                "old_price": str(old_price),
                "new_price": str(item.unit_price),
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(item)
    return item


# --- Branch Inventory ---

@inventoryRouter.get("/branch/{branch_id}", response_model=List[BranchInventoryResponse])
def get_branch_inventory(
    branch_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho)
):
    """Retrieve stock for a specific branch (Branch Managers can only view their own branch)."""
    verify_branch_access(current_user, branch_id)

    branch = db.query(Branch).filter(Branch.id == branch_id).first()
    if not branch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Branch not found.")

    inventory = (
        db.query(BranchInventory)
        .filter(BranchInventory.branch_id == branch_id)
        .all()
    )
    return inventory


@inventoryRouter.post("/branch/return", status_code=status.HTTP_200_OK)
def record_uniform_return(
    payload: BranchReturnCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho)
):
    """
    Record uniform return from a guard into branch_inventory.returned_used_quantity.
    Kept strictly separate from fresh stock.
    """
    branch_id = current_user.branch_id if current_user.role == UserRole.BRANCH_MANAGER else None
    if not branch_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Branch ID is required to record returns."
        )

    if payload.qty <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Return quantity must be greater than zero."
        )

    try:
        branch_item = db.query(BranchInventory).filter(
            BranchInventory.branch_id == branch_id,
            BranchInventory.master_item_id == payload.master_item_id
        ).with_for_update().first()

        if not branch_item:
            branch_item = BranchInventory(
                branch_id=branch_id,
                master_item_id=payload.master_item_id,
                quantity_available=0,
                returned_used_quantity=0,
            )
            db.add(branch_item)
            db.flush()

        branch_item.returned_used_quantity += payload.qty

        record_audit(
            db,
            user_id=current_user.id,
            action="RECORD_RETURNED_STOCK",
            target_type="INVENTORY",
            target_id=branch_item.id,
            details={
                "master_item_id": payload.master_item_id,
                "returned_qty": payload.qty,
                "guard_ticket_no": payload.guard_ticket_no,
                "notes": payload.notes,
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {"message": "Used uniform return logged successfully", "new_returned_used_qty": branch_item.returned_used_quantity}


@inventoryRouter.post("/branch/split-size", status_code=status.HTTP_200_OK)
def split_unassigned_stock(
    payload: SplitSizeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_branch_manager_or_ho)
):
    """
    Split legacy 'Unassigned' size stock of an item into concrete size variants (e.g. 38, 40, 42).
    """
    branch_id = payload.branch_id
    if current_user.role == UserRole.BRANCH_MANAGER:
        if current_user.branch_id != branch_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You cannot modify another branch's inventory."
            )

    total_allocated = sum(a.quantity for a in payload.allocations if a.quantity > 0)
    if total_allocated <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Total allocated quantity must be greater than zero."
        )

    unassigned_master = db.query(MasterInventory).filter(
        MasterInventory.item_name == payload.item_name,
        MasterInventory.size == "Unassigned"
    ).first()

    if not unassigned_master:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No 'Unassigned' size found for item '{payload.item_name}'."
        )

    unassigned_inv = db.query(BranchInventory).filter(
        BranchInventory.branch_id == branch_id,
        BranchInventory.master_item_id == unassigned_master.id
    ).with_for_update().first()

    if not unassigned_inv or unassigned_inv.quantity_available < total_allocated:
        avail = unassigned_inv.quantity_available if unassigned_inv else 0
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Insufficient unassigned stock ({avail} available, tried to split {total_allocated})."
        )

    try:
        unassigned_inv.quantity_available -= total_allocated

        updated_allocations = []
        for alloc in payload.allocations:
            if alloc.quantity <= 0:
                continue

            target_master = db.query(MasterInventory).filter(
                MasterInventory.item_name == payload.item_name,
                MasterInventory.size == alloc.size
            ).first()

            if not target_master:
                target_master = MasterInventory(
                    item_name=payload.item_name,
                    size=alloc.size,
                    unit_price=unassigned_master.unit_price,
                    quantity_available=0,
                    min_stock_threshold=10
                )
                db.add(target_master)
                db.flush()

            target_inv = db.query(BranchInventory).filter(
                BranchInventory.branch_id == branch_id,
                BranchInventory.master_item_id == target_master.id
            ).with_for_update().first()

            if not target_inv:
                target_inv = BranchInventory(
                    branch_id=branch_id,
                    master_item_id=target_master.id,
                    quantity_available=alloc.quantity,
                    min_stock_threshold=5
                )
                db.add(target_inv)
            else:
                target_inv.quantity_available += alloc.quantity

            updated_allocations.append({
                "size": alloc.size,
                "added_qty": alloc.quantity,
                "new_total": target_inv.quantity_available
            })

        record_audit(
            db,
            user_id=current_user.id,
            action="SPLIT_UNASSIGNED_STOCK",
            target_type="INVENTORY",
            target_id=branch_id,
            details={
                "item_name": payload.item_name,
                "split_total": total_allocated,
                "allocations": [a.dict() for a in payload.allocations],
                "remaining_unassigned": unassigned_inv.quantity_available
            }
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {
        "message": f"Successfully split {total_allocated} units of '{payload.item_name}' into sizes.",
        "remaining_unassigned": unassigned_inv.quantity_available,
        "allocations": updated_allocations
    }
