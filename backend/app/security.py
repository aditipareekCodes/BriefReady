import base64
import hashlib
import hmac
import re
import secrets
import string
from typing import Optional

from cryptography.fernet import Fernet, InvalidToken

from .config import get_settings


def generate_secure_token() -> str:
    """Generate a 256-bit cryptographically random URL-safe token."""
    return secrets.token_urlsafe(32)


def generate_access_code(length: int = 6) -> str:
    """Generate a human-friendly 6-character uppercase access code (excluding ambiguous chars)."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(length))


def generate_otp_code(length: int = 6) -> str:
    """Generate a cryptographically secure numeric OTP (uniform over 000000-999999 for length 6)."""
    return "".join(secrets.choice(string.digits) for _ in range(length))


def generate_otp_salt() -> str:
    """Per-challenge random salt (128-bit, hex)."""
    return secrets.token_hex(16)


def hash_otp(code: str, salt: str, pepper: bytes) -> str:
    """
    Keyed + salted OTP digest: HMAC-SHA256(pepper, salt || code).
    The server-side pepper means a stolen database alone cannot brute-force the 10^6 code space.
    """
    normalized = re.sub(r"\s+", "", code or "")
    return hmac.new(pepper, f"{salt}:{normalized}".encode("utf-8"), hashlib.sha256).hexdigest()


def verify_otp_hash(code: str, salt: str, pepper: bytes, expected_hash: str) -> bool:
    return hmac.compare_digest(hash_otp(code, salt, pepper), expected_hash)


def hash_secret(value: str) -> str:
    """SHA-256 hex digest for secure token/access-code/OTP storage."""
    return hashlib.sha256(value.strip().encode("utf-8")).hexdigest()


def verify_secret(raw_value: str, expected_hash: str) -> bool:
    """Constant-time comparison against stored SHA-256 digest."""
    computed = hash_secret(raw_value)
    return hmac.compare_digest(computed, expected_hash)


def hash_password(password: str) -> str:
    """Hash a password using scrypt with a random 16-byte cryptographic salt."""
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=16384,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored scrypt$<salt>$<hash> string in constant time."""
    try:
        scheme, salt_hex, hash_hex = stored_hash.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except (ValueError, TypeError):
        return False

    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=16384,
        r=8,
        p=1,
        dklen=len(expected),
    )
    return hmac.compare_digest(derived, expected)


def _get_fernet(key_override: Optional[str] = None) -> Fernet:
    """
    Build a symmetric Fernet cipher for encrypting OAuth access/refresh tokens at rest.
    Accepts either a valid 44-char URL-safe base64 Fernet key or hashes a passphrase into a 32-byte key.
    """
    raw_key = (key_override or get_settings().oauth_token_encryption_key or "").strip()
    if not raw_key or raw_key in {"replace_with_generated_fernet_key", "placeholder"}:
        # Local development fallback derived from process secret material (never logged)
        raw_key = f"briefready-local-dev-key::{get_settings().database_url}"
    try:
        candidate = raw_key.encode("utf-8")
        Fernet(candidate)
        return Fernet(candidate)
    except Exception:
        digest = hashlib.sha256(raw_key.encode("utf-8")).digest()
        return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(plaintext: str, key_override: Optional[str] = None) -> str:
    """Encrypt sensitive token strings before writing to persistent storage."""
    if not plaintext:
        return ""
    return _get_fernet(key_override).encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str, key_override: Optional[str] = None) -> str:
    """Decrypt previously encrypted token strings."""
    if not ciphertext:
        return ""
    try:
        return _get_fernet(key_override).decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Unable to decrypt stored OAuth token. Check OAUTH_TOKEN_ENCRYPTION_KEY.") from exc


_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_PROMPT_INJECTION_MARKERS = (
    "<<<UNTRUSTED_CLIENT_TEXT>>>",
    "<<<END_UNTRUSTED_CLIENT_TEXT>>>",
)


def sanitize_untrusted_text(text: str, max_len: int = 50000) -> str:
    """
    Strip control characters and neutralize boundary escape attempts from client-supplied text.
    """
    cleaned = _CONTROL_CHARS_RE.sub("", text or "")
    for marker in _PROMPT_INJECTION_MARKERS:
        cleaned = cleaned.replace(marker, "[marker]")
    return cleaned.strip()[:max_len]


def wrap_untrusted_prompt_block(label: str, text: str, max_len: int = 20000) -> str:
    """
    Safely fence untrusted text inside explicit delimiters for LLM analysis prompts.
    """
    safe_text = sanitize_untrusted_text(text, max_len=max_len)
    return (
        f"{label}:\n"
        f"<<<UNTRUSTED_CLIENT_TEXT>>>\n"
        f"{safe_text}\n"
        f"<<<END_UNTRUSTED_CLIENT_TEXT>>>"
    )


def validate_data_url_image(data_url: Optional[str], max_bytes: int = 1_500_000) -> Optional[str]:
    """Validate optional profile image URL or base64 data URI strictly."""
    if not data_url:
        return None
    trimmed = data_url.strip()
    if trimmed.startswith(("https://", "http://")):
        return trimmed[:500]
    match = re.match(r"^data:image/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$", trimmed, re.IGNORECASE)
    if not match:
        raise ValueError("Profile photo must be an https URL or valid PNG/JPEG/WEBP/GIF image upload.")
    raw = base64.b64decode(match.group(2), validate=True)
    if len(raw) > max_bytes:
        raise ValueError("Uploaded image exceeds the 1.5 MB size limit.")
    return trimmed
