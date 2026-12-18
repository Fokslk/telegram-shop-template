"""Business logic: settings, pricing, orders and serializers."""
from __future__ import annotations

import copy
import json
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from .auth import CurrentUser
from .defaults import DEFAULT_SETTINGS
from .models import Category, Order, OrderItem, Product, Setting
from .schemas import (
    AdminOrderOut,
    AdminProductOut,
    CategoryOut,
    MeOut,
    OrderCreate,
    OrderItemOut,
    OrderOut,
    ProductOut,
    ShopSettings,
)

SETTING_KEYS = ("brand", "contacts", "promo", "wholesale")
MODE_LABELS = {"retail": "РОЗНИЦА", "wholesale": "ОПТ"}
DELIVERY_LABELS = {"pickup": "Самовывоз", "courier": "Доставка"}


def round_half_up(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def format_money(amount: int) -> str:
    return f"{int(amount):,}".replace(",", " ")


def iso_utc(value: datetime | None) -> str:
    if value is None:
        return ""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat()


def effective_wholesale_price(
    price: int, wholesale_price: int | None, fallback_percent: int
) -> tuple[int, bool]:
    """Return (price, is_fallback). Fallback = price * fallback_percent / 100."""
    if wholesale_price is not None:
        return int(wholesale_price), False
    fallback = round_half_up(Decimal(int(price)) * Decimal(int(fallback_percent)) / Decimal(100))
    return fallback, True


def load_settings(db: Session) -> ShopSettings:
    stored = {row.key: row.value for row in db.query(Setting).all()}
    merged: dict[str, Any] = {}
    for key in SETTING_KEYS:
        base = copy.deepcopy(DEFAULT_SETTINGS[key])
        raw = stored.get(key)
        if raw:
            try:
                data = json.loads(raw)
            except (TypeError, ValueError):
                data = None
            if isinstance(data, dict):
                base.update({k: v for k, v in data.items() if k in base})
        merged[key] = base
    return ShopSettings.model_validate(merged)


def save_settings(db: Session, settings: ShopSettings) -> ShopSettings:
    for key in SETTING_KEYS:
        model = getattr(settings, key)
        row = db.get(Setting, key)
        if row is None:
            row = Setting(key=key, value="")
            db.add(row)
        row.value = json.dumps(model.model_dump(), ensure_ascii=False)
    return settings


def category_to_out(category: Category, product_count: int) -> CategoryOut:
    return CategoryOut(
        id=category.id,
        slug=category.slug,
        title=category.title,
        icon=category.icon,
        sort_order=category.sort_order,
        is_active=category.is_active,
        product_count=product_count,
    )


def categories_with_counts(db: Session, only_active: bool = False) -> list[CategoryOut]:
    query = (
        db.query(Category, func.count(Product.id))
        .outerjoin(Product, Product.category_id == Category.id)
        .group_by(Category.id)
        .order_by(Category.sort_order.asc(), Category.id.asc())
    )
    if only_active:
        query = query.filter(Category.is_active.is_(True))
    return [category_to_out(category, int(count or 0)) for category, count in query.all()]


def product_to_public(product: Product, settings: ShopSettings) -> ProductOut:
    wholesale, is_fallback = effective_wholesale_price(
        product.price, product.wholesale_price, settings.wholesale.fallback_percent
    )
    category = product.category
    return ProductOut(
        id=product.id,
        title=product.title,
        category_id=product.category_id,
        category_slug=category.slug if category else "",
        category_title=category.title if category else "",
        price=product.price,
        wholesale_price=wholesale,
        wholesale_is_fallback=is_fallback,
        tagline=product.tagline,
        description=product.description,
        image_url=product.image_url,
        in_stock=product.in_stock,
        popular=product.popular,
    )


def product_to_admin(product: Product, settings: ShopSettings) -> AdminProductOut:
    public = product_to_public(product, settings).model_dump()
    return AdminProductOut(**public, wholesale_price_raw=product.wholesale_price)


def me_to_out(user: CurrentUser) -> MeOut:
    return MeOut(
        id=user.id,
        display_name=user.display_name,
        username=user.username,
        is_admin=user.is_admin,
        dev=user.dev,
        first_name=user.first_name,
        last_name=user.last_name,
    )


def build_manager_text(order: Order, settings: ShopSettings) -> str:
    lines: list[str] = [
        f"{settings.brand.name} — Заказ ({MODE_LABELS.get(order.mode, order.mode)})",
        f"Номер: {order.number}",
        "",
    ]
    for item in order.items:
        lines.append(
            f"• {item.title} × {item.qty} — {format_money(item.line_total)} ₽"
        )
    lines.append("")
    lines.append(f"Сумма: {format_money(order.subtotal)} ₽")
    if order.discount:
        promo_suffix = f" {order.promo_code}" if order.promo_code else ""
        lines.append(f"Скидка{promo_suffix}: −{format_money(order.discount)} ₽")
    lines.append(f"Итого: {format_money(order.total)} ₽")
    lines.append(f"Способ получения: {DELIVERY_LABELS.get(order.delivery, order.delivery)}")
    if order.delivery == "courier" and order.address:
        lines.append(f"Адрес: {order.address}")
    client_line = f"Клиент: {order.customer_name} ({order.contact})"
    lines.append(client_line)
    if order.comment:
        lines.append(f"Комментарий: {order.comment}")
    return "\n".join(lines)


def order_to_dict(order: Order, settings: ShopSettings, admin: bool = False) -> dict[str, Any]:
    payload: dict[str, Any] = OrderOut(
        id=order.id,
        number=order.number,
        mode=order.mode,
        status=order.status,
        customer_name=order.customer_name,
        contact=order.contact,
        delivery=order.delivery,
        address=order.address,
        comment=order.comment,
        promo_code=order.promo_code,
        subtotal=order.subtotal,
        discount=order.discount,
        total=order.total,
        created_at=iso_utc(order.created_at),
        items=[
            OrderItemOut(
                id=item.id,
                product_id=item.product_id,
                title=item.title,
                unit_price=item.unit_price,
                qty=item.qty,
                line_total=item.line_total,
            )
            for item in order.items
        ],
        manager_text=build_manager_text(order, settings),
    ).model_dump()
    if admin:
        payload.update(
            user_id=order.user_id,
            username=order.username,
            updated_at=iso_utc(order.updated_at),
        )
        AdminOrderOut.model_validate(payload)
    return payload


def create_order(
    db: Session,
    payload: OrderCreate,
    user: CurrentUser,
    settings: ShopSettings,
) -> tuple[Order, ShopSettings]:
    """Validate the order, calculate all prices on the server and persist it."""
    merged: dict[int, int] = {}
    order_keys: list[int] = []
    for item in payload.items:
        if item.product_id not in merged:
            merged[item.product_id] = 0
            order_keys.append(item.product_id)
        merged[item.product_id] += item.qty
        if merged[item.product_id] > 999:
            raise HTTPException(status_code=400, detail="Слишком большое количество одного товара")

    products: dict[int, Product] = {}
    for product_id in order_keys:
        product = db.get(Product, product_id)
        if product is None or product.category is None or not product.category.is_active:
            raise HTTPException(status_code=400, detail="Товар не найден или снят с продажи")
        if not product.in_stock:
            raise HTTPException(
                status_code=400,
                detail=f"Товара «{product.title}» нет в наличии",
            )
        products[product_id] = product

    if payload.delivery == "courier" and not payload.address:
        raise HTTPException(status_code=400, detail="Укажите адрес доставки")

    order_items: list[dict[str, Any]] = []
    subtotal = 0
    for product_id in order_keys:
        product = products[product_id]
        qty = merged[product_id]
        if payload.mode == "wholesale":
            unit_price, _ = effective_wholesale_price(
                product.price, product.wholesale_price, settings.wholesale.fallback_percent
            )
        else:
            unit_price = product.price
        line_total = unit_price * qty
        subtotal += line_total
        order_items.append(
            {
                "product_id": product.id,
                "title": product.title,
                "unit_price": unit_price,
                "qty": qty,
                "line_total": line_total,
            }
        )

    discount = 0
    applied_promo = ""
    if payload.mode == "wholesale":
        if payload.promo_code:
            raise HTTPException(
                status_code=400, detail="Промокод действует только на розничный заказ"
            )
        min_total = settings.wholesale.min_total
        if subtotal < min_total:
            remaining = min_total - subtotal
            raise HTTPException(
                status_code=400,
                detail={
                    "code": "wholesale_min",
                    "message": (
                        f"Минимальная сумма опта — {format_money(min_total)} ₽. "
                        f"Добавьте товаров ещё на {format_money(remaining)} ₽."
                    ),
                    "min_total": min_total,
                    "subtotal": subtotal,
                    "remaining": remaining,
                },
            )
    elif payload.promo_code:
        promo = settings.promo
        if not promo.active or payload.promo_code.strip().upper() != promo.code:
            raise HTTPException(status_code=400, detail="Промокод не найден или неактивен")
        discount = round_half_up(
            Decimal(subtotal) * Decimal(promo.percent) / Decimal(100)
        )
        applied_promo = promo.code

    total = subtotal - discount
    order = Order(
        number="",
        user_id=user.id,
        username=user.username,
        mode=payload.mode,
        status="new",
        customer_name=payload.customer_name,
        contact=payload.contact,
        delivery=payload.delivery,
        address=payload.address if payload.delivery == "courier" else "",
        comment=payload.comment,
        promo_code=applied_promo,
        subtotal=subtotal,
        discount=discount,
        total=total,
    )
    for item_data in order_items:
        order.items.append(OrderItem(**item_data))
    db.add(order)
    db.flush()
    order.number = f"ORD-{order.id:06d}"
    db.commit()
    db.refresh(order)
    return order, settings
