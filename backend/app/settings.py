"""Application settings.

This module holds the FastAPI runtime configuration (port, CORS origins, and the
question path's limits and keys).

The shared modules (``config``, ``retrieve``, ``examples_runner``, the catalogue
lookup) are the ``oxcart`` package at the repository root. It is installed into the
environment (``python -m pip install -e .`` from the root), so the backend imports
it like any other package: ``from oxcart import config``.

The backend honours these contracts and they are enforced elsewhere:

* One module calls a language model: ``app.answer_model`` (the written answer of
  ``POST /api/chat``). One module calls an embedding service: ``app.ask_service``
  (the question's vector). No other code calls a model, and the explorer's routes
  call none. Two modules call a web search service, and only with ``ASK_WEB`` on:
  ``app.web_search`` (the web inside the answer: Perplexity's Search API and Tavily) and
  ``app.web_step`` (the web box of the version before, behind ``WEB_BOX``: Tavily).
* Weaviate is read-only.
* Neo4j queries issued by the backend are read-only.
* Embedding/vector properties are never exposed (stripped in ``app.deps``).
"""

from __future__ import annotations

import os
import re
from pathlib import Path

# The repository's environment file, loaded before any setting below is read (oxcart/env.py). Without it a
# value written in the file was not seen here when another module imported this one before oxcart.config.
from oxcart import env as _env  # noqa: F401

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
# This file lives at: backend/app/settings.py
#   parents[0] -> .../backend/app
#   parents[1] -> .../backend
APP_DIR: Path = Path(__file__).resolve().parent
BACKEND_DIR: Path = APP_DIR.parent


# ---------------------------------------------------------------------------
# Runtime configuration
# ---------------------------------------------------------------------------
# Localhost by default: the browser reaches the API through the Next.js /api
# proxy, so the backend port does not need to be exposed. Override with API_HOST.
API_HOST: str = os.getenv("API_HOST", "127.0.0.1")
API_PORT: int = int(os.getenv("API_PORT", "8090"))

# Exact origins for CORS. ``allow_credentials=True`` is incompatible with the
# ``["*"]`` wildcard, so the frontend dev origin(s) are listed explicitly.
CORS_ORIGINS: list[str] = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

# Service metadata surfaced at the root endpoint.
SERVICE_NAME: str = "Oxcart API"


# ---------------------------------------------------------------------------
# The question path (POST /api/ask) and the hosted mode
# ---------------------------------------------------------------------------
def _flag(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in ("1", "true", "yes", "on")


def _str(name: str, default: str) -> str:
    return os.getenv(name, "").strip() or default


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, "") or default)
    except ValueError:
        return default


# Hosted mode: only the question path is mounted, the API docs are off, and a
# human check is required before questions are accepted.
PUBLIC: bool = _flag("OXCART_PUBLIC")

# CORS_ORIGINS in the environment replaces the localhost defaults (comma separated).
if os.getenv("CORS_ORIGINS"):
    CORS_ORIGINS = [o.strip() for o in os.environ["CORS_ORIGINS"].split(",") if o.strip()]

# Bounds fixed by the server. Nothing a client sends changes them.
ASK_MAX_QUESTION_CHARS: int = _int("ASK_MAX_QUESTION_CHARS", 300)
ASK_MAX_BODY_BYTES: int = _int("ASK_MAX_BODY_BYTES", 2048)
# The whole body of a POST under /api/ must arrive inside this many seconds, or the answer is 408 (app/body_limit.py).
BODY_READ_SECONDS: float = float(_int("BODY_READ_SECONDS", 10))
# POST /api/session carries one token of the human check, which Cloudflare says is at most 2048 characters.
# Its body ({"token": "..."}) gets that and room for the JSON around it.
SESSION_TOKEN_CHARS: int = 2048
SESSION_MAX_BODY_BYTES: int = SESSION_TOKEN_CHARS + 64
# The local explorer's POST /api/query and /api/query/export (not mounted in hosted mode): a question of up to
# 2,000 characters, each of which JSON can write as six bytes (\u00e9), and the other fields.
QUERY_MAX_BODY_BYTES: int = 16384
ASK_PASSAGES: int = _int("ASK_PASSAGES", 5)
# When the literature is searched in both languages (ask_service.py): the question's own ASK_PASSAGES are
# always kept, and up to this many passages of the other language's search are added, the best ones that
# are not already among them. So a question shows at most ASK_PASSAGES + this many. 0: the question alone
# is searched. Why the question's own passages are kept, and not the first five of the two lists joined, is
# in EVALUATION.md: joined at five, a page that answered a question could leave the five.
ASK_PASSAGES_OTHER_LANGUAGE: int = _int("ASK_PASSAGES_OTHER_LANGUAGE", 2)
ASK_ISSUES: int = _int("ASK_ISSUES", 3)
# The evidence budget: how much of a passage the model that writes is given. The first ASK_TOP_PASSAGES
# passages of the list get up to ASK_TEXT_LIMIT_TOP characters each, the others ASK_TEXT_LIMIT. Until v1.1
# every passage got 700 characters. What the evaluation's trials found (EVALUATION.md, "What was tried to raise
# the literature answers"): more text of the passages the search finds changed nothing by itself; with pages
# known to answer, more of their text did. So a longer budget helps only where a passage that answers is among
# those found, and a fact past its 700th character was otherwise never read. To serve what v1.1 served:
# ASK_TEXT_LIMIT=700 ASK_TOP_PASSAGES=0 ASK_EXCERPT=start.
ASK_TEXT_LIMIT: int = _int("ASK_TEXT_LIMIT", 1200)
ASK_TEXT_LIMIT_TOP: int = _int("ASK_TEXT_LIMIT_TOP", 3500)
ASK_TOP_PASSAGES: int = _int("ASK_TOP_PASSAGES", 3)
# How much of a passage a response SHOWS: at most this many characters, and never more than the model was
# given. It stays at v1.1's 700: showing more of a publication on a public page is a decision about the
# publications, not a technical one, and nobody has taken it. So the model may read more of a passage than the
# page shows; the passage then says how much was read (``read_chars``), and the quotes an answer was checked
# against are shown with it. A developer's evaluation sets this to ASK_TEXT_LIMIT_TOP, so that the judge reads
# what the writer read.
ASK_SHOWN_CHARS: int = _int("ASK_SHOWN_CHARS", 700)
# Which part of a passage longer than its limit is shown: "nearest" (the stretch that shares the most words
# with the question; the default since v1.2) or "start" (its first characters). Either way a figure's
# caption line ("Fig. 10. ...") that lies outside the stretch is kept with it: see ask_service.excerpt.
ASK_EXCERPT: str = "start" if os.getenv("ASK_EXCERPT", "").strip().lower() == "start" else "nearest"
# The catalogue lookup also asks the second, short vector index of the issues (their title, years and
# section). Off until the graph holds it: scripts/issue_short_vectors.py writes it and can take it away.
ASK_SHORT_VECTOR: bool = _flag("ASK_SHORT_VECTOR")
# The web. On when a search key is set (PERPLEXITY_API_KEY, TAVILY_PAID_API_KEY or TAVILY_API_KEY, below), and
# when ASK_WEB says on; ASK_WEB=off (0, false, no) turns it off whatever keys are set. With it on:
#   - the write call says which of three things happened when it does not answer a question in full: the
#     question is outside the scope, the sources do not answer it, or they answer part of it;
#   - every question the rewriting step does not call out of scope is searched on the web once, beside the
#     stores, and the pages kept are sources of the answer (app/web_search.py; "The web inside the answer", below).
# Off, the instructions, the reply's reading and every route are the ones served before this setting existed.
_ASK_WEB: str = os.getenv("ASK_WEB", "").strip().lower()
ASK_WEB: bool = _ASK_WEB not in ("0", "false", "no", "off") and (
    _ASK_WEB in ("1", "true", "yes", "on")
    or any(os.getenv(name, "").strip() for name in ("PERPLEXITY_API_KEY", "TAVILY_PAID_API_KEY", "TAVILY_API_KEY")))
