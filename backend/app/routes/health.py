from datetime import datetime, timezone
from fastapi import APIRouter
from ..config import get_settings
from ..schemas import BackendHealthResponse

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=BackendHealthResponse)
def get_health() -> BackendHealthResponse:
    settings = get_settings()
    gemini_ok = settings.is_gemini_configured
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    return BackendHealthResponse(
        connected=True,
        gemini_configured=gemini_ok,
        active_mode="gemini" if gemini_ok else "demo",
        model_name=settings.gemini_model if gemini_ok else "demo-deterministic-v1",
        last_checked_at=now,
        message=(
            f"Connected to FastAPI + SQLite. Google Gemini ({settings.gemini_model}) is active."
            if gemini_ok
            else "Connected to FastAPI + SQLite in Demo Mode. Set GEMINI_API_KEY in backend/.env to enable live Gemini extraction."
        ),
    )
