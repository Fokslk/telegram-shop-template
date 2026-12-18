"""API tests: auth, pricing, orders, admin CRUD, uploads, export and reset."""
from __future__ import annotations

import hashlib
import hmac
import json
import re
import time
from typing import Any
from urllib.parse import urlencode

import pytest
from fastapi.testclient import TestClient

from app.config import Config
from app.main import create_app

BOT_TOKEN = "123456:TEST_TOKEN"
ADMIN = {"id": 42, "first_name": "Admin", "last_name": "User", "username": "admin_user"}
BUYER = {"id": 1001, "first_name": "Иван", "last_name": "", "username": "buyer"}
OTHER = {"id": 1002, "first_name": "Пётр", "last_name": "", "username": "other"}


def make_init_data(
    user: dict[str, Any], *, auth_date: int | None = None, bot_token: str = BOT_TOKEN
) -> str:
    pairs = {
        "auth_date": str(int(auth_date if auth_date is not None else time.time())),
        "query_id": "AAHdF6IQAAAAAN0XohDhrOrc",
        "user": json.dumps(user, separators=(",", ":"), ensure_ascii=False),
    }
    check = "\n".join(f"{key}={pairs[key]}" for key in sorted(pairs))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    pairs["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(pairs)


def auth(user: dict[str, Any] = ADMIN, **kwargs: Any) -> dict[str, str]:
    return {"X-Telegram-Init-Data": make_init_data(user, **kwargs)}


def make_cfg(tmp_path, **overrides: Any) -> Config:
    data: dict[str, Any] = {
        "database_url": f"sqlite:///{(tmp_path / 'test.db').as_posix()}",
        "bot_token": BOT_TOKEN,
        "webapp_url": "https://shop.example.com",
        "admin_ids": {42},
        "dev_mode": True,
        "dev_admin": True,
        "upload_dir": tmp_path / "uploads",
        "frontend_dist": tmp_path / "dist",
        "max_upload_mb": 1,
        "init_data_max_age": 3600,
        "cors_origins": ("*",),
    }
    data.update(overrides)
    return Config(**data)


@pytest.fixture
def app_client(tmp_path):
    cfg = make_cfg(tmp_path)
    app = create_app(cfg)
    sent: list[str] = []
    app.state.notifier = lambda _cfg, text: sent.append(text)
    with TestClient(app) as client:
        yield app, client, sent


def new_prod_client(tmp_path, **overrides: Any):
    cfg = make_cfg(tmp_path, **overrides)
    app = create_app(cfg)
    sent: list[str] = []
    app.state.notifier = lambda _cfg, text: sent.append(text)
    return app, sent


def order_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "mode": "retail",
        "items": [{"product_id": 1, "qty": 2}],
        "customer_name": "Иван",
        "contact": "@buyer",
        "delivery": "pickup",
        "address": "",
        "comment": "",
        "promo_code": "",
    }
    payload.update(overrides)
    return payload


# --------------------------------------------------------------------------- #
# Seed / white-label
# --------------------------------------------------------------------------- #
def test_seed_is_white_label(app_client):
    _app, client, _sent = app_client
    assert client.get("/api/health").json()["status"] == "ok"

    boot = client.get("/api/bootstrap").json()
    assert boot["settings"]["brand"]["name"] == "YOUR SHOP"
    assert boot["settings"]["contacts"]["manager"] == "your_manager"
    assert boot["settings"]["promo"] == {"active": True, "code": "DEMO10", "percent": 10}
    assert boot["settings"]["wholesale"] == {"min_total": 5000, "fallback_percent": 75}
    assert [c["slug"] for c in boot["categories"]] == [
        "category-1",
        "category-2",
        "category-3",
        "category-4",
    ]
    assert all(c["product_count"] == 2 for c in boot["categories"])
    assert boot["me"]["dev"] is True and boot["me"]["is_admin"] is True

    response = client.get("/api/products")
    products = response.json()
    assert len(products) == 8
    assert [p["title"] for p in products if p["title"].startswith("Товар 01")] == ["Товар 01"]
    by_id = {p["id"]: p for p in products}
    assert by_id[6]["wholesale_price"] == 968 and by_id[6]["wholesale_is_fallback"] is True
    assert by_id[1]["wholesale_price"] == 740 and by_id[1]["wholesale_is_fallback"] is False
    assert by_id[7]["in_stock"] is False
    titles = [p["title"] for p in products]
    assert all(re.fullmatch(r"Товар \d{2}", title) for title in titles)
    assert sorted(c["title"] for c in boot["categories"]) == [f"Категория {i}" for i in range(1, 5)]
    combined = (response.text + json.dumps(boot, ensure_ascii=False)).lower()
    assert "your shop" in combined and "demo10" in combined
    assert all(contact in combined for contact in ("your_manager", "your_channel", "your_support", "your_bot"))