ASK_TIMEOUT_SECONDS: int = _int("ASK_TIMEOUT_SECONDS", 25)
# Each store's deadline for one question: a store that has not answered by it is "unavailable" and the other's
# evidence is returned (ask_service.answer). Over the graph's question budget (8 s) and the literature's query
# timeout (10 s), under the route's ASK_TIMEOUT_SECONDS.
ASK_STORE_SECONDS: float = float(_int("ASK_STORE_SECONDS", 12))
EMBED_TIMEOUT_SECONDS: int = _int("EMBED_TIMEOUT_SECONDS", 5)

# Limits per visitor and for the whole service (kept in this process's memory).
ASK_LIMIT_PER_MINUTE: int = _int("ASK_LIMIT_PER_MINUTE", 10)
ASK_LIMIT_PER_DAY: int = _int("ASK_LIMIT_PER_DAY", 100)
ASK_LIMIT_GLOBAL_PER_DAY: int = _int("ASK_LIMIT_GLOBAL_PER_DAY", 2000)
# How many proxies of the host stand in front of this process. The visitor's address is
# read that many entries from the right of X-Forwarded-For; 0 = use the socket's peer.
TRUSTED_PROXY_HOPS: int = _int("TRUSTED_PROXY_HOPS", 1)
# The header in which the host's edge reports the visitor's address (CF-Connecting-IP where
# Cloudflare stands in front). When this names a header and a request carries it, the visitor
# is that value; empty, or a request without the header: the X-Forwarded-For rule above.
# Name only a header the edge overwrites on every request, and check it on the host: a
# made-up value sent by a client must not change the count.
VISITOR_ADDRESS_HEADER: str = os.getenv("VISITOR_ADDRESS_HEADER", "").strip().lower()

# The literature store for the question path: a Weaviate Cloud cluster when WEAVIATE_URL
# is set, the local instance of config.py otherwise. OXCART_VECTOR_NAME names the passages'
# vector. Unset, a collection with one vector is searched with no name, and in a collection
# with several the passage search takes the one that is not the figures' (FIGURE_SEARCH_VECTOR;
# ask_service.Literature.passages_vector). Set, it decides. It is needed only for a collection
# with three or more named vectors, or two of which neither is the figures'.
WEAVIATE_URL: str = os.getenv("WEAVIATE_URL", "")
VECTOR_NAME: str = os.getenv("OXCART_VECTOR_NAME", "")
EMBEDDING_MODEL: str = "text-embedding-3-large"

# Human check (Cloudflare Turnstile) and the session token that follows it.
TURNSTILE_SECRET: str = os.getenv("TURNSTILE_SECRET", "")
TURNSTILE_VERIFY_URL: str = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
SESSION_SIGNING_KEY: str = os.getenv("SESSION_SIGNING_KEY", "")
SESSION_TTL_SECONDS: int = _int("SESSION_TTL_SECONDS", 3600)
# The eval's own way in: a secret header. Empty = that door does not exist.
EVAL_ACCESS_KEY: str = os.getenv("EVAL_ACCESS_KEY", "")

# The graph connection. A hosted graph can refuse a new connection and accept the next one
# half a second later, so nothing depends on the first try: the process opens the connection
# as it starts, retrying inside a budget, and a question that finds none retries inside its own.
GRAPH_WARM_ON_START: bool = os.getenv("GRAPH_WARM_ON_START", "1").strip().lower() not in ("0", "false", "no", "off")
GRAPH_STARTUP_BUDGET_SECONDS: int = _int("GRAPH_STARTUP_BUDGET_SECONDS", 30)
GRAPH_QUESTION_BUDGET_SECONDS: int = _int("GRAPH_QUESTION_BUDGET_SECONDS", 8)
GRAPH_RETRY_EVERY_SECONDS: float = float(os.getenv("GRAPH_RETRY_EVERY_SECONDS", "0.5") or 0.5)

