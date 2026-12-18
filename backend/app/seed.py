"""Database seeding and demo reset."""
from __future__ import annotations

import json

from sqlalchemy.orm import Session

from .defaults import DEFAULT_CATEGORIES, DEFAULT_PRODUCTS, DEFAULT_SETTINGS
from .models import Category, Product, Setting
from .services import SETTING_KEYS, load_settings

SETTING_MODELS = ("brand", "contacts", "promo", "wholesale")


def _seed_settings(db: Session, overwrite: bool = False) -> None:
    settings = load_settings(db)
    for key in SETTING_MODELS:
        existing = db.get(Setting, key)
        if existing is not None and not overwrite:
            continue
        value = json.dumps(getattr(settings, key).model_dump(), ensure_ascii=False)
        if existing is None:
            db.add(Setting(key=key, value=value))
        else:
            existing.value = value


def _seed_catalog(db: Session) -> None:
    cats: dict[str, Category] = {}
    for item in DEFAULT_CATEGORIES:
        category = Category(
            slug=item["slug"],
            title=item["title"],
            icon=item["icon"],
            sort_order=item["sort_order"],
            is_active=True,
        )
        db.add(category)
        cats[item["slug"]] = category
    db.flush()
    for item in DEFAULT_PRODUCTS:
        category = cats[item["category_slug"]]
        db.add(
            Product(
                title=item["title"],
                category_id=category.id,
                price=item["price"],
                wholesale_price=item["wholesale_price"],
                tagline=item["tagline"],
                description=item["description"],
                image_url=item["image_url"],
                in_stock=item["in_stock"],
                popular=item["popular"],
            )
        )


def seed_if_empty(db: Session) -> None:
    """Create default settings and demo catalog only when the database is empty."""
    _seed_settings(db, overwrite=False)
    has_categories = db.query(Category.id).first() is not None
    has_products = db.query(Product.id).first() is not None
    if not has_categories and not has_products:
        _seed_catalog(db)
    db.commit()


def reset_demo(db: Session) -> None:
    """Reset catalog and settings to the white-label demo. Orders are kept."""
    db.query(Product).delete()
    db.query(Category).delete()
    db.query(Setting).delete()
    db.flush()
    # Re-create defaults (load_settings falls back to DEFAULT_SETTINGS when empty).
    from .schemas import default_shop_settings

    settings = default_shop_settings()
    for key in SETTING_KEYS:
        db.add(
            Setting(
                key=key,
                value=json.dumps(getattr(settings, key).model_dump(), ensure_ascii=False),
            )
        )
    _seed_catalog(db)
    db.commit()