# --------------------------------------------------------------------------- #
# Orders: pricing, promo, wholesale threshold
# --------------------------------------------------------------------------- #
def test_retail_order_with_promo_saves_and_notifies(app_client):
    app, client, sent = app_client

    response = client.post(
        "/api/orders",
        headers=auth(ADMIN),
        json=order_payload(
            mode="retail",
            items=[{"product_id": 1, "qty": 2}],
            customer_name="  Иван  ",
            contact=" @buyer ",
            delivery="courier",
            address="Москва, ул. Тестовая, 1",
            comment="Позвонить за час",
            promo_code="demo10",
        ),
    )
    assert response.status_code == 201, response.text
    order = response.json()
    assert order["number"].startswith("ORD-")
    assert order["mode"] == "retail" and order["status"] == "new"
    assert order["subtotal"] == 1980
    assert order["discount"] == 198
    assert order["total"] == 1782
    assert order["promo_code"] == "DEMO10"
    assert order["customer_name"] == "Иван"
    assert order["items"] == [
        {
            "id": order["items"][0]["id"],
            "product_id": 1,
            "title": "Товар 01",
            "unit_price": 990,
            "qty": 2,
            "line_total": 1980,
        }
    ]
    text = order["manager_text"]
    assert "YOUR SHOP — Заказ (РОЗНИЦА)" in text
    assert "Товар 01 × 2 — 1 980 ₽" in text
    assert "Скидка DEMO10: −198 ₽" in text
    assert "Итого: 1 782 ₽" in text
    assert "Адрес: Москва, ул. Тестовая, 1" in text
    assert "Клиент: Иван (@buyer)" in text
    assert "Комментарий: Позвонить за час" in text
    assert sent == [text]
    assert app.state.notifier is not None

    # The order is stored on the server and scoped to the customer.
    mine = client.get("/api/orders/my", headers=auth(ADMIN)).json()
    assert len(mine) == 1 and mine[0]["number"] == order["number"]
    assert client.get("/api/orders/my", headers=auth(OTHER)).json() == []
    # Default dev user is a different user in dev mode.
    assert client.get("/api/orders/my").json() == []


def test_promo_rules(app_client):
    _app, client, _sent = app_client
    bad = client.post(
        "/api/orders", headers=auth(ADMIN), json=order_payload(promo_code="NOPE")
    )
    assert bad.status_code == 400
    assert "Промокод" in bad.json()["detail"]

    no_promo = client.post("/api/orders", headers=auth(ADMIN), json=order_payload())
    assert no_promo.status_code == 201
    assert no_promo.json()["discount"] == 0 and no_promo.json()["total"] == 1980

    wholesale_with_promo = client.post(
        "/api/orders",
        headers=auth(ADMIN),
        json=order_payload(
            mode="wholesale",
            items=[{"product_id": 1, "qty": 7}],
            promo_code="DEMO10",
        ),
    )
    assert wholesale_with_promo.status_code == 400
    assert "только на розничный" in wholesale_with_promo.json()["detail"]


def test_promo_inactive_is_rejected(app_client):
    _app, client, _sent = app_client
    boot = client.get("/api/bootstrap").json()
    settings = boot["settings"]
    settings["promo"]["active"] = False
    updated = client.put("/api/admin/settings", headers=auth(ADMIN), json=settings)
    assert updated.status_code == 200
    rejected = client.post(
        "/api/orders", headers=auth(ADMIN), json=order_payload(promo_code="DEMO10")
    )
    assert rejected.status_code == 400


