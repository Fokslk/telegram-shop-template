"""Telegram initData validation and request user resolution."""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import parse_qsl

from fastapi import Depends, Header, HTTPException, Request

from .config import Config


@dataclass
class CurrentUser:
    id: int
    first_name: str = ""
    last_name: str = ""
    username: str = ""
    is_admin: bool = False
    dev: bool = False

    @property
    def display_name(self) -> str:
        return (
            " ".join(part for part in (self.first_name, self.last_name) if part).strip()
            or self.username
            or f"ID {self.id}"
        )


def validate_init_data(
    init_data: str, bot_token: str, max_age: int | None = None
) -> dict[str, Any] | None:
    """Check Telegram WebApp initData signature. Returns parsed user dict or None."""
    if not init_data or not bot_token:
        return None
    try:
        pairs = dict(parse_qsl(init_data, keep_blank_values=True))
    except ValueError:
        return None
    received_hash = pairs.pop("hash", "")
    if not received_hash:
        return None
    data_check_string = "\n".join(f"{key}={pairs[key]}" for key in sorted(pairs))
    secret_key = hmac.new(b"WebAppData", bot_token.encode("utf-8"), hashlib.sha256).digest()
    computed = hmac.new(secret_key, data_check_string.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(computed, received_hash.lower()):
        return None
    if max_age and max_age > 0:
        try:
            auth_date = int(pairs.get("auth_date", "0"))
        except ValueError:
            return None
        if auth_date <= 0 or time.time() - auth_date > max_age:
            return None
    try:
        user = json.loads(pairs.get("user", "{}"))
    except (TypeError, ValueError):
        return None
    if not isinstance(user, dict) or not user.get("id"):
        return None
    return user


def resolve_user(init_data: str | None, cfg: Config) -> CurrentUser:
    user = validate_init_data(init_data or "", cfg.bot_token, cfg.init_data_max_age)
    if user:
        user_id = int(user["id"])
        return CurrentUser(
            id=user_id,
            first_name=str(user.get("first_name") or ""),
            last_name=str(user.get("last_name") or ""),
            username=str(user.get("username") or ""),
            is_admin=user_id in cfg.admin_ids,
        )
    if cfg.dev_mode:
        return CurrentUser(
            id=cfg.dev_user_id,
            first_name=cfg.dev_user_name,
            username=cfg.dev_user_username,
            is_admin=cfg.dev_admin or cfg.dev_user_id in cfg.admin_ids,
            dev=True,
        )
    raise HTTPException(status_code=401, detail="Откройте приложение через Telegram-бота")


def get_current_user(
    request: Request,
    x_telegram_init_data: str | None = Header(default=None, alias="X-Telegram-Init-Data"),
) -> CurrentUser:
    cfg: Config = request.app.state.cfg
    return resolve_user(x_telegram_init_data, cfg)


def get_admin_user(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if not user.is_admin:
        raise HTTPException(status_code=403, detail="Доступно только администратору магазина")
    return user