# The literature client and the embedding's connection are opened as the process starts too, in the
# background, so the first question does not wait for them. Opening the embedding's connection makes
# one tiny embedding per start.
ASK_WARM_ON_START: bool = os.getenv("ASK_WARM_ON_START", "1").strip().lower() not in ("0", "false", "no", "off")

# Figures of the cited pages (app/figures.py). FIGURES_BASE is the address of the figures host, which
# serves each crop as <digest>.png. Unset (or not an https address; http only on this machine, for
# tests) means figures are off: no figure is named and the response is what it was without them. The
# backend only switches on with it: the page builds each picture's address from its own build setting,
# NEXT_PUBLIC_FIGURES_BASE, which names the same host.
# FIGURES_REMOVED: digests never named, comma separated. A removal takes effect with a restart.
FIGURES_BASE: str = os.getenv("FIGURES_BASE", "").strip()
FIGURES_REMOVED: str = os.getenv("FIGURES_REMOVED", "")
_FIGURES_BASE = re.compile(r"https://[A-Za-z0-9.-]+(?::\d+)?(?:/[A-Za-z0-9._~/-]*)?"
                           r"|http://(?:127\.0\.0\.1|localhost)(?::\d+)?(?:/[A-Za-z0-9._~/-]*)?")


def figures_base_ok(base: str) -> bool:
    """An https address, or http on this machine (tests). Anything else leaves figures off."""
    return bool(_FIGURES_BASE.fullmatch(base or ""))


# Pictures found by description (ask_service.py, "Pictures found by description"). Off unless FIGURE_SEARCH
# is on, and only with figures on (FIGURES_BASE). The store then holds, beside the passages, one object for
# each figure (scripts/load_figures.py): a vector under FIGURE_SEARCH_VECTOR and the figure's digest,
# document, page and class. With the setting off, or with no such object in the store, a response is what
# it was.
# FIGURE_SEARCH_PICTURES: the most pictures of a response, never more than 8.
# FIGURE_SEARCH_FLOOR: a picture is returned only when its similarity to the question (1 - the cosine
# distance) is at least this. A setting, not a measured threshold (EVALUATION.md, "Pictures found by
# description: not measured").
def _similarity(name: str, default: float) -> float:
    try:
        value = float(os.getenv(name, "") or default)
    except ValueError:
        return default
    return value if 0.0 <= value <= 1.0 else default


FIGURE_SEARCH: bool = _flag("FIGURE_SEARCH")
FIGURE_SEARCH_VECTOR: str = _str("FIGURE_SEARCH_VECTOR", "figure_record")
FIGURE_SEARCH_PICTURES: int = min(8, max(1, _int("FIGURE_SEARCH_PICTURES", 8)))
FIGURE_SEARCH_FLOOR: float = _similarity("FIGURE_SEARCH_FLOOR", 0.50)