def test_wholesale_minimum_and_fallback_pricing(app_client):
    _app, client, _sent = app_client
    below = client.post(
        "/api/orders",
        headers=auth(ADMIN),
        json=order_payload(mode="wholesale", items=[{"product_id": 1, "qty": 2}]),
    )
    assert below.status_code == 400
    detail = below.json()["detail"]
    assert detail["code"] == "wholesale_min"
    assert detail["min_total"] == 5000
    assert detail["subtotal"] == 1480
    assert detail["remaining"] == 3520
    assert "Минимальная сумма опта — 5 000 ₽" in detail["message"]

    ok = client.post(
        "/api/orders",
        headers=auth(ADMIN),
        json=order_payload(
            mode="wholesale",
            items=[{"product_id": 1, "qty": 5}, {"product_id": 6, "qty": 2}],
            delivery="courier",
            address="Санкт-Петербург, склад 5",
        ),
    )
    assert ok.status_code == 201, ok.text
    order = ok.json()
    assert order["subtotal"] == 5636 and order["discount"] == 0 and order["total"] == 5636
    prices = {item["product_id"]: item["unit_price"] for item in order["items"]}
    assert prices == {1: 740, 6: 968}
    assert "YOUR SHOP — Заказ (ОПТ)" in order["manager_text"]
    assert "Способ получения: Доставка" in order["manager_text"]


def test_order_validation(app_client):
    _app, client, _sent = app_client
    headers = auth(ADMIN)

    out_of_stock = client.post(
        "/api/orders", headers=headers, json=order_payload(items=[{"product_id": 7, "qty": 1}])
    )
    assert out_of_stock.status_code == 400 and "нет в наличии" in out_of_stock.json()["detail"]

    missing = client.post(
        "/api/orders", headers=headers, json=order_payload(items=[{"product_id": 999, "qty": 1}])
    )
    assert missing.status_code == 400

    assert client.post("/api/orders", headers=headers, json=order_payload(items=[])).status_code == 422
    assert (
        client.post(
            "/api/orders", headers=headers, json=order_payload(items=[{"product_id": 1, "qty": 0}])
        ).status_code
        == 422
    )
    assert client.post("/api/orders", headers=headers, json=order_payload(customer_name="  ")).status_code == 422
    assert client.post("/api/orders", headers=headers, json=order_payload(contact="")).status_code == 422

    courier_no_address = client.post(
        "/api/orders", headers=headers, json=order_payload(delivery="courier", address="  ")
    )
    assert courier_no_address.status_code == 400
    assert "адрес" in courier_no_address.json()["detail"].lower()

    merged = client.post(
        "/api/orders",
        headers=headers,
        json=order_payload(items=[{"product_id": 1, "qty": 2}, {"product_id": 1, "qty": 3}]),
    )
    assert merged.status_code == 201
    assert len(merged.json()["items"]) == 1
    assert merged.json()["items"][0]["qty"] == 5
    assert merged.json()["subtotal"] == 4950


def test_wholesale_custom_minimum_zero(app_client):
    _app, client, _sent = app_client
    settings = client.get("/api/bootstrap").json()["settings"]
    settings["wholesale"]["min_total"] = 0
    assert client.put("/api/admin/settings", headers=auth(ADMIN), json=settings).status_code == 200
    response = client.post(
        "/api/orders",
        headers=auth(ADMIN),
        json=order_payload(mode="wholesale", items=[{"product_id": 1, "qty": 2}]),
    )
    assert response.status_code == 201
    assert response.json()["total"] == 1480


