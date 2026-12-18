"""FastAPI application: API + static Mini App hosting."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import Config
from .database import Base, make_engine, make_sessionmaker
from .notifications import notify_admins
from .routers import admin, orders, public
from .seed import seed_if_empty

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def create_app(cfg: Config | None = None) -> FastAPI:
    cfg = cfg or Config.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = make_engine(cfg.database_url)
        app.state.engine = engine
        app.state.sessionmaker = make_sessionmaker(engine)
        Base.metadata.create_all(engine)
        cfg.upload_dir.mkdir(parents=True, exist_ok=True)
        with app.state.sessionmaker() as db:
            seed_if_empty(db)
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(
        title="Telegram Shop Template API",
        description="White-label Telegram Mini App shop: catalog, retail/wholesale carts, orders and admin API.",
        version="1.0.0",
        lifespan=lifespan,
    )
    app.state.cfg = cfg
    app.state.notifier = notify_admins

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.cors_origins),
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(public.router, prefix="/api")
    app.include_router(orders.router, prefix="/api")
    app.include_router(admin.router, prefix="/api")

    app.mount(
        "/uploads",
        StaticFiles(directory=str(cfg.upload_dir), check_dir=False),
        name="uploads",
    )

    assets_dir = cfg.frontend_dist / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa_fallback(full_path: str) -> Any:
        if full_path in {"api", "uploads", "assets"} or full_path.startswith(
            ("api/", "uploads/", "assets/")
        ):
            raise HTTPException(status_code=404, detail="Not found")
        index = cfg.frontend_dist / "index.html"
        if index.is_file():
            return FileResponse(index)
        return JSONResponse(
            content={
                "message": "Frontend не собран. Выполните `npm run build` в корне проекта.",
                "docs": "/docs",
            }
        )

    return app


app = create_app()