# ---------------------------------------------------------------------------
# The written answer (POST /api/chat)
# ---------------------------------------------------------------------------
# A short answer written from the evidence, by one language model called from this process.
# Without ANTHROPIC_API_KEY the route still answers: with the evidence, and no written answer.
ANTHROPIC_API_KEY: str = os.getenv("ANTHROPIC_API_KEY", "").strip()
# The model that writes (and rewrites). Read from the environment; the default is the model every
# published number was measured with.
ANSWER_MODEL: str = _str("ANSWER_MODEL", "claude-haiku-5-5")
# The answer's format (app/answer_format.py):
#   "structured"  the model replies with one JSON object (a summary, sections with paragraphs, lists, tables
#                 and callouts, what was not found) in which every sentence, list item and table row quotes
#                 the words of the source it rests on; a program looks for each quote in its source.
#   "flat"        the answer served until v1.1: plain sentences, cited with the API's own citations.
# The two cannot be combined in one call: the API refuses citations together with a fixed reply shape.
# Switching is this one value and a restart; nothing is built again.
ANSWER_FORMAT: str = "flat" if os.getenv("ANSWER_FORMAT", "").strip().lower() == "flat" else "structured"
STRUCTURED: bool = ANSWER_FORMAT == "structured"
# Effort "low", the lowest, with thinking on. The evaluation compared thinking on and off
# (EVALUATION.md): off, the model copied the cited text into its answers and half of the
# literature answers were cut at the output limit. ANSWER_THINKING=disabled turns it off.
# With thinking on, the thinking shares the output budget, so it gets room of its own.
ANSWER_EFFORT: str = os.getenv("ANSWER_EFFORT", "low").strip().lower() or "low"
ANSWER_THINKING: str = "disabled" if os.getenv("ANSWER_THINKING", "").strip().lower() == "disabled" else "adaptive"
# A flat answer is at most 120 words (500 tokens are room to spare). A structured one is up to about 350
# words, and the model also writes out every quote and the JSON around them: 3,000 tokens.
ANSWER_MAX_TOKENS: int = _int("ANSWER_MAX_TOKENS", 3000 if STRUCTURED else 500)
# The thinking's room: 1,500 for a flat answer. For a structured one 4,000: with 1,500, one of five long
# questions asked while this was built ended "cut", its 4,500 tokens spent before the reply was whole.
ANSWER_THINKING_ROOM_TOKENS: int = _int("ANSWER_THINKING_ROOM_TOKENS", 4000 if STRUCTURED else 1500)
# The rewrite call's reply holds at most two questions (ASK_MAX_QUESTION_CHARS each): the one that stands
# alone and its other-language text. With the web inside the answer it also holds two web queries
# (WEB_QUERY_CHARS each at most): REWRITE_WEB_TOKENS more room for them.
REWRITE_MAX_TOKENS: int = _int("REWRITE_MAX_TOKENS", 300)
REWRITE_WEB_TOKENS: int = _int("REWRITE_WEB_TOKENS", 100)
# One call, not streamed: the whole reply is waited for. A structured reply is several times longer to write:
# about 200 tokens a second were measured, so its 7,000 tokens at most take about 35 seconds.
ANSWER_TIMEOUT_SECONDS: int = _int("ANSWER_TIMEOUT_SECONDS", 45 if STRUCTURED else 12)
# The check of a structured answer's quotes (app/answer_format.py). A quote holds when its letters and digits
# are found in the cited source in the same order, whatever the case, the accents, the spaces and the
# punctuation. It must have at least ANSWER_QUOTE_MIN_CHARS letters or digits and ANSWER_QUOTE_MIN_WORDS words:
# one word cannot carry a sentence. A quote of ANSWER_QUOTE_NEAR_MIN_CHARS or more that is not found exactly
# still holds when at least ANSWER_QUOTE_NEAR_PERCENT in a hundred of its letters are found in one place of the
# source, in order, and every digit of it is there: the sources were read from scans by a machine, and a model
# at times puts right a misread letter as it copies. 100 turns that off.
ANSWER_QUOTE_MIN_CHARS: int = _int("ANSWER_QUOTE_MIN_CHARS", 12)
ANSWER_QUOTE_MIN_WORDS: int = _int("ANSWER_QUOTE_MIN_WORDS", 2)
ANSWER_QUOTE_NEAR_PERCENT: int = min(100, max(50, _int("ANSWER_QUOTE_NEAR_PERCENT", 90)))
ANSWER_QUOTE_NEAR_MIN_CHARS: int = _int("ANSWER_QUOTE_NEAR_MIN_CHARS", 24)
# The second check of a structured answer (app/answer_format.py, "does a quote state its sentence"): after the
# quotes were found, one call to the model reads every kept sentence, list item and table row beside its
# quotes, each quote with ANSWER_VERIFY_CONTEXT_CHARS characters of its source before and after it, and says
# whether those words state it and whether they are about the same thing. A unit they do not state in full
# is removed. On by default; ANSWER_VERIFY=off (and a restart) serves the answer with the check of the quotes
# alone, which is also what is served when this call fails or is late.
ANSWER_VERIFY: bool = os.getenv("ANSWER_VERIFY", "").strip().lower() not in ("off", "0", "false", "no")
# Its effort is "high", where the writer's is "low": this call is a judgment and its reply has no room to
# reason in (a verdict a unit and nothing else), so the reasoning is the model's thinking. Tried on the stored
# answers of an earlier run before it was served (EVALUATION.md): at "low" the model did not think and removed
# a third of the sentences a judge had marked as stated by their sources; at "high", about one in eleven.
# Its reply is about 25 tokens a unit; its thinking has a room of its own. One call, waited for whole, after
# the call that writes.
ANSWER_VERIFY_EFFORT: str = _str("ANSWER_VERIFY_EFFORT", "high").lower()
ANSWER_VERIFY_MAX_TOKENS: int = _int("ANSWER_VERIFY_MAX_TOKENS", 1500)
ANSWER_VERIFY_THINKING_ROOM_TOKENS: int = _int("ANSWER_VERIFY_THINKING_ROOM_TOKENS", 3000)
ANSWER_VERIFY_TIMEOUT_SECONDS: int = _int("ANSWER_VERIFY_TIMEOUT_SECONDS", 20)
ANSWER_VERIFY_CONTEXT_CHARS: int = _int("ANSWER_VERIFY_CONTEXT_CHARS", 400)
# For the evaluation on a developer's machine only, never on a host: the answer line also carries the
# model's reply as it was before the check ("draft"), so a failing quote can be read. It holds literature text.
ANSWER_KEEP_DRAFT: bool = _flag("ANSWER_KEEP_DRAFT")
REWRITE_TIMEOUT_SECONDS: int = _int("REWRITE_TIMEOUT_SECONDS", 5)
# Model calls a day for the whole service (kept in this process's memory). Every call counts,
# the rewrite of a follow-up too. Past it the route answers with the evidence only.
ANSWER_LIMIT_PER_DAY: int = _int("ANSWER_LIMIT_PER_DAY", 200)
# A model of another provider that writes first (app/answer_model.py: ``OpenAIWriter``, ``WritersInOrder``).
# Only the call that writes a structured answer moves: the query rewriting, the second check and the web part
# stay with ANSWER_MODEL. The reply has the same shape, from the same instructions and the same sources, and
# both checks read it as they read any writer's.
#   OPENAI_ANSWER_API_KEY   the key of the account that pays for it. Unset: nothing below is used. (When set,
#                           the question's embedding is asked with it first too: app/ask_service.py.)
#   PREMIUM_MODEL           the model's id at OpenAI. Unset: ANSWER_MODEL writes. No id is written in this code.
# With both set (and the structured format) that model writes first. When it cannot (the list is in
# answer_model.py), ANSWER_MODEL writes the same answer from the same sources; when that fails too the page
# shows the evidence alone, as it always did. With the flat format ANSWER_MODEL writes, as before.
OPENAI_ANSWER_API_KEY: str = os.getenv("OPENAI_ANSWER_API_KEY", "").strip()
PREMIUM_MODEL: str = os.getenv("PREMIUM_MODEL", "").strip()
PREMIUM: bool = bool(OPENAI_ANSWER_API_KEY and PREMIUM_MODEL and STRUCTURED)
# Answers a day that model may write, for the whole service, counted in this process's memory. Every call
# made counts, also one that failed. Past it ANSWER_MODEL writes, and the answer says so.
PREMIUM_LIMIT_PER_DAY: int = _int("PREMIUM_LIMIT_PER_DAY", 50)
# What it is told is its own text (answer_format.FIRST_INSTRUCTIONS: the same rules, with the paragraph on length
# asking for every fact in the sources that bears on the question). Three settings of its call go with it:
#   PREMIUM_EFFORT      its reasoning effort. "medium": six questions were asked once at "low", "medium" and
#                       "high", and the rule was fixed before: the highest effort whose six answers all end
#                       inside PREMIUM_TIMEOUT_SECONDS and keep more units after both checks than the effort
#                       below. At "high" three of the six were not written in 60 s; "medium" wrote all six
#                       (38 s at most) and kept 43 units, "low" 30 (EVALUATION.md, "Two writers").
#   PREMIUM_VERBOSITY   the API's own setting for how much the model writes ("low", "medium", "high"; the API's
#                       default is "medium"). "high", set before that look and not compared. Empty: the
#                       request does not carry it.
#   PREMIUM_REASONING_ROOM_TOKENS   the room its reasoning gets beside the reply's ANSWER_MAX_TOKENS: OpenAI
#                       counts reasoning tokens inside the output limit, as Anthropic counts thinking. 5,000,
#                       so 8,000 in all: the longest reply of that look at "medium" was 2,931 tokens with its
#                       reasoning, and at the about 75 tokens a second it was written at, the 60 seconds end
#                       before 8,000 tokens do. A reply is late before it is cut.
PREMIUM_EFFORT: str = _str("PREMIUM_EFFORT", "medium").lower()
PREMIUM_VERBOSITY: str = os.getenv("PREMIUM_VERBOSITY", "high").strip().lower()
PREMIUM_REASONING_ROOM_TOKENS: int = _int("PREMIUM_REASONING_ROOM_TOKENS", 5000)
# One call, not streamed and never tried again: the page shows the evidence while it is written. It is allowed
# PREMIUM_TIMEOUT_SECONDS. When it fails, ANSWER_MODEL is given what is left of PREMIUM_TIMEOUT_SECONDS +
# ANSWER_SECOND_TIMEOUT_SECONDS, and never more than its own ANSWER_TIMEOUT_SECONDS: a refusal that comes at once
# leaves it its whole time, a first call that used all of its own leaves it ANSWER_SECOND_TIMEOUT_SECONDS. So
# the two writing calls and the second check fit the route's wait (routers/chat.answer_wait_seconds): 60 + 25 +
# 20 and a margin of 5, 110 s.
PREMIUM_TIMEOUT_SECONDS: int = _int("PREMIUM_TIMEOUT_SECONDS", 60)
ANSWER_SECOND_TIMEOUT_SECONDS: int = _int("ANSWER_SECOND_TIMEOUT_SECONDS", 25)
# A follow-up comes with the earlier turns of its conversation, kept by the browser.
CHAT_MAX_BODY_BYTES: int = _int("CHAT_MAX_BODY_BYTES", 8192)
CHAT_THREAD_TURNS: int = 3
CHAT_THREAD_ANSWER_CHARS: int = 1200


