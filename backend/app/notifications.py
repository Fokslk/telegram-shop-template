"""Telegram notifications for new orders."""
from __future__ import annotations

import logging

import httpx

from .config import Config

logger = logging.getLogger("shop.notifications")


async def notify_admins(cfg: Config, text: str) -> None:
    """Send the order text to every admin chat via Telegram Bot API.

    Silently does nothing when BOT_TOKEN or ADMIN_IDS is not configured, so local
    development and tests never fail because of Telegram.
    """
    if not cfg.bot_token or not cfg.admin_ids:
        return
    url = f"https://api.telegram.org/bot{cfg.bot_token}/sendMessage"
    message = text[:4096]
    async with httpx.AsyncClient(timeout=10) as client:
        for chat_id in sorted(cfg.admin_ids):
            try:
                response = await client.post(
                    url,
                    json={
                        "chat_id": chat_id,
                        "text": message,
                        "disable_web_page_preview": True,
                    },
                )
                if response.status_code >= 400:
                    logger.warning(
                        "Telegram sendMessage failed for chat %s: HTTP %s",
                        chat_id,
                        response.status_code,
                    )
            except Exception as exc:  # noqa: BLE001 - never leak token in logs
                logger.warning(
                    "Telegram sendMessage failed for chat %s: %s",
                    chat_id,
                    type(exc).__name__,
                )
