"""Sliding-window rate limit per client IP."""
import time


class RateLimiter:
    def __init__(self, max_requests, window_seconds, clock=time.time):
        self.max_requests = max_requests
        self.window = window_seconds
        self._clock = clock
        self._hits = {}  # ip -> timestamps of requests inside the current window

    def check(self, ip):
        """Record a request from ip. Returns (allowed, retry_after_seconds)."""
        now = self._clock()
        hits = [t for t in self._hits.get(ip, []) if t > now - self.window]
        if len(hits) >= self.max_requests:
            self._hits[ip] = hits
            return False, int(hits[0] + self.window - now) + 1
        hits.append(now)
        self._hits[ip] = hits
        # Evict IPs with no recent activity so memory stays bounded.
        if len(self._hits) > 10000:
            for key in [k for k, v in self._hits.items() if not v or v[-1] < now - self.window]:
                del self._hits[key]
        return True, 0
