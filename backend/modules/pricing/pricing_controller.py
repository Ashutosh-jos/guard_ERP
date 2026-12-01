from typing import List, Optional
from decimal import Decimal
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from database.database import get_db
from database.models import (
    Branch,
    MasterInventory,
    ItemPriceRule,
    User,
    resolve_item_price,
)
from schemas import (
    ItemPriceRuleCreate,
    ItemPriceRuleBulkUpsert,
    ItemPriceRuleResponse,
    EffectivePriceItem,
)
from utils.jwt_helper import get_current_user, require_ho_admin, verify_branch_access
from utils.audit_helper import record_audit

pricingRouter = APIRouter(prefix="/api/pricing", tags=["Dynamic Pricing & Rate Cards"])


@pricingRouter.get("/rules", response_model=List[ItemPriceRuleResponse])
def get_pricing_rules(
    state: Optional[str] = Query(None),
    branch_id: Optional[int] = Query(None),
    master_item_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """
    HO_ADMIN only: Query configured custom pricing rules.
    Filterable by state, branch_id, or master_item_id.
    """
    query = db.query(ItemPriceRule)
    if state:
        query = query.filter(ItemPriceRule.state == state)
    if branch_id is not None:
        query = query.filter(ItemPriceRule.branch_id == branch_id)
    if master_item_id is not None:
        query = query.filter(ItemPriceRule.master_item_id == master_item_id)

    return query.order_by(ItemPriceRule.updated_at.desc()).all()


@pricingRouter.post("/rules/upsert", status_code=status.HTTP_200_OK)
def bulk_upsert_pricing_rules(
    payload: ItemPriceRuleBulkUpsert,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """
    HO_ADMIN only: Bulk or single upsert of state-wise or branch-wise rates.
    Matches existing rule by (master_item_id, branch_id, state) and updates custom_price,
    or creates a new rule atomically.
    """
    if not payload.items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No item pricing rules provided in payload."
        )

    # Validate branch if branch_id is specified
    branch_obj = None
    if payload.branch_id:
        branch_obj = db.query(Branch).filter(Branch.id == payload.branch_id).first()
        if not branch_obj:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Branch ID {payload.branch_id} not found."
            )

    upserted_count = 0
    with db.begin_nested():
        for item in payload.items:
            # Query existing rule
            q = db.query(ItemPriceRule).filter(
                ItemPriceRule.master_item_id == item.master_item_id
            )
            if payload.branch_id:
                q = q.filter(ItemPriceRule.branch_id == payload.branch_id)
            else:
                q = q.filter(
                    ItemPriceRule.branch_id.is_(None),
                    ItemPriceRule.state == payload.state,
                )

            existing_rule = q.first()
            if existing_rule:
                existing_rule.custom_price = item.custom_price
                existing_rule.updated_at = datetime.utcnow()
            else:
                new_rule = ItemPriceRule(
                    master_item_id=item.master_item_id,
                    branch_id=payload.branch_id,
                    state=payload.state if not payload.branch_id else branch_obj.state,
                    custom_price=item.custom_price,
                )
                db.add(new_rule)
            upserted_count += 1

    record_audit(
        db,
        action="UPSERT_PRICING_RULES",
        module="PRICING",
        actor=current_user,
        details={
            "scope": f"Branch #{payload.branch_id}" if payload.branch_id else f"State: {payload.state}",
            "items_count": upserted_count,
        },
    )
    db.commit()

    return {
        "status": "success",
        "upserted_count": upserted_count,
        "message": f"Successfully saved {upserted_count} rate card pricing rules."
    }


@pricingRouter.delete("/rules/{rule_id}", status_code=status.HTTP_200_OK)
def delete_pricing_rule(
    rule_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_ho_admin),
):
    """
    HO_ADMIN only: Delete a custom pricing rule to revert to standard/state fallback pricing.
    """
    rule = db.query(ItemPriceRule).filter(ItemPriceRule.id == rule_id).first()
    if not rule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Pricing rule #{rule_id} not found."
        )

    db.delete(rule)
    db.commit()

    return {"status": "success", "message": f"Rule #{rule_id} deleted successfully."}


@pricingRouter.get("/effective/{branch_id}", response_model=List[EffectivePriceItem])
def get_effective_pricing_for_branch(
    branch_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Resolves all active Master Inventory items with effective prices for a specific Branch:
    1. Branch Rate (highest priority)
    2. State Rate (middle priority)
    3. Master Base Rate (fallback)
    """
    verify_branch_access(current_user, branch_id)
    branch = db.query(Branch).filter(Branch.id == branch_id).first()
    if not branch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Branch ID {branch_id} not found."
        )

    master_items = (
        db.query(MasterInventory)
        .order_by(MasterInventory.item_name, MasterInventory.size)
        .all()
    )

    results = []
    for item in master_items:
        eff_price, source = resolve_item_price(db, item, branch)
        results.append(
            EffectivePriceItem(
                master_item_id=item.id,
                item_name=item.item_name,
                size=item.size,
                base_price=item.unit_price,
                effective_price=eff_price,
                price_source=source,
                quantity_available=item.quantity_available,
            )
        )

    return results


# Backward-compatibility alias
router = pricingRouter
