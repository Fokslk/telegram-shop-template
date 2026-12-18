"""Shared FastAPI dependencies."""
from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from fastapi import Request
from sqlalchemy.orm import Session

from .config import Config


def get_cfg(request: Request) -> Config:
    return request.app.state.cfg


def get_db(request: Request) -> Iterator[Session]:
    db: Session = request.app.state.sessionmaker()
    try:
        yield db
    finally:
        db.close()


def get_notifier(request: Request) -> Any:
    return request.app.state.notifier
