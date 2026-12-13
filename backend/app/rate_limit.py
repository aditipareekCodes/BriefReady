import time
from collections import defaultdict, deque
from threading import Lock
from fastapi import Request

from .exceptions import RateLimitError


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter for client portal endpoints."""

    def __init__(self, max_requests: int = 20, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                raise RateLimitError(
                    f"Rate limit exceeded ({self.max_requests} requests per {self.window_seconds}s). Please wait before retrying."
                )
            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


portal_read_limiter = SlidingWindowRateLimiter(max_requests=40, window_seconds=60)
portal_auth_limiter = SlidingWindowRateLimiter(max_requests=15, window_seconds=60)
portal_submit_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60)
auth_limiter = SlidingWindowRateLimiter(max_requests=25, window_seconds=60)
password_reset_limiter = SlidingWindowRateLimiter(max_requests=5, window_seconds=300)
otp_verify_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=300)
ai_analysis_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=60)
memory_mutation_limiter = SlidingWindowRateLimiter(max_requests=40, window_seconds=60)
google_oauth_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=60)
meeting_mutation_limiter = SlidingWindowRateLimiter(max_requests=30, window_seconds=60)
# Live meeting capture streams a small batch of phrases every few seconds while a meeting is running.
meeting_live_limiter = SlidingWindowRateLimiter(max_requests=120, window_seconds=60)


def get_client_ip(request: Request) -> str:
    """
    Peer address used for rate limiting and audit logs.

    X-Forwarded-For is deliberately NOT read here: any client can send that header, so trusting it would
    let a caller pick a fresh "IP" per request and bypass every rate limit (login, OTP, portal access code).
    When BriefReady runs behind a reverse proxy, uvicorn's proxy-headers support (enabled by default,
    trusted proxies set with --forwarded-allow-ips / FORWARDED_ALLOW_IPS) already rewrites request.client
    with the real client address, and only for requests that actually come from a trusted proxy.
    """
    return request.client.host if request.client else "unknown"