# ---------------------------------------------------------------------------
# The web inside the answer, only with ASK_WEB on (app/web_search.py)
# ---------------------------------------------------------------------------
# One web search for every question the rewriting step does not call out of scope, started when that step
# ends and run beside the stores. The pages kept go to the writer as sources W1, W2, ... beside the cards
# and the passages, and both checks read a sentence that cites one as they read any other.
#
# Two search services. A quick question asks one of them (WEB_QUICK_FIRST) and the other only when the
# first cannot search (web_search.find); a deep question asks both (app/deep.py).
#   PERPLEXITY_API_KEY    Perplexity's Search API (POST /search): ranked pages and their text, never a written
#                         answer; no other route of that service is called. One request carries the question's
#                         queries in both languages and is one billing unit (the service's docs, read
#                         2026-12-11: a refused, rate-limited or failed request is not billed). It is used until the service refuses it, and then not for
#                         WEB_REFUSED_PAUSE_SECONDS; PERPLEXITY_REQUESTS_PER_DAY bounds one day.
#   TAVILY_PAID_API_KEY   Tavily, the key of a paid plan: an "advanced" search (two credits). It has no pacing
#                         over the month: it is used until the service refuses it, and then not for
#                         WEB_REFUSED_PAUSE_SECONDS. WEB_PAID_CREDITS_PER_DAY bounds one day (UTC, counted in
#                         this process's memory): a guard against a burst, not a budget.
#   TAVILY_API_KEY        Tavily, the key that was there before: a "basic" search (one credit), paced over the
#                         month as it always was (WEB_SEARCHES_*, below). It is asked when the first is not set,
#                         is refused, is paused or is past its day.
# With none, or when none may search, the answer is written from the catalogue and the literature alone and
# says so. Within Tavily a second key is asked only when the first REFUSED (no search was made); the other
# service is asked also after a timeout or a failure, when WEB_FALLBACK_MIN_SECONDS of the search's time are left.
PERPLEXITY_API_KEY: str = os.getenv("PERPLEXITY_API_KEY", "").strip()
PERPLEXITY_SEARCH_URL: str = "https://api.perplexity.ai/search"
# Which service a quick question asks first: "perplexity" (the default) or "tavily". The switch back to the
# order of before, without a change of code.
WEB_QUICK_FIRST: str = "tavily" if os.getenv("WEB_QUICK_FIRST", "").strip().lower() == "tavily" else "perplexity"
# One Perplexity request of a quick question is waited for this long, inside its search's time (below).
PERPLEXITY_TIMEOUT_SECONDS: int = _int("PERPLEXITY_TIMEOUT_SECONDS", 4)
# How much of a page's text Perplexity returns (``max_tokens_per_page``; it does not change the price): about
# WEB_READ_CHARS for a quick question, about DEEP_PAGE_CHARS (the size of a page opened whole) for a deep one.
PERPLEXITY_TOKENS_PER_PAGE: int = _int("PERPLEXITY_TOKENS_PER_PAGE", 650)
PERPLEXITY_DEEP_TOKENS_PER_PAGE: int = _int("PERPLEXITY_DEEP_TOKENS_PER_PAGE", 2000)
# Results asked of each service (the price does not depend on it). Of those, the rules of web_search.keep
# leave WEB_MAX_RESULTS at most: more are asked so that the rules have room to work.
PERPLEXITY_FETCH_RESULTS: int = min(20, max(1, _int("PERPLEXITY_FETCH_RESULTS", 20)))
TAVILY_FETCH_RESULTS: int = min(20, max(1, _int("TAVILY_FETCH_RESULTS", 10)))
# Perplexity requests a day (UTC, counted in this process's memory); past it the other service is asked. The
# default is the service's own cap of questions a day (ASK_LIMIT_GLOBAL_PER_DAY): a question makes one request
# at most, so the guard holds only when requests outrun questions, and a lower one would turn a busy day's
# last questions over to the other service.
PERPLEXITY_REQUESTS_PER_DAY: int = _int("PERPLEXITY_REQUESTS_PER_DAY", ASK_LIMIT_GLOBAL_PER_DAY)
# Pages of one site kept for a question: the services return one site many times.
WEB_PER_SITE: int = max(1, _int("WEB_PER_SITE", 2))
# After a timeout or a failure, the other service is asked only when this many seconds of the search's time
# (WEB_ANSWER_SEARCH_TIMEOUT_SECONDS) are left.
WEB_FALLBACK_MIN_SECONDS: int = _int("WEB_FALLBACK_MIN_SECONDS", 3)
# Tavily is also given the specialist and listing sites of the sites file to rank higher (``include_domains``
# with ``include_domains_mode`` "prefer"), without leaving out the rest of the web. off: its request of before.
WEB_TAVILY_PREFER_SITES: bool = os.getenv("WEB_TAVILY_PREFER_SITES", "").strip().lower() not in ("0", "false", "no", "off")
TAVILY_PAID_API_KEY: str = os.getenv("TAVILY_PAID_API_KEY", "").strip()
WEB_PAID_CREDITS_PER_DAY: int = _int("WEB_PAID_CREDITS_PER_DAY", 400)
WEB_REFUSED_PAUSE_SECONDS: int = _int("WEB_REFUSED_PAUSE_SECONDS", 3600)
# What an "advanced" search returns of a page: up to this many pieces of its text, the ones nearest the
# query (the service's ``chunks_per_source``, 1 to 3). A "basic" search is sent as it always was.
WEB_CHUNKS_PER_SOURCE: int = min(3, max(1, _int("WEB_CHUNKS_PER_SOURCE", 3)))
# Of a page's text, what is kept, given to the writer and held for the checks. An advanced search returns up
# to three pieces of about 800 characters; this holds them whole.
WEB_READ_CHARS: int = _int("WEB_READ_CHARS", 2600)
# How long this search is waited for. The stores are not held up by it and the evidence is shown without it:
# only the writer waits, and only when the search is slower than the stores. Six searches made while this
# was built (2026-12-04) took 1.7 to 3.4 s at "basic" and 2.8 to 4.5 s at "advanced".
WEB_ANSWER_SEARCH_TIMEOUT_SECONDS: int = _int("WEB_ANSWER_SEARCH_TIMEOUT_SECONDS", 8)
# The web box of the version before (POST /api/chat/web, app/web_step.py; "The web step", below) stays for
# one release behind this setting: WEB_BOX on (with ASK_WEB on) serves it in place of the web inside the
# answer. The flat format has no sources of its own to add a page to: with it, the box is what ASK_WEB serves.
WEB_BOX: bool = ASK_WEB and (_flag("WEB_BOX") or not STRUCTURED)
WEB_IN_ANSWER: bool = ASK_WEB and not WEB_BOX

