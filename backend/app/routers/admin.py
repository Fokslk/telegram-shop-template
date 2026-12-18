"""Store administration endpoints. Every route requires an admin Telegram ID."""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import JSONResponse
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from ..auth import get_admin_user
from ..config import Config
from ..deps import get_cfg, get_db
from ..models import Category, Order, Product, utcnow
from ..schemas import (
    AdminOrderOut,
    AdminProductOut,
    CategoryIn,
    CategoryOut,
    OrderCreate,
    OrderStatusUpdate,
    OverviewOut,
    ProductCreate,
    ProductUpdate,
    ShopSettings,
)
from ..seed import reset_demo
from ..services import (
    categories_with_counts,
    category_to_out,
    load_settings,
    order_to_dict,
    product_to_admin,
    save_settings,
)

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(get_admin_user)])

ALLOWED_IMAGE_TYPES: dict[str, tuple[str, Any]] = {
    "image/jpeg": (".jpg", lambda data: data[:3] == b"\xff\xd8\xff"),
    "image/png": (".png", lambda data: data[:8] == b"\x89PNG\r\n\x1a\n"),
    "image/webp": (
        ".webp",
        lambda data: data[:4] == b"RIFF" and data[8:12] == b"WEBP",
    ),
    "image/gif": (
        ".gif",
        lambda data: data[:6] in (b"GIF87a", b"GIF89a"),
    ),
}


def _get_product_or_404(db: Session, product_id: int) -> Product:
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Товар не найден")
    return product


def _get_category_or_404(db: Session, category_id: int) -> Category:
    category = db.get(Category, category_id)
    if category is None:
        raise HTTPException(status_code=404, detail="Категория не найдена")
    return category


