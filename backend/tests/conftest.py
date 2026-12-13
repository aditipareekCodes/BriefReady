import os
import tempfile

# The app's startup hook (init_db: create_all + additive column migration) runs whenever a test opens
# `TestClient(app)`, and it uses the module-level engine built from DATABASE_URL. Without this override that
# engine is backend/.env's database (the real briefready.db), so every test run would migrate it. Point it at a
# throwaway file before any app module is imported; tests still use their own per-test databases for requests.
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(
    tempfile.mkdtemp(prefix="briefready-tests-"), "startup.db"
).replace("\\", "/")

os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")
# Tests must never wait on the anti-enumeration response padding.
os.environ["FORGOT_PASSWORD_MIN_RESPONSE_MS"] = "0"
# Tests must never use a production-like environment or dev previews unless a test opts in explicitly.
os.environ["APP_ENV"] = "test"
os.environ["DEV_OTP_PREVIEW"] = "false"

from unittest.mock import patch  # noqa: E402

import pytest  # noqa: E402

from app.config import Settings  # noqa: E402


@pytest.fixture(autouse=True)
def _never_send_real_email():
    """
    backend/.env may contain real SMTP credentials. Unless a test patches email settings itself (inner
    patches take precedence), email delivery is disabled so the suite can never send real mail.
    """
    with patch("app.services.email_service.get_settings", return_value=Settings(_env_file=None, smtp_host="")):
        yield