# ---------------------------------------------------------------------------
# The deep mode (POST /api/chat with "mode": "deep"; app/deep.py), only with DEEP_MODE on
# ---------------------------------------------------------------------------
# A second mode a visitor can choose, beside the quick one (which stays the default and writes what it wrote
# before this setting existed). Off unless DEEP_MODE says on: with it off the route refuses the mode, no deep
# node runs, and the page shows no choice (its own build flag, NEXT_PUBLIC_DEEP). It needs the structured format.
#
# What a deep question does, as more nodes of the same graph (app/answer_graph.py): a plan (one call of
# ANSWER_MODEL: 3 to DEEP_MAX_FACETS facets of the question, other names of its subject, web queries in
# Spanish and English); the question and every facet searched in both stores, and the web queries on the
# web, side by side; the best pages opened whole through the search service's extract route; a grader (one
# call of ANSWER_MODEL) that drops what is off the question and what repeats; at most DEEP_MORE_ROUNDS more
# rounds for the facets left with nothing; the writer; both checks, as for any answer.
DEEP: bool = _flag("DEEP_MODE") and STRUCTURED
# The bounds of one deep question.
DEEP_MAX_FACETS: int = min(6, max(3, _int("DEEP_MAX_FACETS", 6)))
DEEP_MORE_ROUNDS: int = min(1, max(0, _int("DEEP_MORE_ROUNDS", 1)))
# Credits of the search service a question may use: searches (an "advanced" search is two) and extractions
# (DEEP_EXTRACT_DEPTH "advanced": two credits for every five pages opened; "basic": one. The service's
# docs, read 2026-12-05). Of Tavily only the paid key is asked (TAVILY_PAID_API_KEY), and its credits count in
# its day's guard (WEB_PAID_CREDITS_PER_DAY). Perplexity (PERPLEXITY_API_KEY) is asked once a question, in the
# first round, with the plan's web queries; its pages come with longer text and are not opened again. Without
# either key a deep question runs on the catalogue and the literature alone, and says so.
DEEP_SEARCH_CREDITS: int = _int("DEEP_SEARCH_CREDITS", 8)
DEEP_EXTRACT_CREDITS: int = _int("DEEP_EXTRACT_CREDITS", 4)
DEEP_EXTRACT_DEPTH: str = "basic" if os.getenv("DEEP_EXTRACT_DEPTH", "").strip().lower() == "basic" else "advanced"
# Pages opened in one request to the extract route (it bills by five), and how long that request is waited for.
DEEP_PAGES_A_ROUND: int = min(5, max(1, _int("DEEP_PAGES_A_ROUND", 5)))
DEEP_EXTRACT_TIMEOUT_SECONDS: int = _int("DEEP_EXTRACT_TIMEOUT_SECONDS", 25)
# Of a page opened whole, what is kept, given to the grader and the writer, held for the checks and shown for
# a cited page: the stretch of this many characters that shares the most words with the question.
DEEP_PAGE_CHARS: int = _int("DEEP_PAGE_CHARS", 8000)
# Sources (cards, passages, web pages) the grader reads for a question, in all its rounds, and how many of
# those it keeps go to the writer.
DEEP_GRADED: int = _int("DEEP_GRADED", 40)
DEEP_TO_WRITER: int = _int("DEEP_TO_WRITER", 14)
# Deep questions answered at once, by the whole service. One more is refused, and the page offers the quick mode.
DEEP_AT_ONCE: int = _int("DEEP_AT_ONCE", 2)
# A deep question counts as this many questions against a visitor's limits and the service's (ASK_LIMIT_*),
# and has two counts of its own: a visitor's in a day and the whole service's in a day.
DEEP_COUNTS_AS: int = _int("DEEP_COUNTS_AS", 5)
DEEP_LIMIT_PER_VISITOR_PER_DAY: int = _int("DEEP_LIMIT_PER_VISITOR_PER_DAY", 5)
DEEP_LIMIT_PER_DAY: int = _int("DEEP_LIMIT_PER_DAY", 40)
# The plan and the grader: calls of ANSWER_MODEL, each with a reply of a fixed shape.
DEEP_PLAN_MAX_TOKENS: int = _int("DEEP_PLAN_MAX_TOKENS", 1200)
DEEP_PLAN_TIMEOUT_SECONDS: int = _int("DEEP_PLAN_TIMEOUT_SECONDS", 15)
DEEP_GRADE_MAX_TOKENS: int = _int("DEEP_GRADE_MAX_TOKENS", 2000)
DEEP_GRADE_TIMEOUT_SECONDS: int = _int("DEEP_GRADE_TIMEOUT_SECONDS", 30)
# Of a source, how much the grader reads: enough to tell what it is about.
DEEP_GRADE_CHARS: int = _int("DEEP_GRADE_CHARS", 1200)
# The deep writer, apart from the quick mode's:
#   DEEP_MODEL    the model's id at OpenAI. Unset: the quick mode's first writer (PREMIUM_MODEL) when one is
#                 set, and ANSWER_MODEL when none is. No id is written in this code.
#   DEEP_EFFORT   its reasoning effort ("medium").
#   DEEP_TIMEOUT_SECONDS   its one call's time. ANSWER_MODEL stands behind it as in the quick mode, and is
#                 given DEEP_SECOND_TIMEOUT_SECONDS at least; when ANSWER_MODEL is the deep writer itself, its
#                 call has DEEP_TIMEOUT_SECONDS.
# A deep answer is 600 to 1,500 words when the sources hold that much, with every quote written out and the
# JSON around them: its reply has DEEP_MAX_TOKENS, and the reasoning (or the thinking) a room of its own.
DEEP_MODEL: str = os.getenv("DEEP_MODEL", "").strip()
# Whether a model of OpenAI writes a deep answer first: with its key, and DEEP_MODEL or the quick mode's PREMIUM_MODEL.
DEEP_FIRST: bool = DEEP and bool(OPENAI_ANSWER_API_KEY and (DEEP_MODEL or PREMIUM_MODEL))
DEEP_EFFORT: str = _str("DEEP_EFFORT", "medium").lower()
DEEP_TIMEOUT_SECONDS: int = _int("DEEP_TIMEOUT_SECONDS", 150)
DEEP_SECOND_TIMEOUT_SECONDS: int = _int("DEEP_SECOND_TIMEOUT_SECONDS", 90)
DEEP_MAX_TOKENS: int = _int("DEEP_MAX_TOKENS", 12000)
DEEP_REASONING_ROOM_TOKENS: int = _int("DEEP_REASONING_ROOM_TOKENS", 6000)
# The second check of a deep answer reads more units than a quick one's: its own room and time.
DEEP_VERIFY_MAX_TOKENS: int = _int("DEEP_VERIFY_MAX_TOKENS", 4000)
DEEP_VERIFY_THINKING_ROOM_TOKENS: int = _int("DEEP_VERIFY_THINKING_ROOM_TOKENS", 8000)
DEEP_VERIFY_TIMEOUT_SECONDS: int = _int("DEEP_VERIFY_TIMEOUT_SECONDS", 90)
# The search of a deep question (the stores for every facet, the web queries) is waited for this long.
DEEP_SEARCH_TIMEOUT_SECONDS: int = _int("DEEP_SEARCH_TIMEOUT_SECONDS", 20)