def _get_order_or_404(db: Session, order_id: int) -> Order:
    order = (
        db.query(Order)
        .options(selectinload(Order.items))
        .filter(Order.id == order_id)
        .first()
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Заказ не найден")
    return order


def _ensure_category_exists(db: Session, category_id: int) -> Category:
    category = db.get(Category, category_id)
    if category is None:
        raise HTTPException(status_code=400, detail="Категория не найдена")
    return category


def _unique_category_slug(db: Session) -> str:
    for _ in range(20):
        slug = f"category-{uuid.uuid4().hex[:6]}"
        if db.query(Category.id).filter(Category.slug == slug).first() is None:
            return slug
    raise HTTPException(status_code=500, detail="Не удалось подобрать slug категории")


@router.get("/overview", response_model=OverviewOut)
def overview(db: Session = Depends(get_db)) -> OverviewOut:
    settings = load_settings(db)
    products_total = int(db.query(func.count(Product.id)).scalar() or 0)
    in_stock = int(
        db.query(func.count(Product.id)).filter(Product.in_stock.is_(True)).scalar() or 0
    )
    status_rows = (
        db.query(Order.status, func.count(Order.id)).group_by(Order.status).all()
    )
    by_status = {status: int(count) for status, count in status_rows}
    orders_total = sum(by_status.values())
    revenue = int(
        db.query(func.coalesce(func.sum(Order.total), 0))
        .filter(Order.status != "cancelled")
        .scalar()
        or 0
    )
    latest = (
        db.query(Order)
        .options(selectinload(Order.items))
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(3)
        .all()
    )
    return OverviewOut(
        products_total=products_total,
        products_in_stock=in_stock,
        products_out_of_stock=products_total - in_stock,
        orders_total=orders_total,
        orders_new=by_status.get("new", 0),
        orders_revenue=revenue,
        orders_by_status=by_status,
        latest_orders=[order_to_dict(order, settings, admin=True) for order in latest],
    )


# --------------------------------------------------------------------------- #
# Products
# --------------------------------------------------------------------------- #
@router.get("/products", response_model=list[AdminProductOut])
def admin_products(db: Session = Depends(get_db)) -> list[AdminProductOut]:
    settings = load_settings(db)
    products = db.query(Product).order_by(Product.id.asc()).all()
    return [product_to_admin(product, settings) for product in products]


@router.post("/products", response_model=AdminProductOut, status_code=201)
def create_product(
    payload: ProductCreate, db: Session = Depends(get_db)
) -> AdminProductOut:
    _ensure_category_exists(db, payload.category_id)
    product = Product(**payload.model_dump())
    db.add(product)
    db.commit()
    db.refresh(product)
    return product_to_admin(product, load_settings(db))


@router.put("/products/{product_id}", response_model=AdminProductOut)
def update_product(
    product_id: int, payload: ProductUpdate, db: Session = Depends(get_db)
) -> AdminProductOut:
    product = _get_product_or_404(db, product_id)
    _ensure_category_exists(db, payload.category_id)
    for field, value in payload.model_dump().items():
        setattr(product, field, value)
    db.commit()
    db.refresh(product)
    return product_to_admin(product, load_settings(db))


@router.delete("/products/{product_id}")
def delete_product(product_id: int, db: Session = Depends(get_db)) -> dict[str, bool]:
    product = _get_product_or_404(db, product_id)
    db.delete(product)
    db.commit()
    return {"ok": True}


@router.post(
    "/products/{product_id}/duplicate",
    response_model=AdminProductOut,
    status_code=201,
)
def duplicate_product(
    product_id: int, db: Session = Depends(get_db)
) -> AdminProductOut:
    source = _get_product_or_404(db, product_id)
    copy = Product(
        title=f"{source.title} (копия)"[:160],
        category_id=source.category_id,
        price=source.price,
        wholesale_price=source.wholesale_price,
        tagline=source.tagline,
        description=source.description,
        image_url=source.image_url,
        in_stock=source.in_stock,
        popular=source.popular,
    )
    db.add(copy)
    db.commit()
    db.refresh(copy)
    return product_to_admin(copy, load_settings(db))


@router.post("/upload")
async def upload_image(
    file: UploadFile = File(...),
    cfg: Config = Depends(get_cfg),
) -> dict[str, str]:
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=400, detail="Поддерживаются только изображения JPG, PNG, WebP и GIF"
        )
    extension, signature_check = ALLOWED_IMAGE_TYPES[content_type]
    limit = cfg.max_upload_mb * 1024 * 1024
    data = await file.read(limit + 1)
    await file.close()
    if not data:
        raise HTTPException(status_code=400, detail="Файл пустой")
    if len(data) > limit:
        raise HTTPException(
            status_code=413, detail=f"Файл больше {cfg.max_upload_mb} МБ"
        )
    if not signature_check(data):
        raise HTTPException(status_code=400, detail="Файл не похож на изображение")
    cfg.upload_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{extension}"
    (cfg.upload_dir / filename).write_bytes(data)
    return {"url": f"/uploads/{filename}", "filename": filename}


