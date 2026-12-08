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
ai_analysis_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=60)
memory_mutation_limiter = SlidingWindowRateLimiter(max_requests=40, window_seconds=60)
google_oauth_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=60)
meeting_mutation_limiter = SlidingWindowRateLimiter(max_requests=30, window_seconds=60)


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
