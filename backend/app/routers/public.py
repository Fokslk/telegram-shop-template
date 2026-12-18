"""Public storefront endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..auth import CurrentUser, get_current_user
from ..deps import get_db
from ..models import Category, Product
from ..schemas import BootstrapOut, ProductOut
from ..services import (
    categories_with_counts,
    load_settings,
    me_to_out,
    product_to_public,
)

router = APIRouter(tags=["public"])


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "app": "telegram-shop-template"}


@router.get("/bootstrap", response_model=BootstrapOut)
def bootstrap(
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BootstrapOut:
    return BootstrapOut(
        settings=load_settings(db),
        categories=categories_with_counts(db, only_active=True),
        me=me_to_out(user),
    )


@router.get("/products", response_model=list[ProductOut])
def list_products(db: Session = Depends(get_db)) -> list[ProductOut]:
    settings = load_settings(db)
    products = (
        db.query(Product)
        .join(Category, Product.category_id == Category.id)
        .filter(Category.is_active.is_(True))
        .order_by(Product.popular.desc(), Product.id.asc())
        .all()
    )
    return [product_to_public(product, settings) for product in products]
