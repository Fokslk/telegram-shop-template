# Правила разработки шаблона магазина (Telegram Mini App)

Проект — белая метка магазина для Telegram Mini App: витрина на Vite + vanilla JS
и собственный бэкенд на FastAPI + SQLAlchemy. Бренд, контакты, промокод, категории
и товары — плейсхолдеры (`YOUR SHOP`, `DEMO10`, «Товар 01» …), их меняют в админ-панели.

## Структура

- `index.html`, `vite.config.js` — оболочка Mini App и dev-прокси `/api`, `/uploads` → `127.0.0.1:8000`.
- `src/main.js` — точка входа: загрузка Telegram SDK, boot, роутинг по `state.view`, модалки, тосты, делегирование событий.
- `src/store.js` — состояние, корзины (розница/опт), промокод, итоги, фильтры, `localStorage`.
- `src/render.js` — HTML-шаблоны всех экранов и модалок (только с экранированием `escapeHtml` / `escapeAttr`).
- `src/api.js`, `src/telegram.js`, `src/ui.js`, `src/icons.js` — API-клиент, Telegram WebApp, утилиты, иконки.
- `src/motion.js`, `src/three-scenes.js` — Lenis + GSAP/ScrollTrigger, Motion, Anime.js-счётчики, Three.js-фон героя.
- `src/style.css` — тёмная тема: `#070708`, лайм `#c6f94d`, фиолетовый `#9a8cff`, Unbounded + Manrope.
- `backend/app/` — FastAPI: `main.py`, `config.py`, `auth.py`, `models.py`, `schemas.py`, `services.py`, `seed.py`, `notifications.py`, `bot.py`, `routers/{public,orders,admin}.py`.
- `backend/tests/test_api.py` — pytest-тесты API (14 тестов).

## Команды

- Бэкенд-тесты (из `backend`): `python -m pytest -q` (в этом окружении `& ".\.venv\Scripts\python.exe" -m pytest -q`).
- Бэкенд dev: `python -m uvicorn app.main:app --reload --port 8000` (из `backend`).
- Бот: `python -m app.bot` (из `backend`, нужен `BOT_TOKEN`).
- Фронтенд: `npm run dev` (порт 5173, прокси на 8000) и `npm run build` (сборка в `dist/`, её раздаёт FastAPI).
- Перед завершением задачи — обязательно `npm run build` и `pytest`.

## Стек и правила фронтенда

- **Vite + vanilla JS** без React.
- **Lenis** синхронизирован с `ScrollTrigger.update` и `gsap.ticker.add(t => lenis.raf(t * 1000))`.
- **GSAP + ScrollTrigger** — scroll-анимации героя (через `gsap.context`, очищается при смене экрана).
- **Motion** (`animate`, `inView`) — появление карточек, модалки, тосты.
- **Three.js** — фон героя: динамический `import('./three-scenes.js')`, pixelRatio ≤ 2, пауза вне вьюпорта/в скрытой вкладке, упрощение на мобильных.
- **Anime.js** — счётчики `[data-count]`.
- `prefers-reduced-motion` отключает Lenis, тяжёлые анимации и Three.js-сцену.
- Адаптив от 360px: нижняя навигация на мобильных, inline-панель на ≥ 860px; видимый `:focus-visible`, семантика, aria-атрибуты.
- Все подписи и данные с сервера вставляются в HTML только через `escapeHtml`/`escapeAttr` из `src/ui.js`.
- Не менять стек на «похожие» библиотеки и не имитировать 3D видео/гифками.

## Бэкенд

- Цены, скидка по промокоду, минимальная сумма опта и наличие проверяются на сервере в `services.create_order`; клиент лишь отображает расчёт.
- Авторизация: `X-Telegram-Init-Data` (HMAC-SHA256 с ключом `WebAppData` + `BOT_TOKEN`), админ — Telegram ID из `ADMIN_IDS`.
- В dev-режиме (`DEV_MODE=true`) при отсутствии initData используется демо-пользователь; в production обязательно `DEV_MODE=false`.
- Новые таблицы/поля создаются через `Base.metadata.create_all` при старте; Alembic не подключён.
- Загруженные изображения: только JPG/PNG/WebP/GIF с проверкой сигнатуры, лимит `MAX_UPLOAD_MB`, хранение в `UPLOAD_DIR`.
- Уведомления админам о заказах — через `app.state.notifier` (BackgroundTasks, Bot API); без `BOT_TOKEN`/`ADMIN_IDS` — no-op.
- Не коммитить `backend/.env`, `backend/data`, `backend/uploads`.

## Тон и визуал

Тёмный фон `#070708`, крупная типографика Unbounded, тело Manrope, акценты лаймовый `#c6f94d`
и фиолетовый `#9a8cff`, стеклянные панели, зерно, аккуратные отступы. Новые блоки должны
выглядеть частью шаблона; плейсхолдеры — нейтральные (`YOUR SHOP`, «Товар 01», `DEMO10`).
