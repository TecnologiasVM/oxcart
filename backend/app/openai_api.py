"""What the two modules that call OpenAI share: how a refusal is read, and the one-hour stop.

This module calls nothing. ``app.ask_service`` calls the embeddings route and ``app.answer_model`` the route that
writes an answer; both read a refusal the same way and both stop for an hour on the same two reasons.

**How a refusal is read** (``failure``). OpenAI answers a refused request with a status and a body
``{"error": {"message", "type", "code", "param"}}``. The status alone does not say enough: 429 is the status of
a rate limit (wait and it passes) and also of an account with no credit left or a spending limit reached
(waiting changes nothing). So the body's ``code`` and ``type`` are read first. The message is never read, kept
or logged: it can quote the key's first characters.

**The one-hour stop** (``Pause``). After "no credit" or "key refused" the next request would be refused the same
way, so none is made for an hour: no retry, and the next question does not pay the wait of a call that cannot
succeed. Kept in this process's memory, like every count here: a restart forgets it.
"""

from __future__ import annotations

import threading
import time
from typing import Any, Callable

# The codes of an account or a key that may not spend: no prepaid credit left, or a spending or usage limit
# reached (OpenAI's error codes guide, read 2026-12-04). ``insufficient_quota`` is the older code and is still
# the ``type`` of these errors.
NO_CREDIT_CODES = frozenset({
    "insufficient_quota", "credit_balance_exhausted", "billing_hard_limit_reached",
    "organization_spend_limit_exceeded", "project_spend_limit_exceeded", "api_key_spend_limit_exceeded",
    "organization_usage_limit_exceeded",
})
NO_CREDIT, KEY_REFUSED = "no_credit", "key_refused"
# After these, no call for PAUSE_SECONDS.
STOPPING = frozenset({NO_CREDIT, KEY_REFUSED})
PAUSE_SECONDS = 3600.0


def failure(status: int, body: Any) -> str:
    """The state of a request OpenAI refused, from its status and the JSON of its body (anything else: None).

    ``no_credit``           the account or the key may not spend (the codes above)
    ``key_refused``         the key is not accepted, or may not use this route or this model (401, 403, or the
                            code ``model_not_found``: a model the key has no access to answers that way)
    ``rate_limited``        429 for any other reason: too many requests, or asked to slow down
    ``model_unavailable``   a server error or an overloaded model (5xx)
    ``request_refused``     anything else: the request itself was not accepted
    """
    error = body.get("error") if isinstance(body, dict) else None
    error = error if isinstance(error, dict) else {}
    code, kind = str(error.get("code") or ""), str(error.get("type") or "")
    if code in NO_CREDIT_CODES or kind in NO_CREDIT_CODES:
        return NO_CREDIT
    if status in (401, 403) or code in ("invalid_api_key", "model_not_found"):
        return KEY_REFUSED
    if status == 429 or code in ("rate_limit_exceeded", "slow_down"):
        return "rate_limited"
    if status >= 500:
        return "model_unavailable"
    return "request_refused"


class Pause:
    """A stop of PAUSE_SECONDS, in memory. ``stop`` starts it; ``active`` says whether it still holds, and
    ``why`` what started it (while it holds)."""

    def __init__(self, seconds: float = PAUSE_SECONDS, now: Callable[[], float] = time.monotonic):
        self.seconds, self.now = seconds, now
        self._lock = threading.Lock()
        self._until = 0.0
        self._why = ""

    def stop(self, why: str) -> None:
        with self._lock:
            self._until, self._why = self.now() + self.seconds, why

    @property
    def active(self) -> bool:
        with self._lock:
            return self.now() < self._until

    @property
    def why(self) -> str:
        with self._lock:
            return self._why if self.now() < self._until else ""