# --------------------------------------------------------------------------- #
# Orders
# --------------------------------------------------------------------------- #
@router.get("/orders", response_model=list[AdminOrderOut])
def admin_orders(
    mode: Optional[Literal["retail", "wholesale"]] = Query(default=None),
    status: Optional[Literal["new", "in_progress", "done", "cancelled"]] = Query(default=None),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    settings = load_settings(db)
    query = db.query(Order).options(selectinload(Order.items))
    if mode:
        query = query.filter(Order.mode == mode)
    if status:
        query = query.filter(Order.status == status)
    orders = query.order_by(Order.created_at.desc(), Order.id.desc()).all()
    return [order_to_dict(order, settings, admin=True) for order in orders]


@router.patch("/orders/{order_id}/status", response_model=AdminOrderOut)
def update_order_status(
    order_id: int, payload: OrderStatusUpdate, db: Session = Depends(get_db)
) -> dict[str, Any]:
    order = _get_order_or_404(db, order_id)
    order.status = payload.status
    order.updated_at = utcnow()
    db.commit()
    db.refresh(order)
    return order_to_dict(order, load_settings(db), admin=True)


# --------------------------------------------------------------------------- #
# Categories
# --------------------------------------------------------------------------- #
@router.get("/categories", response_model=list[CategoryOut])
def admin_categories(db: Session = Depends(get_db)) -> list[CategoryOut]:
    return categories_with_counts(db, only_active=False)


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(
    payload: CategoryIn, db: Session = Depends(get_db)
) -> CategoryOut:
    slug = payload.slug or _unique_category_slug(db)
    if db.query(Category.id).filter(Category.slug == slug).first() is not None:
        raise HTTPException(status_code=400, detail="Категория с таким slug уже существует")
    category = Category(
        title=payload.title,
        slug=slug,
        icon=payload.icon,
        sort_order=payload.sort_order,
        is_active=payload.is_active,
    )
    db.add(category)
    db.commit()
    db.refresh(category)
    return category_to_out(category, 0)


@router.put("/categories/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int, payload: CategoryIn, db: Session = Depends(get_db)
) -> CategoryOut:
    category = _get_category_or_404(db, category_id)
    slug = payload.slug or category.slug
    conflict = (
        db.query(Category.id)
        .filter(Category.slug == slug, Category.id != category.id)
        .first()
    )
    if conflict is not None:
        raise HTTPException(status_code=400, detail="Категория с таким slug уже существует")
    category.title = payload.title
    category.slug = slug
    category.icon = payload.icon
    category.sort_order = payload.sort_order
    category.is_active = payload.is_active
    db.commit()
    db.refresh(category)
    count = int(
        db.query(func.count(Product.id)).filter(Product.category_id == category.id).scalar()
        or 0
    )
    return category_to_out(category, count)


@router.delete("/categories/{category_id}")
def delete_category(
    category_id: int, db: Session = Depends(get_db)
) -> dict[str, bool]:
    category = _get_category_or_404(db, category_id)
    count = int(
        db.query(func.count(Product.id)).filter(Product.category_id == category.id).scalar()
        or 0
    )
    if count:
        raise HTTPException(
            status_code=400,
            detail="Сначала перенесите или удалите товары этой категории",
        )
    db.delete(category)
    db.commit()
    return {"ok": True}


# --------------------------------------------------------------------------- #
# Settings, export, demo reset
# --------------------------------------------------------------------------- #
@router.get("/settings", response_model=ShopSettings)
def admin_settings(db: Session = Depends(get_db)) -> ShopSettings:
    return load_settings(db)


@router.put("/settings", response_model=ShopSettings)
def update_settings(
    payload: ShopSettings, db: Session = Depends(get_db)
) -> ShopSettings:
    save_settings(db, payload)
    db.commit()
    return load_settings(db)


@router.get("/export")
def export_data(db: Session = Depends(get_db)) -> JSONResponse:
    settings = load_settings(db)
    categories = (
        db.query(Category).order_by(Category.sort_order.asc(), Category.id.asc()).all()
    )
    products = db.query(Product).order_by(Product.id.asc()).all()
    payload = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "settings": settings.model_dump(),
        "categories": [
            {
                "slug": category.slug,
                "title": category.title,
                "icon": category.icon,
                "sort_order": category.sort_order,
                "is_active": category.is_active,
            }
            for category in categories
        ],
        "products": [
            {
                "title": product.title,
                "category_slug": product.category.slug if product.category else "",
                "price": product.price,
                "wholesale_price": product.wholesale_price,
                "tagline": product.tagline,
                "description": product.description,
                "image_url": product.image_url,
                "in_stock": product.in_stock,
                "popular": product.popular,
            }
            for product in products
        ],
    }
    return JSONResponse(
        content=json.loads(json.dumps(payload, ensure_ascii=False)),
        headers={
            "Content-Disposition": 'attachment; filename="shop-template-export.json"'
        },
    )


@router.post("/reset-demo")
def reset_demo_endpoint(db: Session = Depends(get_db)) -> dict[str, bool]:
    reset_demo(db)
    return {"ok": True}
