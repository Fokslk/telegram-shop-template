"""White-label demo data. Replace these values with your own shop content."""
from __future__ import annotations

DEFAULT_BRAND = {
    "name": "YOUR SHOP",
    "badge": "MINI APP",
    "logo_text": "Y",
    "tagline": "Витрина товаров в Telegram",
    "hero_title": "Магазин, который открывается в одно касание",
    "hero_text": (
        "Две корзины — розница и опт, понятные цены и оформление заказа "
        "без лишних шагов. Замените тексты, контакты и товары под свой "
        "магазин в админ-панели."
    ),
}

DEFAULT_CONTACTS = {
    "manager": "your_manager",
    "channel": "your_channel",
    "support": "your_support",
    "bot": "your_bot",
}

DEFAULT_PROMO = {
    "active": True,
    "code": "DEMO10",
    "percent": 10,
}

DEFAULT_WHOLESALE = {
    "min_total": 5000,
    "fallback_percent": 75,
}

DEFAULT_SETTINGS = {
    "brand": DEFAULT_BRAND,
    "contacts": DEFAULT_CONTACTS,
    "promo": DEFAULT_PROMO,
    "wholesale": DEFAULT_WHOLESALE,
}

DEFAULT_CATEGORIES = [
    {"slug": "category-1", "title": "Категория 1", "icon": "box", "sort_order": 1},
    {"slug": "category-2", "title": "Категория 2", "icon": "device", "sort_order": 2},
    {"slug": "category-3", "title": "Категория 3", "icon": "drop", "sort_order": 3},
    {"slug": "category-4", "title": "Категория 4", "icon": "leaf", "sort_order": 4},
]

DEMO_DESCRIPTION = (
    "Демо-позиция шаблона. Замените название, описание, цену, наличие "
    "и изображение в админ-панели."
)

DEFAULT_PRODUCTS = [
    {
        "title": "Товар 01",
        "category_slug": "category-1",
        "price": 990,
        "wholesale_price": 740,
        "tagline": "Базовый демо-товар",
        "description": DEMO_DESCRIPTION,
        "image_url": "",
        "in_stock": True,
        "popular": 95,
    },
    {
        "title": "Товар 02",
        "category_slug": "category-1",
        "price": 1490,
        "wholesale_price": 1120,
        "tagline": "Демо-товар для розницы и опта",
        "description": DEMO_DESCRIPTION,
        "image_url": "",
        "in_stock": True,
        "popular": 80,
    },
    {
        "title": "Товар 03",
        "category_slug": "category-2",
        "price": 2490,
        "wholesale_price": 1870,
        "tagline": "Хит демо-каталога",
        "description": DEMO_DESCRIPTION,
        "image_url": "",
        "in_stock": True,
        "popular": 90,
    },
    {
        "title": "Товар 04",
        "category_slug": "category-2",
        "price": 3990,
        "wholesale_price": 2990,
        "tagline": "Премиальная демо-позиция",
        "description": DEMO_DESCRIPTION,
        "image_url": "",
        "in_stock": True,
        "popular": 70,
    },
    {
        "title": "Товар 05",
        "category_slug": "category-3",
        "price": 550,
        "wholesale_price": 410,
        "tagline": "Демо-товар с низким порогом входа",
        "description": DEMO_DESCRIPTION,
        "image_url": "",
        "in_stock": True,
        "popular": 85,
    },
    {
        "title": "Товар 06",
        "category_slug": "category-3",
        "price": 1290,
        "wholesale_price": None,
        "tagline": "Оптовая цена считается автоматически",
        "description": DEMO_DESCRIPTION,
        "image_url": "",
        "in_stock": True,
        "popular": 60,
    },
    {
        "title": "Товар 07",
        "category_slug": "category-4",
        "price": 690,
        "wholesale_price": 520,
        "tagline": "Пример товара без наличия",
        "description": DEMO_DESCRIPTION,
        "image_url": "",
        "in_stock": False,
        "popular": 40,
    },
    {
        "title": "Товар 08",
        "category_slug": "category-4",
        "price": 1490,
        "wholesale_price": 1090,
        "tagline": "Ещё одна демо-позиция",
        "description": DEMO_DESCRIPTION,
        "image_url": "",
        "in_stock": True,
        "popular": 75,
    },
]
