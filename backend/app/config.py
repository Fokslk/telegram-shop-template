"""Template configuration. All values can be overridden with environment variables."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _as_bool(value: str | None, default: bool) -> bool:
    if value is None or value == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _as_int(value: str | None, default: int) -> int:
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return default


def _as_id_set(value: str | None) -> set[int]:
    result: set[int] = set()
    for part in (value or "").replace(" ", "").split(","):
        if part.lstrip("-").isdigit():
            result.add(int(part))
    return result


@dataclass
class Config:
    database_url: str = "sqlite:///./data/shop.db"
    bot_token: str = ""
    webapp_url: str = "http://localhost:5173"
    admin_ids: set[int] = field(default_factory=set)

    # Local development: when Telegram initData is missing/invalid, a demo user is used.
    dev_mode: bool = True
    dev_user_id: int = 1
    dev_user_name: str = "Demo"
    dev_user_username: str = "demo_user"
    dev_admin: bool = True

    upload_dir: Path = field(default_factory=lambda: BASE_DIR / "uploads")
    frontend_dist: Path = field(default_factory=lambda: BASE_DIR.parent / "dist")
    max_upload_mb: int = 5
    init_data_max_age: int = 86400
    cors_origins: tuple[str, ...] = ("*",)

    @classmethod
    def from_env(cls) -> "Config":
        origins = tuple(
            o.strip()
            for o in os.getenv("CORS_ORIGINS", "*").split(",")
            if o.strip()
        ) or ("*",)
        return cls(
            database_url=os.getenv("DATABASE_URL", "sqlite:///./data/shop.db"),
            bot_token=os.getenv("BOT_TOKEN", "").strip(),
            webapp_url=os.getenv("WEBAPP_URL", "http://localhost:5173").strip(),
            admin_ids=_as_id_set(os.getenv("ADMIN_IDS", "")),
            dev_mode=_as_bool(os.getenv("DEV_MODE"), True),
            dev_user_id=_as_int(os.getenv("DEV_USER_ID"), 1),
            dev_user_name=os.getenv("DEV_USER_NAME", "Demo"),
            dev_user_username=os.getenv("DEV_USER_USERNAME", "demo_user"),
            dev_admin=_as_bool(os.getenv("DEV_ADMIN"), True),
            upload_dir=Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads"))),
            frontend_dist=Path(
                os.getenv("FRONTEND_DIST", str(BASE_DIR.parent / "dist"))
            ),
            max_upload_mb=_as_int(os.getenv("MAX_UPLOAD_MB"), 5),
            init_data_max_age=_as_int(os.getenv("INIT_DATA_MAX_AGE"), 86400),
            cors_origins=origins,
        )
