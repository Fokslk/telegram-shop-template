"""Telegram bot launcher: /start opens the Mini App, /id helps set ADMIN_IDS.

Run from the backend directory:  python -m app.bot
"""
from __future__ import annotations

import asyncio
import logging

from aiogram import Bot, Dispatcher, F
from aiogram.filters import Command, CommandStart
from aiogram.types import (
    BotCommand,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    Message,
    WebAppInfo,
)

from .config import Config

logger = logging.getLogger("shop.bot")


def _is_https(url: str) -> bool:
    return url.lower().startswith("https://")


def build_dispatcher(cfg: Config) -> Dispatcher:
    dp = Dispatcher()

    def webapp_keyboard() -> InlineKeyboardMarkup | None:
        if not _is_https(cfg.webapp_url):
            return None
        return InlineKeyboardMarkup(
            inline_keyboard=[
                [
                    InlineKeyboardButton(
                        text="Открыть магазин",
                        web_app=WebAppInfo(url=cfg.webapp_url),
                    )
                ]
            ]
        )

    @dp.message(CommandStart())
    async def cmd_start(message: Message) -> None:
        keyboard = webapp_keyboard()
        if keyboard is None:
            await message.answer(
                "Привет! Витрина открывается как Telegram Mini App. "
                "Укажите HTTPS-адрес в WEBAPP_URL и перезапустите бота."
            )
            return
        await message.answer(
            "Привет! Витрина магазина открывается в Mini App — нажмите кнопку ниже.",
            reply_markup=keyboard,
        )

    @dp.message(Command("help"))
    async def cmd_help(message: Message) -> None:
        await message.answer(
            "Доступные команды:\n"
            "/start — открыть витрину магазина\n"
            "/id — узнать свой chat_id (нужен для ADMIN_IDS)"
        )

    @dp.message(Command("id"))
    async def cmd_id(message: Message) -> None:
        await message.answer(f"Ваш chat_id: {message.from_user.id if message.from_user else 'неизвестен'}")

    @dp.message(F.web_app_data)
    async def legacy_webapp_data(message: Message) -> None:
        await message.answer(
            "Данные из Mini App получены. Заказы сохраняются на сервере автоматически."
        )

    return dp


async def run_bot() -> None:
    cfg = Config.from_env()
    if not cfg.bot_token:
        raise SystemExit("BOT_TOKEN не задан. Укажите токен в backend/.env")
    bot = Bot(token=cfg.bot_token)
    dp = build_dispatcher(cfg)
    try:
        await bot.set_my_commands(
            [
                BotCommand(command="start", description="Открыть витрину магазина"),
                BotCommand(command="help", description="Помощь"),
                BotCommand(command="id", description="Узнать chat_id"),
            ]
        )
        if _is_https(cfg.webapp_url):
            try:
                await bot.set_chat_menu_button(
                    menu_button=MenuButtonWebApp(
                        text="Открыть магазин",
                        web_app=WebAppInfo(url=cfg.webapp_url),
                    )
                )
            except Exception as exc:  # noqa: BLE001
                logger.warning("Не удалось установить кнопку меню: %s", type(exc).__name__)
        await dp.start_polling(bot)
    finally:
        await bot.session.close()


if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    try:
        asyncio.run(run_bot())
    except KeyboardInterrupt:
        pass