# The answer's lines (POST /api/chat, both modes): between two lines of a response no more than this many
# seconds pass; when nothing else is ready a "heartbeat" line is sent, so that no proxy on the way sees a
# connection with nothing on it.
STREAM_HEARTBEAT_SECONDS: int = _int("STREAM_HEARTBEAT_SECONDS", 10)
# What the page shows of a web page's title, in both modes: this many characters, cut at a word.
WEB_TITLE_SHOWN_CHARS: int = _int("WEB_TITLE_SHOWN_CHARS", 80)

# ---------------------------------------------------------------------------
# The web step (POST /api/chat/web), only with WEB_BOX on (app/web_step.py)
# ---------------------------------------------------------------------------
# A web search for a question our sources do not cover, or cover in part, written up by a call of
# ANSWER_MODEL from the pages the search returned. Without TAVILY_API_KEY no ticket is ever made,
# so the page never asks for it.
TAVILY_API_KEY: str = os.getenv("TAVILY_API_KEY", "").strip()
TAVILY_SEARCH_URL: str = "https://api.tavily.com/search"
TAVILY_USAGE_URL: str = "https://api.tavily.com/usage"
TAVILY_EXTRACT_URL: str = "https://api.tavily.com/extract"       # the deep mode opens pages with it
# Fixed words put after the question in the web box's search query; empty means none. The query is the question
# as it was searched (for a follow-up, as the rewrite step wrote it) and these words: nothing of an answer a model
# wrote. The web inside the answer has a query built by rule only when the rewriting step gave no keywords
# (web_search.queries_for): the question and the words of its language below. WEB_QUERY_SUFFIX, when it is set,
# stands for both.
WEB_QUERY_SUFFIX: str = os.getenv("WEB_QUERY_SUFFIX", "Costa Rica philately").strip()
WEB_QUERY_SUFFIX_SET: bool = "WEB_QUERY_SUFFIX" in os.environ
WEB_QUERY_SUFFIX_ES: str = _str("WEB_QUERY_SUFFIX_ES", "Costa Rica filatelia sellos")
WEB_QUERY_SUFFIX_EN: str = _str("WEB_QUERY_SUFFIX_EN", "Costa Rica stamps philately")
# A web query of the web inside the answer is cut to this many characters.
WEB_QUERY_CHARS: int = 160
# Sites whose pages are never used for a web part: video and social sites, marketplaces and their price
# guides, and the search service's own site. (The web inside the answer reads the same sites from a file a
# person can edit, app/data/web_sites.txt, which names these and more; a test holds that it leaves out every one of these while the box stays.) A trial of 26 searches (2026-11-23) returned them often and cited them almost never.
# A result is left out when its host has one of these names as a label (so m.facebook.com, pinterest.es and
# every country's ebay), or is one of the domains below or under one. The domains are also sent with the search
# request, so the service does not spend a result on them.
WEB_HOST_LABELS_LEFT_OUT: tuple = ("youtube", "facebook", "instagram", "tiktok", "pinterest", "twitter", "ebay", "tavily",
                                   "worthpoint", "delcampe", "hipstamp", "etsy", "amazon", "mercadolibre", "catawiki")
