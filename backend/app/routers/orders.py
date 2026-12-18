"""Customer order endpoints."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.orm import Session, selectinload

from ..auth import CurrentUser, get_current_user
from ..config import Config
from ..deps import get_cfg, get_db, get_notifier
from ..models import Order
from ..schemas import OrderCreate, OrderOut
from ..services import create_order, load_settings, order_to_dict

router = APIRouter(tags=["orders"])


@router.post("/orders", response_model=OrderOut, status_code=201)
def submit_order(
    payload: OrderCreate,
    background_tasks: BackgroundTasks,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    cfg: Config = Depends(get_cfg),
    notifier: Any = Depends(get_notifier),
) -> dict[str, Any]:
    settings = load_settings(db)
    order, settings = create_order(db, payload, user, settings)
    data = order_to_dict(order, settings)
    background_tasks.add_task(notifier, cfg, data["manager_text"])
    return data


@router.get("/orders/my", response_model=list[OrderOut])
def my_orders(
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    settings = load_settings(db)
    orders = (
        db.query(Order)
        .options(selectinload(Order.items))
        .filter(Order.user_id == user.id)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .all()
    )
    return [order_to_dict(order, settings) for order in orders]
