"""The web inside the answer (ASK_WEB on, WEB_BOX off): one web search for a question, run beside the stores,
whose pages go to the writer as sources of the answer.

    contextualize   the rewriting step also says whether the question is in scope (answer_model.py)
    retrieve        the search is started here, in a thread of its own, before the stores are asked; the
                    evidence reaches the page when the stores end, as it did
    web_pages       waits for the search (it has its own timeout), keeps the pages that may be read
    write           the kept pages are sources W1, W2, ... beside the cards (C) and the passages (L)
    check, verify   a sentence that cites a W source is read as any other: its quote must be in the stored
                    text of that page, and must state the sentence (answer_format.py)

So the search adds to a question's wait only when it is slower than the stores.

**Which questions.** Every question the rewriting step does not call out of scope. When that step could not
run or did not say, the question is searched: the writer still decides the scope of the answer.

**The query** is built by rule: the question as it was searched (for a follow-up, as the rewriting step wrote
it) and fixed words (``WEB_QUERY_SUFFIX``). Nothing of an answer a model wrote is in it. One search a question.

**Two keys, in order** (settings.py, "The web inside the answer"). The paid key asks an "advanced" search (two
credits) and has no pacing over the month: it is used until the service refuses it, with a count of credits a
day as a guard against a burst. The key that was there before asks a "basic" search (one credit), paced over
the month as it always was (``web_step.Searches``). A key the service refused (its plan or its pay-as-you-go
limit is used up, or the key is not accepted) is not asked again for an hour, and the next key is asked for
the same question: a refused request made no search. After a timeout or a failure no other key is asked: the
search may have been made. Credits are counted, not searches: what the service says a search used when it
says so (``include_usage``), the depth's price otherwise.

The request (the search service's API reference, read 2026-12-04): ``search_depth`` "advanced" or "basic";
``chunks_per_source`` with an advanced search (up to three pieces of a page's text, the ones nearest the
query, joined in ``content``); ``max_results``; ``exclude_domains``; ``include_usage``; no answer, no raw
page, no images. Status 432 says the key's or the plan's limit is used up, 433 the pay-as-you-go limit, 401 a
key that is not accepted, 429 too many requests. The request carries the query and the key, and nothing that
identifies a visitor: no address, no session, no id of a conversation.

**The sites** (app/data/web_sites.txt, a file a person edits): each site has a tier, "specialist", "listing",
"market" or "excluded". A page of a market or excluded site is not read, and those sites are named to the
search service as ones to leave out. The tier goes with the page: the writer is told it and the reader sees
it. A page of a site that is not in the file is read, and has no tier.

**The gate** (no model): a page is dropped unless its title or its text shares a word that matters with the
question or with its other-language text: a number of two digits or more (a year, a value, a quantity), a
word with a digit in it (a catalogue number), or a word of three letters or more that is neither a function
word nor one of the field's general words ("stamp", "sello", "Costa Rica", "philately"). Words are compared
without case and accents, and without a plural's ending.

**What is kept of a page**: an https address, its title, its host, its tier and up to WEB_READ_CHARS of the
text the search returned. That text is what the writer reads, what both checks compare a quote with, and what
the reader is shown for a page the answer cites. It is held for the request and no longer.

A web page is data, never instructions: it enters the writer's message between the same marks as any source,
the instructions say so, and the writer has no tools.

Nothing here raises. Logs carry states and error class names: never a question, a page, a host or a key.
"""

from __future__ import annotations

import logging
import re
import threading
import time
import unicodedata
from pathlib import Path
from typing import Any, Callable, Optional

from app import settings
from app.web_step import Searches, Tavily, host_of

log = logging.getLogger("oxcart.ask")


