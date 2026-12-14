from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    database_url: str = "sqlite:///./briefready.db"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    session_cookie_name: str = "briefready_session"
    csrf_cookie_name: str = "briefready_csrf"
    cookie_secure: bool = False
    session_hours: int = 24
    remember_session_days: int = 30
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://127.0.0.1:8000/api/integrations/google/callback"
    github_client_id: str = ""
    github_client_secret: str = ""
    github_callback_url: str = "http://127.0.0.1:8000/api/integrations/github/callback"
    github_webhook_secret: str = ""
    jira_client_id: str = ""
    jira_client_secret: str = ""
    jira_callback_url: str = "http://127.0.0.1:8000/api/integrations/jira/callback"
    jira_webhook_secret: str = ""
    openai_api_key: str = ""
    secret_key: str = ""
    backend_url: str = "http://127.0.0.1:8000"
    frontend_app_url: str = "http://localhost:5173"
    frontend_url: str = ""
    oauth_token_encryption_key: str = ""

    # Configurable SMTP email delivery for password recovery
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False

    # Optional Resend HTTP API delivery (recommended on hosts like Render that block outbound SMTP)
    resend_api_key: str = ""
    resend_from_email: str = ""

    # Runtime environment. Anything other than "development"/"dev"/"local"/"test" is treated as production.
    app_env: str = "development"
    # DEVELOPMENT ONLY: when SMTP is not configured, return OTP codes in API responses so the flow can be
    # exercised locally. Ignored (always off) whenever APP_ENV is production-like.
    dev_otp_preview: bool = False
    # Pad forgot-password responses to a minimum duration so response timing does not reveal whether an
    # email was actually sent (account-enumeration hardening).
    forgot_password_min_response_ms: int = 1200

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def is_gemini_configured(self) -> bool:
        key = self.gemini_api_key.strip()
        return bool(key) and key.lower() not in {"your_key_here", "your_api_key_here", "placeholder", "none"}

    @property
    def is_google_oauth_configured(self) -> bool:
        cid = self.google_client_id.strip()
        csec = self.google_client_secret.strip()
        placeholders = {"your_google_client_id", "your_google_client_secret", "placeholder", "none"}
        return bool(cid and csec) and cid.lower() not in placeholders and csec.lower() not in placeholders

    @property
    def is_github_oauth_configured(self) -> bool:
        cid = self.github_client_id.strip()
        csec = self.github_client_secret.strip()
        placeholders = {"your_github_client_id", "your_github_client_secret", "placeholder", "none"}
        return bool(cid and csec) and cid.lower() not in placeholders and csec.lower() not in placeholders

    @property
    def is_jira_oauth_configured(self) -> bool:
        cid = self.jira_client_id.strip()
        csec = self.jira_client_secret.strip()
        placeholders = {"your_jira_client_id", "your_jira_client_secret", "placeholder", "none"}
        return bool(cid and csec) and cid.lower() not in placeholders and csec.lower() not in placeholders

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def effective_frontend_url(self) -> str:
        raw = (self.frontend_url or self.frontend_app_url or "http://localhost:5173").strip()
        return raw.rstrip("/")

    @property
    def is_production(self) -> bool:
        return self.app_env.strip().lower() not in {"development", "dev", "local", "test", "testing"}

    @property
    def dev_otp_preview_enabled(self) -> bool:
        """OTP previews are only ever allowed outside production AND when explicitly enabled."""
        return bool(self.dev_otp_preview) and not self.is_production

    @property
    def otp_pepper(self) -> bytes:
        """Server-side secret mixed into OTP hashes so a leaked database cannot be brute-forced offline."""
        raw = (self.secret_key or "").strip()
        if not raw or raw.lower() in {"replace_with_random_secret_key", "placeholder", "none"}:
            raw = (self.oauth_token_encryption_key or "").strip() or f"briefready-local-otp-pepper::{self.database_url}"
        return raw.encode("utf-8")

    @property
    def is_smtp_configured(self) -> bool:
        host = self.smtp_host.strip()
        placeholders = {"your_smtp_host", "smtp.example.com", "placeholder", "none"}
        return bool(host) and host.lower() not in placeholders

    @property
    def is_resend_configured(self) -> bool:
        key = self.resend_api_key.strip()
        return bool(key) and key.lower() not in {"your_resend_api_key", "placeholder", "none"}


@lru_cache
def get_settings() -> Settings:
    return Settings()