# --------------------------------------------------------------------------- #
# Telegram initData auth
# --------------------------------------------------------------------------- #
def test_production_auth_and_admin_access(tmp_path):
    app, sent = new_prod_client(tmp_path, dev_mode=False, dev_admin=False)
    with TestClient(app) as client:
        assert client.get("/api/bootstrap").status_code == 401
        assert client.get("/api/products").status_code == 200
        assert client.post("/api/orders", json=order_payload()).status_code == 401

        tampered_data = make_init_data(BUYER)
        tampered = tampered_data[:-1] + ("1" if tampered_data[-1] != "1" else "2")
        assert client.get("/api/bootstrap", headers={"X-Telegram-Init-Data": tampered}).status_code == 401
        modified_user = make_init_data(BUYER).replace("1001", "1002")
        assert client.get("/api/bootstrap", headers={"X-Telegram-Init-Data": modified_user}).status_code == 401
        expired = make_init_data(BUYER, auth_date=int(time.time()) - 7200)
        assert client.get("/api/bootstrap", headers={"X-Telegram-Init-Data": expired}).status_code == 401
        wrong_token = make_init_data(BUYER, bot_token="999:OTHER")
        assert client.get("/api/bootstrap", headers={"X-Telegram-Init-Data": wrong_token}).status_code == 401

        buyer_boot = client.get("/api/bootstrap", headers=auth(BUYER))
        assert buyer_boot.status_code == 200
        me = buyer_boot.json()["me"]
        assert me["id"] == 1001 and me["username"] == "buyer"
        assert me["is_admin"] is False and me["dev"] is False

        # Non-admin cannot reach admin API.
        for path in ("/api/admin/overview", "/api/admin/products", "/api/admin/orders", "/api/admin/settings"):
            assert client.get(path, headers=auth(BUYER)).status_code == 403

        admin_boot = client.get("/api/bootstrap", headers=auth(ADMIN)).json()
        assert admin_boot["me"]["is_admin"] is True
        assert client.get("/api/admin/overview", headers=auth(ADMIN)).status_code == 200

        created = client.post("/api/orders", headers=auth(BUYER), json=order_payload())
        assert created.status_code == 201
        assert len(sent) == 1
        admin_orders = client.get("/api/admin/orders", headers=auth(ADMIN)).json()
        assert len(admin_orders) == 1
        assert admin_orders[0]["user_id"] == 1001 and admin_orders[0]["username"] == "buyer"
        assert len(client.get("/api/orders/my", headers=auth(BUYER)).json()) == 1
        assert client.get("/api/orders/my", headers=auth(ADMIN)).json() == []


def test_dev_mode_falls_back_when_init_data_is_invalid(app_client):
    _app, client, _sent = app_client
    response = client.get("/api/bootstrap", headers={"X-Telegram-Init-Data": "garbage"})
    assert response.status_code == 200
    assert response.json()["me"]["dev"] is True


# --------------------------------------------------------------------------- #
# Admin CRUD
# --------------------------------------------------------------------------- #
def test_admin_product_crud_and_duplicate(app_client):
    _app, client, _sent = app_client
    headers = auth(ADMIN)

    listed = client.get("/api/admin/products", headers=headers).json()
    assert len(listed) == 8
    assert listed[5]["wholesale_price_raw"] is None and listed[5]["wholesale_price"] == 968

    payload = {
        "title": "Тестовый товар",
        "category_id": 1,
        "price": 1000,
        "wholesale_price": None,
        "tagline": "Кратко",
        "description": "Описание",
        "image_url": "",
        "in_stock": True,
        "popular": 55,
    }
    created = client.post("/api/admin/products", headers=headers, json=payload)
    assert created.status_code == 201, created.text
    product = created.json()
    assert product["wholesale_price"] == 750 and product["wholesale_price_raw"] is None
    assert product["category_slug"] == "category-1" and product["category_title"] == "Категория 1"
    assert len(client.get("/api/products").json()) == 9

    update = {**payload, "title": "Обновлённый товар", "price": 2000, "wholesale_price": 1500, "in_stock": False, "category_id": 2}
    updated = client.put(f"/api/admin/products/{product['id']}", headers=headers, json=update)
    assert updated.status_code == 200
    assert updated.json()["title"] == "Обновлённый товар"
    assert updated.json()["wholesale_price"] == 1500 and updated.json()["wholesale_price_raw"] == 1500
    assert updated.json()["in_stock"] is False and updated.json()["category_id"] == 2

    assert client.put("/api/admin/products/999", headers=headers, json=update).status_code == 404
    assert (
        client.put(f"/api/admin/products/{product['id']}", headers=headers, json={**update, "category_id": 999}).status_code
        == 400
    )
    assert (
        client.post("/api/admin/products", headers=headers, json={**payload, "image_url": "javascript:alert(1)"}).status_code
        == 422
    )

    duplicate = client.post(f"/api/admin/products/{product['id']}/duplicate", headers=headers)
    assert duplicate.status_code == 201
    assert duplicate.json()["title"] == "Обновлённый товар (копия)"

    assert client.delete(f"/api/admin/products/{duplicate.json()['id']}", headers=headers).json() == {"ok": True}
    assert client.delete(f"/api/admin/products/{product['id']}", headers=headers).json() == {"ok": True}
    assert client.delete(f"/api/admin/products/{product['id']}", headers=headers).status_code == 404
    assert len(client.get("/api/products").json()) == 8


