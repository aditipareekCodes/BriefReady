"""BriefReady FastAPI Backend Package."""
import os

# Ensure pure-Python SQLAlchemy fallback when Cython .pyd extensions are blocked by OS policy
os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")