WEB_DOMAINS_LEFT_OUT: tuple = ("youtube.com", "youtu.be", "facebook.com", "instagram.com", "tiktok.com", "pinterest.com",
                               "x.com", "twitter.com", "ebay.com", "tavily.com", "worthpoint.com", "delcampe.net",
                               "hipstamp.com", "etsy.com", "amazon.com", "mercadolibre.com", "catawiki.com")
WEB_SEARCH_TIMEOUT_SECONDS: float = 6.0
WEB_USAGE_TIMEOUT_SECONDS: float = 4.0
# Pages kept of a search: the ones the writer is given (the web box: the results asked for). 5 is the value the
# published evaluation measured.
WEB_MAX_RESULTS: int = _int("WEB_MAX_RESULTS", 5)
# What is kept of a result: an https address of at most this many characters, a title and a text cut to these.
WEB_URL_CHARS: int = 300
WEB_TITLE_CHARS: int = 200
WEB_TEXT_CHARS: int = 1500
# How long a ticket for the web step is good for, after the chat reply that carries it.
WEB_TICKET_SECONDS: int = 120
# The answer a web request carries back is the whole text of a written answer: the ticket signs a digest of it, so
# the page cannot cut it. A written answer is bounded by the tokens its call may use: ANSWER_MAX_TOKENS, and with
# thinking on the thinking's room too, which the text can take when the model thinks little (2,000 in all). A
# token of English or Spanish prose is about four characters or fewer; five a token leaves room to spare. (The
# earlier turns of a conversation are clipped to CHAT_THREAD_ANSWER_CHARS; this answer cannot be.)
WEB_ANSWER_CHARS: int = 5 * (ANSWER_MAX_TOKENS + ANSWER_THINKING_ROOM_TOKENS)
# Its body: the answer and the question, each character of which JSON can write as six bytes (\u00e9; a character
# outside the basic plane, such as an emoji, takes twelve), the ticket (at most 300 characters) and the JSON around.
WEB_MAX_BODY_BYTES: int = 6 * (WEB_ANSWER_CHARS + ASK_MAX_QUESTION_CHARS) + 300 + 512
# How many searches are allowed. The account's credits used this month are read from the search service's
# usage route at most once in WEB_USAGE_EVERY_SECONDS, plus the searches this process made lately (below); a
# search is allowed while that is under WEB_SEARCHES_AT_MONTH_START + WEB_SEARCHES_OVER_THE_MONTH x the share
# of the current month gone by (UTC). When the usage cannot be read: WEB_SEARCHES_PER_DAY_FALLBACK a day (UTC),
# counted in memory.
WEB_USAGE_EVERY_SECONDS: int = 300
WEB_SEARCHES_AT_MONTH_START: int = 30
WEB_SEARCHES_OVER_THE_MONTH: int = 920
WEB_SEARCHES_PER_DAY_FALLBACK: int = 30
# The usage route runs behind the searches made: on 2026-11-23, 26 searches were still not in it nine minutes
# after the first, and were in it fifty minutes after the last. So the searches this process made in the last
# WEB_USAGE_LAG_SECONDS (of the current month) are added to what the route says. Longer than the real delay
# only makes the count cautious: a search the route already holds is counted twice until it is older than this.
WEB_USAGE_LAG_SECONDS: int = 2 * 3600
