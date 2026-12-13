from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .database import init_db
from .exceptions import BriefReadyError, briefready_exception_handler
from .routes.agreements_scope import router as agreements_scope_router
from .routes.analysis import router as analysis_router
from .routes.auth import router as auth_router
from .routes.blueprint import router as blueprint_router
from .routes.briefs import router as briefs_router
from .routes.clarity_loop import router as clarity_loop_router
from .routes.github_integration import router as github_router
from .routes.google_meet import router as google_meet_router
from .routes.health import router as health_router
from .routes.intelligence import router as intelligence_router
from .routes.jira_integration import router as jira_router
from .routes.meetings import router as meetings_router
from .routes.memory import router as memory_router
from .routes.portal import router as portal_router
from .routes.voice import router as voice_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="BriefReady API",
        description="AI-powered project brief intelligence, evidence verification, and assumption debt backend.",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token", "Authorization"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    app.add_exception_handler(BriefReadyError, briefready_exception_handler)  # type: ignore[arg-type]

    app.include_router(health_router)
    app.include_router(auth_router)
    app.include_router(briefs_router)
    app.include_router(analysis_router)
    app.include_router(portal_router)
    app.include_router(clarity_loop_router)
    app.include_router(blueprint_router)
    app.include_router(voice_router)
    app.include_router(memory_router)
    app.include_router(meetings_router)
    app.include_router(google_meet_router)
    app.include_router(intelligence_router)
    app.include_router(github_router)
    app.include_router(agreements_scope_router)
    app.include_router(jira_router)
    return app


app = create_app()