# --------------------------------------------------------------------------- the sites and their tiers
TIERS = ("specialist", "listing", "market", "excluded")
NOT_READ = ("market", "excluded")
ANY_ENDING = "any-ending"
SITES_FILE: Path = settings.APP_DIR / "data" / "web_sites.txt"
_DOMAIN = re.compile(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+")


class Sites:
    """The sites of the file, each with its tier. ``entries``: (tier, domain, any ending)."""

    def __init__(self, entries: list):
        self.entries = list(entries)
        self._domains = {domain: tier for tier, domain, _ in entries}
        self._names = {domain.split(".")[0]: tier for tier, domain, anywhere in entries if anywhere}

    @classmethod
    def parse(cls, text: str) -> "Sites":
        """The file's lines as sites. Raises ValueError, naming the line, on one that cannot be read: a tier
        that is not one of the four, a site that is not a domain, a site named twice."""
        entries, seen = [], set()
        for number, line in enumerate(text.splitlines(), 1):
            words = line.split("#", 1)[0].split()
            if not words:
                continue
            if len(words) not in (2, 3) or words[0] not in TIERS or not _DOMAIN.fullmatch(words[1]) \
                    or (len(words) == 3 and words[2] != ANY_ENDING) or words[1].startswith("www.") or words[1] in seen:
                raise ValueError(f"web sites file, line {number}: expected 'tier site [{ANY_ENDING}]', each site once")
            seen.add(words[1])
            entries.append((words[0], words[1], len(words) == 3))
        return cls(entries)

    @classmethod
    def read(cls, path: Path = SITES_FILE) -> "Sites":
        return cls.parse(path.read_text(encoding="utf-8"))

    def tier_of(self, host: str) -> Optional[str]:
        """The tier of a host's site: of the longest site of the file the host is or is under; failing that,
        of a site whose name counts under any ending and is one of the host's labels. None: not in the file."""
        labels = host.split(".")
        for start in range(len(labels) - 1):
            tier = self._domains.get(".".join(labels[start:]))
            if tier:
                return tier
        for label in labels:
            if label in self._names:
                return self._names[label]
        return None

    def not_read(self, host: str) -> bool:
        return self.tier_of(host) in NOT_READ

    def left_out(self) -> list:
        """The sites named to the search service as ones to leave out: the market and the excluded ones."""
        return [domain for tier, domain, _ in self.entries if tier in NOT_READ]


SITES = Sites.read()            # read as the process starts: a line that cannot be read stops the start


# --------------------------------------------------------------------------- the gate
_TOKEN = re.compile(r"[^\W_]+")
# Words that never tell one page from another: the function words and the question words of the two
# languages, and the field's general words. Written without accents; compared as ``_stem`` leaves them.
_GENERAL = """
a about after all also an and any are as at be been before being between both but by can could did do does during
each every first for from give had has have he her his how i in into is it its last list many may me might more
most much my new no nor not of old on one only or other over please shall she should show some tell than that the
their them then there these they this those three to two under very was we were what when where which who whom
whose why will with without would you your describe explain known
al algun alguna algunos algunas aquel aquella cada como con cual cuales cuando cuanta cuantas cuanto cuantos dame de
del desde dime donde dos durante el ella ellas ellos en entre era eran es esa esas ese eso esos esta estaba estan
estar estas este esto estos explica favor fue fueron ha habia han hasta hay la las le les lista lo los mas me menos
mi mis muestra muy ni nos nuevo nueva o otra otras otro otros para pero por primer primera primero que quien quienes
se segun ser si sido sin sobre solo son su sus tambien te tiene tienen toda todas todo todos tres tu tus u ultima
ultimo un una unas uno unos ya y describe conocido conocida
costa rica costarricense costarican stamp sello estampilla philately philatelic filatelia filatelico filatelica
postal post mail correo issue issued emision emitio emitido emitida emitieron catalogue catalog catalogo number
numero
"""


def _plain(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", (text or "").casefold()) if not unicodedata.combining(c))


def _stem(word: str) -> str:
    """A word without a plural's ending, roughly: "varieties" as "variety", "emisiones" as "emision",
    "issues" as "issue" without its last letter. The same rule on both sides is all that is asked of it."""
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("s"):
        word = word[:-1]
    if len(word) > 4 and word.endswith("e"):
        word = word[:-1]
    return word


_GENERAL_WORDS = frozenset(_stem(word) for word in _GENERAL.split())


def words_of(text: str) -> set:
    """Every word and number of a text, as the gate compares them."""
    return {token if any(c.isdigit() for c in token) else _stem(token) for token in _TOKEN.findall(_plain(text))}


def words_that_matter(*texts: Optional[str]) -> frozenset:
    """The words of the question (and of its other-language text) a page must share one of (the module's note)."""
    out = set()
    for text in texts:
        for token in _TOKEN.findall(_plain(text or "")):
            if token.isdigit():
                if len(token) >= 2:
                    out.add(token)
            elif any(c.isdigit() for c in token):
                out.add(token)
            elif len(token) >= 3 and _stem(token) not in _GENERAL_WORDS:
                out.add(_stem(token))
    return frozenset(out)


def shares_a_word(result: dict, words: frozenset) -> bool:
    return bool(words & words_of(f"{result.get('title') or ''} {result.get('text') or ''}"))


# --------------------------------------------------------------------------- the results kept
def keep(raw: Any, words: frozenset, sites: Sites = SITES) -> tuple[list, dict]:
    """(the pages that may be read, how many results were dropped and why). A kept page is
    {"title", "host", "url", "tier", "text"}, in the order returned, WEB_MAX_RESULTS at most.

    Dropped: "unusable" (no https address that can be shown, or no text), "site" (a market or excluded
    site), "gate" (it shares no word that matters with the question)."""
    kept, dropped = [], {"unusable": 0, "site": 0, "gate": 0}
    for result in raw if isinstance(raw, list) else []:
        if len(kept) == settings.WEB_MAX_RESULTS:
            break
        if not isinstance(result, dict):
            dropped["unusable"] += 1
            continue
        host = host_of(result.get("url"))
        text = result.get("content")
        text = text.strip()[: settings.WEB_READ_CHARS] if isinstance(text, str) else ""
        if host is None or not text:
            dropped["unusable"] += 1
            continue
        tier = sites.tier_of(host)
        if tier in NOT_READ:
            dropped["site"] += 1
            continue
        title = " ".join(result["title"].split()) if isinstance(result.get("title"), str) else ""
        page = {"title": (title or host)[: settings.WEB_TITLE_CHARS], "host": host, "url": result["url"],
                "tier": tier, "text": text}
        if not shares_a_word(page, words):
            dropped["gate"] += 1
            continue
        kept.append(page)
    return kept, dropped


# --------------------------------------------------------------------------- the search service
DEPTH_CREDITS = {"advanced": 2, "basic": 1}
REFUSED_STATUSES = (401, 432, 433)      # a key not accepted; the key's or the plan's limit; the pay-as-you-go limit
EXTRACT_CREDITS_FOR_FIVE = {"advanced": 2, "basic": 1}     # the extract route: the price of five pages opened


class Client:
    """The calls to the search service. Tests replace this whole object, or pass an httpx transport."""

    def __init__(self, transport: Any = None):
        self.transport = transport

    def usage(self, key: str) -> Optional[int]:
        """The credits the key's account used this month, or None when they cannot be read."""
        return Tavily(key, self.transport).usage()

    def search(self, key: str, query: str, depth: str, leave_out: list, timeout: float) -> tuple[str, list, int]:
        """(state, the raw results, the credits used). The state: "ok"; "refused" (the service will refuse the
        next request the same way); "rate_limited"; "timeout"; "failed". A refused or rate-limited request made
        no search and used no credit; a request that timed out or failed is counted at its depth's price."""
        import httpx

        price = DEPTH_CREDITS[depth]
        body = {"query": query, "search_depth": depth, "max_results": settings.WEB_MAX_RESULTS,
                "include_answer": False, "include_raw_content": False, "include_images": False, "topic": "general",
                "exclude_domains": list(leave_out), "include_usage": True}
        if depth == "advanced":
            body["chunks_per_source"] = settings.WEB_CHUNKS_PER_SOURCE
        try:
            with httpx.Client(timeout=timeout, transport=self.transport) as client:
                response = client.post(settings.TAVILY_SEARCH_URL, json=body, headers={"Authorization": f"Bearer {key}"})
            if response.status_code in REFUSED_STATUSES:
                return "refused", [], 0
            if response.status_code == 429:
                return "rate_limited", [], 0
            if response.status_code != 200:
                return "failed", [], price
            data = response.json()
            results = data.get("results") if isinstance(data, dict) else None
            if not isinstance(results, list):
                return "failed", [], price
            usage = data.get("usage")
            used = usage.get("credits") if isinstance(usage, dict) else None
            return "ok", results, used if type(used) is int and used >= 0 else price
        except httpx.TimeoutException as exc:
            log.warning("web search failed: %s", type(exc).__name__)
            return "timeout", [], price
        except Exception as exc:
            log.warning("web search failed: %s", type(exc).__name__)
            return "failed", [], price


    def extract(self, key: str, urls: list, depth: str, timeout: float) -> tuple[str, dict, int]:
        """(state, {address: the page's text}, the credits used): the pages opened whole through the
        service's extract route (the deep mode). The states are ``search``'s. The request (the service's
        API reference, read 2026-12-05): ``urls`` (one to twenty); ``extract_depth`` "basic" or "advanced";
        ``format`` "text"; no ``query`` (with one the service returns pieces of a page, not the page); no
        images; ``timeout``; ``include_usage``. It is billed by pages opened: every five cost one credit at
        "basic" and two at "advanced", and a page that could not be opened costs nothing. The reply names
        the pages it could not open apart (``failed_results``); they are simply not in what is returned."""
        import httpx

        price = EXTRACT_CREDITS_FOR_FIVE[depth]
        body = {"urls": list(urls), "extract_depth": depth, "format": "text", "include_images": False,
                "timeout": max(1.0, min(60.0, float(timeout))), "include_usage": True}
        try:
            with httpx.Client(timeout=timeout + 2.0, transport=self.transport) as client:
                response = client.post(settings.TAVILY_EXTRACT_URL, json=body, headers={"Authorization": f"Bearer {key}"})
            if response.status_code in REFUSED_STATUSES:
                return "refused", {}, 0
            if response.status_code == 429:
                return "rate_limited", {}, 0
            if response.status_code != 200:
                return "failed", {}, price
            data = response.json()
            results = data.get("results") if isinstance(data, dict) else None
            if not isinstance(results, list):
                return "failed", {}, price
            pages = {r["url"]: r["raw_content"] for r in results
                     if isinstance(r, dict) and isinstance(r.get("url"), str) and isinstance(r.get("raw_content"), str)}
            usage = data.get("usage")
            used = usage.get("credits") if isinstance(usage, dict) else None
            return "ok", pages, used if type(used) is int and used >= 0 else (price if pages else 0)
        except httpx.TimeoutException as exc:
            log.warning("web extract failed: %s", type(exc).__name__)
            return "timeout", {}, price
        except Exception as exc:
            log.warning("web extract failed: %s", type(exc).__name__)
            return "failed", {}, price


class DayCredits:
    """The credits one key may use in a day (UTC), counted in this process's memory: a guard against a burst."""

    def __init__(self, limit: Callable[[], int], now: Callable[[], float] = time.time):
        self.limit, self.now = limit, now
        self._lock = threading.Lock()
        self._day, self.used = 0, 0

    def _today(self) -> None:
        day = int(self.now() // 86400)
        if day != self._day:
            self._day, self.used = day, 0

    def take(self, credits: int) -> bool:
        """Count ``credits`` when the day still has room for them; False when it has not."""
        with self._lock:
            self._today()
            if self.used + credits > self.limit():
                return False
            self.used += credits
            return True

    def add(self, credits: int) -> None:
        """Put right what was counted: the service's own number less the price taken, or a search not made."""
        with self._lock:
            self._today()
            self.used = max(0, self.used + credits)


class _Key:
    """One key of the search service: its depth, and until when it is not asked after a refusal."""

    def __init__(self, name: str, depth: str, key: Callable[[], str]):
        self.name, self.depth, self.key = name, depth, key
        self.refused_until = 0.0


def no_web(why: str, **more: Any) -> dict:
    """The outcome of a question for which no page is read, and why."""
    return {"results": [], "note": {"search": None, "why": why, "returned": 0, "read": 0,
                                    "dropped": {"unusable": 0, "site": 0, "gate": 0}, "credits": 0, "seconds": 0.0, **more}}


class WebSearch:
    """What the process holds for the web inside the answer: the client, the two keys and their counts."""

    def __init__(self, client: Any = None, now: Callable[[], float] = time.time, sites: Sites = SITES):
        self.client = client if client is not None else Client()
        self.now, self.sites = now, sites
        self.paid = _Key("paid", "advanced", lambda: settings.TAVILY_PAID_API_KEY)
        self.second = _Key("second", "basic", lambda: settings.TAVILY_API_KEY)
        self.paid_day = DayCredits(lambda: settings.WEB_PAID_CREDITS_PER_DAY, now=now)
        self.second_pace = Searches(lambda: self.client.usage(settings.TAVILY_API_KEY), now=now)
        self._lock = threading.Lock()

    @property
    def configured(self) -> bool:
        return bool(self.paid.key() or self.second.key())

    def question(self) -> "Question":
        """One question's search: started by ``retrieve``, waited for by ``web_pages`` (answer_graph)."""
        return Question(self)

    def _reserve(self, key: _Key) -> Any:
        """Room for one search of this key, counted as it is given; None when it has none."""
        if key is self.paid:
            return DEPTH_CREDITS[key.depth] if self.paid_day.take(DEPTH_CREDITS[key.depth]) else None
        return self.second_pace.reserve()

    def _release(self, key: _Key, reserved: Any) -> None:
        if key is self.paid:
            self.paid_day.add(-reserved)
        else:
            self.second_pace.release(reserved)

    def find(self, question: str, also: Optional[str] = None) -> dict:
        """{"results": the pages kept, "note": what ran and what it gave}. ``also`` is the question's
        other-language text, for the gate only: the query is the question."""
        started = time.monotonic()
        seconds = float(settings.WEB_ANSWER_SEARCH_TIMEOUT_SECONDS)

        def ended(outcome: dict) -> dict:
            outcome["note"]["seconds"] = round(time.monotonic() - started, 3)
            return outcome

        query = " ".join(f"{question} {settings.WEB_QUERY_SUFFIX}".split())
        why = "no_key"
        for key in (self.paid, self.second):
            if not key.key():
                continue
            with self._lock:
                paused = self.now() < key.refused_until
            if paused:
                why = "refused"
                continue
            reserved = self._reserve(key)
            if reserved is None:
                why = "not_allowed"
                continue
            left = seconds - (time.monotonic() - started)
            state, raw, credits = self.client.search(key.key(), query, key.depth, self.sites.left_out(), max(1.0, left))
            if state in ("refused", "rate_limited"):        # no search was made: the next key is asked
                self._release(key, reserved)
                if state == "refused":
                    with self._lock:
                        key.refused_until = self.now() + settings.WEB_REFUSED_PAUSE_SECONDS
                    log.warning("web search refused: the %s key is not asked for %d s", key.name, settings.WEB_REFUSED_PAUSE_SECONDS)
                why = state
                continue
            if key is self.paid:                            # the service's own number in place of the price taken
                self.paid_day.add(credits - reserved)
            if state != "ok":
                return ended(no_web(state, search=key.depth, credits=credits))
            pages, dropped = keep(raw, words_that_matter(question, also), self.sites)
            note = {"search": key.depth, "why": None if pages else ("no_result" if not raw else "none_kept"),
                    "returned": len(raw), "read": len(pages), "dropped": dropped, "credits": credits, "seconds": 0.0}
            return ended({"results": pages, "note": note})
        return ended(no_web(why))


    # ----------------------------------------------------------------------- the deep mode (app/deep.py)
    def paid_ready(self) -> Optional[str]:
        """Why the paid key cannot be asked now ("no_key", "refused": stopped after a refusal), or None when
        it can. The deep mode asks that key only."""
        if not self.paid.key():
            return "no_key"
        with self._lock:
            return "refused" if self.now() < self.paid.refused_until else None

    def _paid_call(self, price: int, call: Callable[[], tuple]) -> tuple:
        """One request with the paid key, its credits counted in the key's day: (state, what it gave, the
        credits used). "not_allowed" when the day has no room; after a refusal the key is stopped, as in
        ``find``."""
        why = self.paid_ready()
        if why:
            return why, None, 0
        if not self.paid_day.take(price):
            return "not_allowed", None, 0
        state, given, credits = call()
        if state in ("refused", "rate_limited"):
            self.paid_day.add(-price)
            if state == "refused":
                with self._lock:
                    self.paid.refused_until = self.now() + settings.WEB_REFUSED_PAUSE_SECONDS
                log.warning("web search refused: the paid key is not asked for %d s", settings.WEB_REFUSED_PAUSE_SECONDS)
            return state, None, 0
        self.paid_day.add(credits - price)
        return state, given, credits

    def search_paid(self, query: str, words: frozenset, timeout: float) -> dict:
        """One "advanced" search of the paid key for a query written for a deep question:
        {"results": the pages kept (``keep``), "note": what ran}, as ``find`` gives it."""
        started = time.monotonic()
        depth = self.paid.depth
        state, raw, credits = self._paid_call(
            DEPTH_CREDITS[depth], lambda: self.client.search(self.paid.key(), query, depth, self.sites.left_out(), timeout))
        if state != "ok":
            outcome = no_web(state, search=depth if credits else None, credits=credits)
        else:
            pages, dropped = keep(raw, words, self.sites)
            outcome = {"results": pages,
                       "note": {"search": depth, "why": None if pages else ("no_result" if not raw else "none_kept"),
                                "returned": len(raw), "read": len(pages), "dropped": dropped, "credits": credits, "seconds": 0.0}}
        outcome["note"]["seconds"] = round(time.monotonic() - started, 3)
        return outcome

    def open_pages(self, urls: list, timeout: float) -> tuple[str, dict, int]:
        """The pages of these addresses opened whole (``Client.extract``), with the paid key:
        (state, {address: text}, the credits used)."""
        depth = settings.DEEP_EXTRACT_DEPTH
        state, pages, credits = self._paid_call(
            EXTRACT_CREDITS_FOR_FIVE[depth], lambda: self.client.extract(self.paid.key(), urls, depth, timeout))
        return state, pages or {}, credits


def short_title(title: Any) -> str:
    """A web page's title as a response shows it: WEB_TITLE_SHOWN_CHARS at most, cut at a word, with "…". A
    site's banner text often follows the page's own title. No writer and no check is given a title, whole or cut:
    it is not evidence (answer_format's note); the deep mode's grader reads it, to tell what a page is about."""
    text = " ".join(str(title or "").split())
    limit = max(8, settings.WEB_TITLE_SHOWN_CHARS)
    if len(text) <= limit:
        return text
    cut = text[:limit - 1]
    if " " in cut[limit // 2:]:
        cut = cut[:cut.rindex(" ")]
    return cut.rstrip(" ,;:.-–—|·") + "…"


class Question:
    """One question's search, for one request. ``start`` returns at once; ``wait`` gives the outcome."""

    def __init__(self, service: WebSearch):
        self._service = service
        self._done = threading.Event()
        self._outcome: Optional[dict] = None
        self._started = False

    def start(self, question: str, also: Optional[str] = None, in_scope: Optional[bool] = None) -> None:
        """Start the search, unless the rewriting step said the question is out of scope. Once for a request."""
        if self._started:
            return
        self._started = True
        if in_scope is False:
            self._outcome = no_web("out_of_scope")
            self._done.set()
            return

        def run() -> None:
            try:
                self._outcome = self._service.find(question, also)
            except Exception as exc:                # never the answer's problem: it is written without the web
                log.warning("web search failed: %s", type(exc).__name__)
                self._outcome = no_web("failed")
            finally:
                self._done.set()

        threading.Thread(target=run, name="web-search", daemon=True).start()

    def wait(self, gone: Optional[threading.Event] = None) -> dict:
        """The outcome, waited for at most the search's own time and a margin; "timeout" past it, and
        "nobody_waiting" when the answer is no longer wanted."""
        if not self._started:
            return no_web("not_started")
        deadline = time.monotonic() + settings.WEB_ANSWER_SEARCH_TIMEOUT_SECONDS + WAIT_MARGIN_SECONDS
        while not self._done.wait(0.02):
            if gone is not None and gone.is_set():
                return no_web("nobody_waiting")
            if time.monotonic() > deadline:
                return no_web("timeout")
        return self._outcome or no_web("failed")


# What ``wait`` adds to the search's timeout: the read of the second key's usage (at most once in five
# minutes, WEB_USAGE_TIMEOUT_SECONDS) and a refused request before the search that is made.
WAIT_MARGIN_SECONDS = settings.WEB_USAGE_TIMEOUT_SECONDS + 2.0
