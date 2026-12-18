"""Pydantic schemas for requests and API responses."""
from __future__ import annotations

import re
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from .defaults import DEFAULT_SETTINGS

USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,32}$")
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def clean_username(value: object) -> str:
    text = str(value or "").strip()
    lower = text.lower()
    for prefix in ("https://t.me/", "http://t.me/", "t.me/", "telegram.me/"):
        if lower.startswith(prefix):
            text = text[len(prefix) :]
            break
    text = text.strip().lstrip("@").strip()
    if text and not USERNAME_RE.fullmatch(text):
        raise ValueError(
            "Укажите корректный Telegram-username: латиница, цифры и _, 3–32 символа"
        )
    return text


def _strip(value: object) -> str:
    return str(value or "").strip()


class BrandSettings(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    badge: str = Field(min_length=1, max_length=40)
    logo_text: str = Field(min_length=1, max_length=4)
    tagline: str = Field("", max_length=160)
    hero_title: str = Field(min_length=1, max_length=160)
    hero_text: str = Field("", max_length=600)

    @field_validator("name", "badge", "logo_text", "tagline", "hero_title", "hero_text", mode="before")
    @classmethod
    def _strip_fields(cls, value: object) -> str:
        return _strip(value)

    @field_validator("logo_text")
    @classmethod
    def _logo_non_empty(cls, value: str) -> str:
        if not value:
            raise ValueError("Укажите 1–4 символа для знака бренда")
        return value.upper()


class ContactsSettings(BaseModel):
    manager: str = Field("", max_length=64)
    channel: str = Field("", max_length=64)
    support: str = Field("", max_length=64)
    bot: str = Field("", max_length=64)

    @field_validator("manager", "channel", "support", "bot", mode="before")
    @classmethod
    def _clean_usernames(cls, value: object) -> str:
        return clean_username(value)


class PromoSettings(BaseModel):
    active: bool = True
    code: str = Field(default="DEMO10", max_length=32)
    percent: int = Field(default=10, ge=1, le=90)

    @field_validator("code", mode="before")
    @classmethod
    def _normalize_code(cls, value: object) -> str:
        return _strip(value).upper()

    @model_validator(mode="after")
    def _validate_code(self) -> "PromoSettings":
        if self.active and len(self.code) < 3:
            raise ValueError("Активный промокод должен содержать минимум 3 символа")
        return self


class WholesaleSettings(BaseModel):
    min_total: int = Field(default=5000, ge=0, le=100_000_000)
    fallback_percent: int = Field(default=75, ge=1, le=100)


class ShopSettings(BaseModel):
    brand: BrandSettings
    contacts: ContactsSettings
    promo: PromoSettings
    wholesale: WholesaleSettings


def default_shop_settings() -> ShopSettings:
    return ShopSettings.model_validate(DEFAULT_SETTINGS)


class MeOut(BaseModel):
    id: int
    display_name: str
    username: str
    is_admin: bool
    dev: bool
    first_name: str = ""
    last_name: str = ""


class CategoryIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    slug: str = Field("", max_length=64)
    icon: str = Field("box", max_length=32)
    sort_order: int = Field(0, ge=0, le=10_000)
    is_active: bool = True

    @field_validator("title", "slug", "icon", mode="before")
    @classmethod
    def _strip_category(cls, value: object) -> str:
        return _strip(value)

    @field_validator("slug")
    @classmethod
    def _validate_slug(cls, value: str) -> str:
        value = value.lower()
        if value and not SLUG_RE.fullmatch(value):
            raise ValueError("Slug: только строчная латиница, цифры и дефис")
        return value

    @field_validator("icon")
    @classmethod
    def _icon_fallback(cls, value: str) -> str:
        return value or "box"


class CategoryOut(BaseModel):
    id: int
    slug: str
    title: str
    icon: str
    sort_order: int
    is_active: bool
    product_count: int = 0


class ProductBase(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    category_id: int = Field(gt=0)
    price: int = Field(ge=0, le=100_000_000)
    wholesale_price: Optional[int] = Field(default=None, ge=0, le=100_000_000)
    tagline: str = Field("", max_length=220)
    description: str = Field("", max_length=4000)
    image_url: str = Field("", max_length=600)
    in_stock: bool = True
    popular: int = Field(50, ge=0, le=100)

    @field_validator("title", "tagline", "description", "image_url", mode="before")
    @classmethod
    def _strip_product(cls, value: object) -> str:
        return _strip(value)

    @field_validator("image_url")
    @classmethod
    def _validate_image_url(cls, value: str) -> str:
        if value and not value.lower().startswith(("http://", "https://", "/uploads/")):
            raise ValueError("Ссылка на изображение должна начинаться с http(s):// или /uploads/")
        return value


class ProductCreate(ProductBase):
    pass


class ProductUpdate(ProductBase):
    pass


class ProductOut(BaseModel):
    id: int
    title: str
    category_id: int
    category_slug: str
    category_title: str
    price: int
    wholesale_price: int
    wholesale_is_fallback: bool
    tagline: str
    description: str
    image_url: str
    in_stock: bool
    popular: int


class AdminProductOut(ProductOut):
    wholesale_price_raw: Optional[int] = None


class OrderItemIn(BaseModel):
    product_id: int = Field(gt=0)
    qty: int = Field(ge=1, le=999)


class OrderCreate(BaseModel):
    mode: Literal["retail", "wholesale"]
    items: list[OrderItemIn] = Field(min_length=1, max_length=100)
    customer_name: str = Field(min_length=1, max_length=160)
    contact: str = Field(min_length=1, max_length=200)
    delivery: Literal["pickup", "courier"] = "pickup"
    address: str = Field("", max_length=300)
    comment: str = Field("", max_length=1000)
    promo_code: str = Field("", max_length=32)

    @field_validator("customer_name", "contact", "address", "comment", "promo_code", mode="before")
    @classmethod
    def _strip_order_fields(cls, value: object) -> str:
        return _strip(value)

    @field_validator("promo_code")
    @classmethod
    def _upper_promo(cls, value: str) -> str:
        return value.upper()


class OrderStatusUpdate(BaseModel):
    status: Literal["new", "in_progress", "done", "cancelled"]


class OrderItemOut(BaseModel):
    id: int
    product_id: Optional[int] = None
    title: str
    unit_price: int
    qty: int
    line_total: int


class OrderOut(BaseModel):
    id: int
    number: str
    mode: str
    status: str
    customer_name: str
    contact: str
    delivery: str
    address: str
    comment: str
    promo_code: str
    subtotal: int
    discount: int
    total: int
    created_at: str
    items: list[OrderItemOut]
    manager_text: str


class AdminOrderOut(OrderOut):
    user_id: int
    username: str
    updated_at: str


class OverviewOut(BaseModel):
    products_total: int
    products_in_stock: int
    products_out_of_stock: int
    orders_total: int
    orders_new: int
    orders_revenue: int
    orders_by_status: dict[str, int]
    latest_orders: list[AdminOrderOut]


class BootstrapOut(BaseModel):
    settings: ShopSettings
    categories: list[CategoryOut]
    me: MeOut
