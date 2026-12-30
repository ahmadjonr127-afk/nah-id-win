import time
from collections import defaultdict, deque

from fastapi import Request

from app.core.exceptions import AppError


class InMemoryRateLimiter:
    """Sliding-window rate limiter suitable for single-instance demos and tests."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        bucket = self._buckets[key]
        cutoff = now - window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= max_requests:
            raise AppError(
                code="RATE_LIMITED",
                message="Too many requests. Please try again later.",
                status_code=429,
                details={"retry_after_seconds": window_seconds},
            )
        bucket.append(now)

    def reset(self) -> None:
        self._buckets.clear()


rate_limiter = InMemoryRateLimiter()


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