def test_admin_categories_crud(app_client):
    _app, client, _sent = app_client
    headers = auth(ADMIN)

    created = client.post(
        "/api/admin/categories",
        headers=headers,
        json={"title": "Новая категория", "slug": "", "icon": "star", "sort_order": 5, "is_active": True},
    )
    assert created.status_code == 201, created.text
    category = created.json()
    assert category["slug"].startswith("category-") and category["product_count"] == 0

    duplicate_slug = client.post(
        "/api/admin/categories",
        headers=headers,
        json={"title": "Дубль", "slug": category["slug"], "icon": "box", "sort_order": 6, "is_active": True},
    )
    assert duplicate_slug.status_code == 400
    assert (
        client.post(
            "/api/admin/categories",
            headers=headers,
            json={"title": "Плохой slug", "slug": "Плохой slug!", "icon": "box", "sort_order": 6, "is_active": True},
        ).status_code
        == 422
    )

    updated = client.put(
        f"/api/admin/categories/{category['id']}",
        headers=headers,
        json={"title": "Переименована", "slug": "renamed-cat", "icon": "gift", "sort_order": 7, "is_active": False},
    )
    assert updated.status_code == 200
    assert updated.json()["title"] == "Переименована" and updated.json()["is_active"] is False
    assert "renamed-cat" not in [c["slug"] for c in client.get("/api/bootstrap").json()["categories"]]

    # Category with products cannot be deleted.
    blocked = client.delete("/api/admin/categories/1", headers=headers)
    assert blocked.status_code == 400

    assert client.delete(f"/api/admin/categories/{category['id']}", headers=headers).json() == {"ok": True}
    assert client.delete(f"/api/admin/categories/{category['id']}", headers=headers).status_code == 404


def test_admin_settings_update_and_public_bootstrap(app_client):
    _app, client, _sent = app_client
    headers = auth(ADMIN)
    settings = client.get("/api/admin/settings", headers=headers).json()
    settings["brand"]["name"] = "Мой Магазин"
    settings["brand"]["logo_text"] = "мм"
    settings["contacts"]["manager"] = "@my_manager"
    settings["promo"] = {"active": True, "code": "sale20", "percent": 20}
    settings["wholesale"] = {"min_total": 3000, "fallback_percent": 50}

    response = client.put("/api/admin/settings", headers=headers, json=settings)
    assert response.status_code == 200, response.text
    saved = response.json()
    assert saved["brand"]["name"] == "Мой Магазин" and saved["brand"]["logo_text"] == "ММ"
    assert saved["contacts"]["manager"] == "my_manager"
    assert saved["promo"] == {"active": True, "code": "SALE20", "percent": 20}
    assert saved["wholesale"] == {"min_total": 3000, "fallback_percent": 50}

    boot = client.get("/api/bootstrap").json()
    assert boot["settings"]["brand"]["name"] == "Мой Магазин"
    products = {p["id"]: p for p in client.get("/api/products").json()}
    assert products[6]["wholesale_price"] == 645 and products[6]["wholesale_is_fallback"] is True
    assert products[1]["wholesale_price"] == 740

    invalid = {**settings, "contacts": {**settings["contacts"], "manager": "плохой ник!"}}
    assert client.put("/api/admin/settings", headers=headers, json=invalid).status_code == 422
    invalid_promo = {**settings, "promo": {"active": True, "code": "ab", "percent": 10}}
    assert client.put("/api/admin/settings", headers=headers, json=invalid_promo).status_code == 422
    invalid_percent = {**settings, "promo": {"active": True, "code": "ABCD", "percent": 95}}
    assert client.put("/api/admin/settings", headers=headers, json=invalid_percent).status_code == 422


def test_image_upload_and_limits(app_client):
    _app, client, _sent = app_client
    headers = auth(ADMIN)
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 128
    response = client.post(
        "/api/admin/upload",
        headers=headers,
        files={"file": ("photo.png", png, "image/png")},
    )
    assert response.status_code == 200, response.text
    url = response.json()["url"]
    assert url.startswith("/uploads/") and url.endswith(".png")
    served = client.get(url)
    assert served.status_code == 200 and served.content == png

    assert (
        client.post(
            "/api/admin/upload",
            headers=headers,
            files={"file": ("notes.txt", b"hello", "text/plain")},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/admin/upload",
            headers=headers,
            files={"file": ("fake.png", b"not a png", "image/png")},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/admin/upload",
            headers=headers,
            files={"file": ("empty.png", b"", "image/png")},
        ).status_code
        == 400
    )
    big = b"\x89PNG\r\n\x1a\n" + b"x" * (1024 * 1024 + 10)
    assert (
        client.post(
            "/api/admin/upload",
            headers=headers,
            files={"file": ("big.png", big, "image/png")},
        ).status_code
        == 413
    )


def test_admin_overview_orders_status_export_reset(app_client):
    _app, client, _sent = app_client
    headers = auth(ADMIN)

    first = client.post("/api/orders", headers=auth(ADMIN), json=order_payload(promo_code="DEMO10")).json()
    second = client.post(
        "/api/orders",
        headers=auth(BUYER),
        json=order_payload(mode="wholesale", items=[{"product_id": 1, "qty": 7}], customer_name="Оптовик", contact="@opt"),
    ).json()
    assert first["total"] == 1782 and second["total"] == 5180

    overview = client.get("/api/admin/overview", headers=headers).json()
    assert overview["products_total"] == 8
    assert overview["products_in_stock"] == 7 and overview["products_out_of_stock"] == 1
    assert overview["orders_total"] == 2 and overview["orders_new"] == 2
    assert overview["orders_revenue"] == 1782 + 5180
    assert len(overview["latest_orders"]) == 2

    retail_only = client.get("/api/admin/orders?mode=retail", headers=headers).json()
    assert len(retail_only) == 1 and retail_only[0]["id"] == first["id"]

    patched = client.patch(f"/api/admin/orders/{first['id']}/status", headers=headers, json={"status": "done"})
    assert patched.status_code == 200 and patched.json()["status"] == "done"
    assert (
        client.patch(f"/api/admin/orders/{first['id']}/status", headers=headers, json={"status": "shipped"}).status_code
        == 422
    )
    assert (
        client.patch("/api/admin/orders/999/status", headers=headers, json={"status": "done"}).status_code
        == 404
    )
    cancelled = client.patch(f"/api/admin/orders/{second['id']}/status", headers=headers, json={"status": "cancelled"})
    assert cancelled.status_code == 200
    overview = client.get("/api/admin/overview", headers=headers).json()
    assert overview["orders_new"] == 0 and overview["orders_revenue"] == 1782
    assert overview["orders_by_status"] == {"done": 1, "cancelled": 1}

    export = client.get("/api/admin/export", headers=headers)
    assert export.status_code == 200
    assert "attachment" in export.headers["content-disposition"]
    exported = export.json()
    assert exported["settings"]["brand"]["name"] == "YOUR SHOP"
    assert len(exported["categories"]) == 4 and len(exported["products"]) == 8
    assert exported["products"][0]["title"] == "Товар 01" and exported["products"][0]["wholesale_price"] == 740
    assert "exported_at" in exported

    # Mutate catalog + settings, then reset and verify orders are kept.
    created = client.post(
        "/api/admin/products",
        headers=headers,
        json={
            "title": "Временный товар",
            "category_id": 1,
            "price": 100,
            "wholesale_price": 80,
            "tagline": "",
            "description": "",
            "image_url": "",
            "in_stock": True,
            "popular": 10,
        },
    )
    assert created.status_code == 201
    settings = client.get("/api/admin/settings", headers=headers).json()
    settings["brand"]["name"] = "Изменённый"
    assert client.put("/api/admin/settings", headers=headers, json=settings).status_code == 200

    reset = client.post("/api/admin/reset-demo", headers=headers)
    assert reset.status_code == 200 and reset.json() == {"ok": True}
    assert client.get("/api/bootstrap").json()["settings"]["brand"]["name"] == "YOUR SHOP"
    assert len(client.get("/api/products").json()) == 8
    assert len(client.get("/api/admin/orders", headers=headers).json()) == 2
