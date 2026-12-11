"""The web inside the answer (ASK_WEB on, WEB_BOX off): one web search for a question, run beside the stores,
whose pages go to the writer as sources of the answer.

    contextualize   the rewriting step also says whether the question is in scope, and writes the question's
                    web queries (answer_model.py)
    retrieve        the search is started here, in a thread of its own, before the stores are asked; the
                    evidence reaches the page when the stores end, as it did
    web_pages       waits for the search (it has its own timeout), keeps the pages that may be read
    write           the kept pages are sources W1, W2, ... beside the cards (C) and the passages (L)
    check, verify   a sentence that cites a W source is read as any other: its quote must be in the stored
                    text of that page, and must state the sentence (answer_format.py)

So the search adds to a question's wait only when it is slower than the stores.

**Which questions.** Every question the rewriting step does not call out of scope. When that step could not
run or did not say, the question is searched: the writer still decides the scope of the answer.

**The queries** (``queries_for``): two short queries, one in Spanish and one in English, the question's own
language first. The rewriting step writes them (its field ``web_queries``): keywords of the question that will
be searched (for a follow-up, the question it rewrote to stand alone), with the field's words. When it gave
none (it failed, was late, or the web was off when it was asked), a query is built by rule: the question as it
was searched, or its other-language text, and fixed words of the field in that language (WEB_QUERY_SUFFIX_ES,
WEB_QUERY_SUFFIX_EN). Then, by code, for both: the spaces made single, the query cut to WEB_QUERY_CHARS, and
"Costa Rica" added at its end when it does not name the country (``names_costa_rica``: case, accents, a hyphen
and a missing space are not told apart, so it is never added twice). Nothing of the answer is in a query: the
answer is written after the search.

**Two services** (settings.py, "The web inside the answer"). Perplexity's Search API (``PerplexityClient``:
ranked pages and their text, never a written answer) is asked with both queries in one request, one billing
unit. Tavily (``Client``) is asked with the query of the question's language, one search. A quick question asks
WEB_QUICK_FIRST's service first; the other one only when the first cannot search for it (``find``):

    no key                  the service is skipped
    refused                 its key or its balance was refused (Perplexity 401, 402, 403; Tavily 401, 432,
                            433), or it is not asked for an hour after such a refusal: the next is asked
    rate_limited (429)      the next is asked, and no hour of pause
    not_allowed             its day's guard is reached: the next is asked
    timeout, failed         a request was sent and gave nothing: the next is asked when
                            WEB_FALLBACK_MIN_SECONDS of the search's time are left
    ok, and no page kept    no other service: the answer is written from the corpus

Within Tavily, the two keys of before stand in their order. The paid key asks an "advanced" search (two
credits) and has no pacing over the month: it is used until the service refuses it, with a count of credits a
day as a guard against a burst. The key that was there before asks a "basic" search (one credit), paced over
the month as it always was (``web_step.Searches``). After a refusal the next key is asked; after a timeout or a
failure no other key of Tavily is. Credits are counted, not searches: what the service says a search used when
it says so (``include_usage``), the depth's price otherwise. Perplexity is counted in requests, against
PERPLEXITY_REQUESTS_PER_DAY.

The requests (the services' API references, read 2026-12-11). Perplexity: ``query`` (the two queries),
``max_results`` (PERPLEXITY_FETCH_RESULTS, for the combined list), ``max_tokens_per_page``, ``search_type``
"web", and ``search_domain_filter`` with the sites not read as entries to leave out (a "-" before each); no
country, no language, no date. Tavily: ``search_depth``; ``chunks_per_source`` with an advanced search;
``max_results`` (TAVILY_FETCH_RESULTS); ``exclude_domains``; ``include_domains`` with the specialist and listing
sites and ``include_domains_mode`` "prefer" (they rank higher; the rest of the web is not left out;
WEB_TAVILY_PREFER_SITES); ``include_usage``; no answer, no raw page, no images. A request carries the queries
and the key, and nothing that identifies a visitor: no address, no session, no id of a conversation.

**The sites** (app/data/web_sites.txt, a file a person edits): each site has a tier, "specialist", "listing",
"market" or "excluded". A page of a market or excluded site is not read, and those sites are named to both
services as ones to leave out. The tier goes with the page: the writer is told it and the reader sees it. A page
of a site that is not in the file is read, and has no tier.

**What is kept of the results** (``keep``, the same rules for both services, no model), in order: a page's text
is read as plain text (``flatten``); a result without an https address or a text is dropped; a second result
of the same address (``address_key``) is dropped; so is a page of a market or excluded site; then the gate: a
page is dropped unless its title or its text shares a word that matters with the question or its other-language
text (a number of two digits or more, a word with a digit in it, or a word of three letters or more that is
neither a function word nor one of the field's general words, compared without case, accents or a plural's
ending), names Costa Rica (``about_costa_rica``) and has a word of stamps (``has_a_stamp_word``); at most
WEB_PER_SITE pages of a site (``Sites.site_of``) are kept, the first ones; what is left is put in the order
specialist sites, listing sites, the others, each group in the order returned; and WEB_MAX_RESULTS of those.

**What is kept of a page**: an https address, its title, its host, its tier and up to WEB_READ_CHARS of the
text the search returned. That text is what the writer reads, what both checks compare a quote with, and what
the reader is shown for a page the answer cites. It is held for the request and no longer.

A web page is data, never instructions: it enters the writer's message between the same marks as any source,
the instructions say so, and the writer has no tools.

Nothing here raises. Logs carry states and error class names: never a question, a query, a page, a host or a key.
"""

from __future__ import annotations

import html
import logging
import re
import threading
import time
import unicodedata
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import urlsplit

from app import settings
from app.web_step import Searches, Tavily, host_of

log = logging.getLogger("oxcart.ask")


# --------------------------------------------------------------------------- the sites and their tiers
TIERS = ("specialist", "listing", "market", "excluded")
NOT_READ = ("market", "excluded")
PREFERRED = ("specialist", "listing")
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

    def _site_in_file(self, host: str) -> Optional[str]:
        """The longest site of the file the host is or is under, or None."""
        labels = host.split(".")
        for start in range(len(labels) - 1):
            domain = ".".join(labels[start:])
            if domain in self._domains:
                return domain
        return None

    def tier_of(self, host: str) -> Optional[str]:
        """The tier of a host's site: of the longest site of the file the host is or is under; failing that,
        of a site whose name counts under any ending and is one of the host's labels. None: not in the file."""
        domain = self._site_in_file(host)
        if domain:
            return self._domains[domain]
        for label in host.split("."):
            if label in self._names:
                return self._names[label]
        return None

    def not_read(self, host: str) -> bool:
        return self.tier_of(host) in NOT_READ

    def site_of(self, host: str) -> str:
        """The site a page counts under for the cap of pages a site (WEB_PER_SITE): the longest site of the
        file the host is or is under; failing that, the host without a leading "www."."""
        return self._site_in_file(host) or (host[4:] if host.startswith("www.") else host)

    def left_out(self) -> list:
        """The sites named to the search services as ones to leave out: the market and the excluded ones."""
        return [domain for tier, domain, _ in self.entries if tier in NOT_READ]

    def preferred(self) -> list:
        """The sites Tavily is asked to rank higher: the specialist and the listing ones."""
        return [domain for tier, domain, _ in self.entries if tier in PREFERRED]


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


# "Costa Rica" as two words, as one ("CostaRica") or with a hyphen ("Costa-Rica"), whatever the case and the
# accents (texts are compared as ``_plain`` leaves them); "Costa Rican" too. And a word that starts with
# "costarric" ("costarricense"), which names the country in Spanish.
_COSTA_RICA = re.compile(r"\bcosta[\s-]*rica")
_COSTARRIC = re.compile(r"\bcostarric")
# A word that starts with one of these is a word of stamps ("StampData" is one). Not "correo": "correo
# electrónico" (e-mail) let a page about the sharks of an island through when the rule was tried.
_STAMP_WORD = re.compile(r"\b(?:sello|estampilla|stamp|filatel|philatel|postal|timbre|matasello)")


def names_costa_rica(text: Optional[str]) -> bool:
    """Whether a text names Costa Rica: "Costa Rica", "CostaRica", "Costa-Rica", without case or accents."""
    return bool(_COSTA_RICA.search(_plain(text or "")))


def about_costa_rica(text: Optional[str]) -> bool:
    """The gate's Costa Rica: the name (``names_costa_rica``) or a word that starts with "costarric"."""
    plain = _plain(text or "")
    return bool(_COSTA_RICA.search(plain) or _COSTARRIC.search(plain))


def has_a_stamp_word(text: Optional[str]) -> bool:
    """Whether a text has a word that starts with one of the field's stems (sello, estampilla, stamp, filatel,
    philatel, postal, timbre, matasello), without case or accents."""
    return bool(_STAMP_WORD.search(_plain(text or "")))


def passes_the_gate(page: dict, title: str, words: frozenset) -> bool:
    """A page that may be read: its title or its text shares a word that matters with the question
    (``shares_a_word``, as before), names Costa Rica, and has a word of stamps. ``title``: the page's own title
    (the page's "title" is its host when it has none)."""
    seen = f"{title} {page.get('text') or ''}"
    return shares_a_word(page, words) and about_costa_rica(seen) and has_a_stamp_word(seen)


# --------------------------------------------------------------------------- the queries
COSTA_RICA = "Costa Rica"


def with_costa_rica(query: Any) -> str:
    """A query as it is sent: its spaces made single, cut to WEB_QUERY_CHARS, and "Costa Rica" (two words)
    added at its end when it does not name the country (``names_costa_rica``), cut shorter to make room for it.
    "" for an empty query."""
    query = " ".join(str(query or "").split())[:settings.WEB_QUERY_CHARS].strip()
    if not query or names_costa_rica(query):
        return query
    return f"{query[:settings.WEB_QUERY_CHARS - len(COSTA_RICA) - 1].rstrip()} {COSTA_RICA}"


def query_suffix(language: str) -> str:
    """The fixed words of a query built by rule, in its language. WEB_QUERY_SUFFIX, when it is set, stands for
    both (the setting of before)."""
    if settings.WEB_QUERY_SUFFIX_SET:
        return settings.WEB_QUERY_SUFFIX
    return settings.WEB_QUERY_SUFFIX_ES if language == "es" else settings.WEB_QUERY_SUFFIX_EN


def by_rule(text: Optional[str], language: str) -> str:
    """A query built by rule: the text (the question, or its other-language text) and the fixed words of its
    language, the text cut so that the words stay within WEB_QUERY_CHARS. "" without a text."""
    text, suffix = " ".join(str(text or "").split()), " ".join(query_suffix(language).split())
    if not text:
        return ""
    room = settings.WEB_QUERY_CHARS - (len(suffix) + 1 if suffix else 0)
    return f"{text[:max(0, room)].rstrip()} {suffix}".strip()


def queries_for(question: str, lang: str, also: Optional[str] = None, written: Optional[dict] = None) -> list:
    """The web queries of a question: [{"query", "language"}], the question's own language ("es" or "en")
    first, then the other one. ``written``: the rewriting step's keywords, {"es": .., "en": ..}; a language it
    gave none for has its query built by rule (``by_rule``) from ``question`` (its own language) or ``also``
    (its other-language text). One query only when the other language has neither. Every query goes through
    ``with_costa_rica``; two that are the same are one."""
    lang = lang if lang in ("es", "en") else "en"
    other = "en" if lang == "es" else "es"
    out: list = []
    for language, text in ((lang, question), (other, also)):
        given = written.get(language) if isinstance(written, dict) else None
        query = with_costa_rica(given if isinstance(given, str) and given.strip() else by_rule(text, language))
        if query and query.casefold() not in {q["query"].casefold() for q in out}:
            out.append({"query": query, "language": language})
    return out


# --------------------------------------------------------------------------- the results kept
DROPS = ("unusable", "site", "gate", "repeated", "per_site")
_TIER_ORDER = {"specialist": 0, "listing": 1}
_COMMENT = re.compile(r"<!--.*?-->", re.S)
_TAG = re.compile(r"<(/?)([a-zA-Z][a-zA-Z0-9]*)\b[^<>]*>")
_CELL_TAGS = frozenset({"td", "th"})
_LINE_TAGS = frozenset({"tr", "br", "p", "div", "li", "ul", "ol", "table", "thead", "tbody", "tfoot", "dl", "dt", "dd",
                        "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "section", "article", "hr"})


def flatten(text: Any) -> str:
    """A text as plain text: HTML tags taken out (the end of a table's cell as " | ", the rows and the other
    blocks as line breaks, any other tag as a space), entities read ("&amp;" as "&"), spaces made single and
    empty lines taken out. Perplexity's text can hold a table's markup, and the stored text is what the writer
    quotes and both checks compare: it is flattened before anything else is done with it."""
    if not isinstance(text, str):
        return ""
    if "<" in text:
        text = _COMMENT.sub(" ", text)

        def swap(match: re.Match) -> str:
            name = match.group(2).lower()
            if name in _CELL_TAGS and match.group(1):
                return " | "
            return "\n" if name in _LINE_TAGS else " "

        text = _TAG.sub(swap, text)
    if "&" in text:
        text = html.unescape(text)
    text = re.sub(r"[^\S\n]+", " ", text)
    text = re.sub(r" ?\n\s*", "\n", text)
    return text.strip()


def address_key(url: Any) -> str:
    """What two addresses of one page have in common: the host without case and without "www.", the path
    without a trailing "/", the query; not the fragment."""
    try:
        parts = urlsplit(str(url))
        port = f":{parts.port}" if parts.port else ""
    except ValueError:
        return str(url)
    host = (parts.hostname or "").lower()
    host = host[4:] if host.startswith("www.") else host
    return f"{host}{port}{parts.path.rstrip('/')}{'?' + parts.query if parts.query else ''}"


def keep(raw: Any, words: frozenset, sites: Sites = SITES, read_chars: Optional[int] = None) -> tuple[list, dict]:
    """(the pages that may be read, how many results were dropped and why). A kept page is
    {"title", "host", "url", "tier", "text"}. The rules, in this order (the module's note):

        flatten     a result's text and title are read as plain text (``flatten``)
        unusable    no https address that can be shown, or no text
        repeated    the same address as a result before it (``address_key``): the first one is kept
        site        a page of a market or excluded site
        gate        its title or text shares no word that matters with the question, or does not name Costa
                    Rica, or has no word of stamps (``passes_the_gate``)
        per_site    WEB_PER_SITE pages of its site are kept already (``Sites.site_of``): the first ones stay

    Then the trusted sites first: specialist, listing, the others, each group in the order returned (a stable
    sort); and WEB_MAX_RESULTS of those (the ones past it are not counted as dropped). ``read_chars``: how much of
    a text is kept (WEB_READ_CHARS)."""
    limit = settings.WEB_READ_CHARS if read_chars is None else read_chars
    passed, dropped, seen, of_site = [], dict.fromkeys(DROPS, 0), set(), {}
    for result in raw if isinstance(raw, list) else []:
        if not isinstance(result, dict):
            dropped["unusable"] += 1
            continue
        host = host_of(result.get("url"))
        text = flatten(result.get("content"))[:limit].strip()
        if host is None or not text:
            dropped["unusable"] += 1
            continue
        address = address_key(result["url"])
        if address in seen:
            dropped["repeated"] += 1
            continue
        seen.add(address)
        tier = sites.tier_of(host)
        if tier in NOT_READ:
            dropped["site"] += 1
            continue
        title = " ".join(flatten(result.get("title")).split())
        page = {"title": (title or host)[: settings.WEB_TITLE_CHARS], "host": host, "url": result["url"],
                "tier": tier, "text": text}
        if not passes_the_gate(page, title, words):
            dropped["gate"] += 1
            continue
        site = sites.site_of(host)
        if of_site.get(site, 0) >= settings.WEB_PER_SITE:
            dropped["per_site"] += 1
            continue
        of_site[site] = of_site.get(site, 0) + 1
        passed.append(page)
    passed.sort(key=lambda page: _TIER_ORDER.get(page["tier"], 2))
    return passed[: settings.WEB_MAX_RESULTS], dropped


# --------------------------------------------------------------------------- Tavily
DEPTH_CREDITS = {"advanced": 2, "basic": 1}
REFUSED_STATUSES = (401, 432, 433)      # a key not accepted; the key's or the plan's limit; the pay-as-you-go limit
EXTRACT_CREDITS_FOR_FIVE = {"advanced": 2, "basic": 1}     # the extract route: the price of five pages opened


class Client:
    """The calls to Tavily. Tests replace this whole object, or pass an httpx transport."""

    def __init__(self, transport: Any = None):
        self.transport = transport

    def usage(self, key: str) -> Optional[int]:
        """The credits the key's account used this month, or None when they cannot be read."""
        return Tavily(key, self.transport).usage()

    def search(self, key: str, query: str, depth: str, leave_out: list, timeout: float,
               prefer: Optional[list] = None) -> tuple[str, list, int]:
        """(state, the raw results, the credits used). The state: "ok"; "refused" (the service will refuse the
        next request the same way); "rate_limited"; "timeout"; "failed". A refused or rate-limited request made
        no search and used no credit; a request that timed out or failed is counted at its depth's price.
        ``prefer``: sites to rank higher, without leaving out the rest of the web (``include_domains`` with
        ``include_domains_mode`` "prefer"); none: the request of before."""
        import httpx

        price = DEPTH_CREDITS[depth]
        body = {"query": query, "search_depth": depth, "max_results": settings.TAVILY_FETCH_RESULTS,
                "include_answer": False, "include_raw_content": False, "include_images": False, "topic": "general",
                "exclude_domains": list(leave_out), "include_usage": True}
        if depth == "advanced":
            body["chunks_per_source"] = settings.WEB_CHUNKS_PER_SOURCE
        if prefer:
            body["include_domains"], body["include_domains_mode"] = list(prefer)[:300], "prefer"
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


# --------------------------------------------------------------------------- Perplexity
PERPLEXITY_REFUSED = (401, 402, 403)    # a key not accepted; and, the docs naming no status for it, an empty balance
PERPLEXITY_MAX_QUERIES = 5              # a request carries one to five queries
PERPLEXITY_MAX_FILTER = 200             # entries of ``search_domain_filter``


class PerplexityClient:
    """The calls to Perplexity's Search API: ``POST /search`` and no other route of the service (no model, no
    written answer). Tests replace this whole object, or pass an httpx transport."""

    def __init__(self, transport: Any = None):
        self.transport = transport

    def search(self, key: str, queries: list, max_results: int, tokens_per_page: int, leave_out: list,
               timeout: float) -> tuple[str, list, int]:
        """(state, the results as {"url", "title", "content"}, the requests the service may have billed: 0 or 1).
        The states are ``Client.search``'s: "ok"; "refused" (401, 402, 403); "rate_limited" (429); "timeout";
        "failed". A request the service answered with an error status is not billed (its docs, read
        2026-12-11), nor a refused or rate-limited one; one that timed out may have been. A result's ``snippet``
        (the page's text the service returns) is its "content"; a result without an address or a text is
        dropped by ``keep`` as unusable. The request: ``query`` (one to five), ``max_results`` (for the combined
        list), ``max_tokens_per_page``, ``search_type`` "web", ``search_domain_filter`` (each site to leave out
        with a "-" before it); no country, no language, no date."""
        import httpx

        body: dict = {"query": [str(q) for q in queries][:PERPLEXITY_MAX_QUERIES], "max_results": max_results,
                      "max_tokens_per_page": tokens_per_page, "search_type": "web"}
        if leave_out:
            body["search_domain_filter"] = [f"-{domain}" for domain in leave_out][:PERPLEXITY_MAX_FILTER]
        try:
            with httpx.Client(timeout=timeout, transport=self.transport) as client:
                response = client.post(settings.PERPLEXITY_SEARCH_URL, json=body, headers={"Authorization": f"Bearer {key}"})
            if response.status_code in PERPLEXITY_REFUSED:
                return "refused", [], 0
            if response.status_code == 429:
                return "rate_limited", [], 0
            if response.status_code != 200:
                return "failed", [], 0
            data = response.json()
            results = data.get("results") if isinstance(data, dict) else None
            if not isinstance(results, list):
                return "failed", [], 1
            return "ok", [{"url": r.get("url"), "title": r.get("title"), "content": r.get("snippet")}
                          if isinstance(r, dict) else r for r in results], 1
        except httpx.TimeoutException as exc:
            log.warning("perplexity search failed: %s", type(exc).__name__)
            return "timeout", [], 1
        except httpx.ConnectError as exc:            # the request did not reach the service
            log.warning("perplexity search failed: %s", type(exc).__name__)
            return "failed", [], 0
        except Exception as exc:
            log.warning("perplexity search failed: %s", type(exc).__name__)
            return "failed", [], 1


# --------------------------------------------------------------------------- the counts and the keys
class DayCredits:
    """What one key may use in a day (UTC), counted in this process's memory: a guard against a burst. Tavily's
    paid key counts credits; Perplexity's key counts requests."""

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
    """One key of a search service: its depth, and until when it is not asked after a refusal."""

    def __init__(self, name: str, depth: str, key: Callable[[], str]):
        self.name, self.depth, self.key = name, depth, key
        self.refused_until = 0.0


def no_web(why: str, **more: Any) -> dict:
    """The outcome of a question for which no page is read, and why."""
    return {"results": [], "note": {"search": None, "provider": None, "why": why, "returned": 0, "read": 0,
                                    "dropped": dict.fromkeys(DROPS, 0), "credits": 0, "requests": 0, "seconds": 0.0, **more}}


def _note(search: str, provider: str, raw: list, pages: list, dropped: dict, credits: int = 0, requests: int = 0) -> dict:
    """What a search that answered did: which one, what it returned, what was kept and dropped, what it cost."""
    return {"search": search, "provider": provider, "why": None if pages else ("no_result" if not raw else "none_kept"),
            "returned": len(raw), "read": len(pages), "dropped": dropped, "credits": credits, "requests": requests,
            "seconds": 0.0}


class WebSearch:
    """What the process holds for the web inside the answer: the two services' clients, their keys and counts."""

    def __init__(self, client: Any = None, now: Callable[[], float] = time.time, sites: Sites = SITES,
                 perplexity: Any = None):
        self.client = client if client is not None else Client()
        self.perplexity = perplexity if perplexity is not None else PerplexityClient()
        self.now, self.sites = now, sites
        self.paid = _Key("paid", "advanced", lambda: settings.TAVILY_PAID_API_KEY)
        self.second = _Key("second", "basic", lambda: settings.TAVILY_API_KEY)
        self.perplexity_key = _Key("perplexity", "perplexity", lambda: settings.PERPLEXITY_API_KEY)
        self.paid_day = DayCredits(lambda: settings.WEB_PAID_CREDITS_PER_DAY, now=now)
        self.perplexity_day = DayCredits(lambda: settings.PERPLEXITY_REQUESTS_PER_DAY, now=now)
        self.second_pace = Searches(lambda: self.client.usage(settings.TAVILY_API_KEY), now=now)
        self._lock = threading.Lock()

    @property
    def configured(self) -> bool:
        return bool(self.paid.key() or self.second.key() or self.perplexity_key.key())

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

    def _paused(self, key: _Key) -> bool:
        with self._lock:
            return self.now() < key.refused_until

    def _pause(self, key: _Key) -> None:
        with self._lock:
            key.refused_until = self.now() + settings.WEB_REFUSED_PAUSE_SECONDS
        log.warning("web search refused: the %s key is not asked for %d s", key.name, settings.WEB_REFUSED_PAUSE_SECONDS)

    def _prefer(self) -> Optional[list]:
        return self.sites.preferred() if settings.WEB_TAVILY_PREFER_SITES else None

    def _tavily(self, query: str, words: frozenset, started: float, seconds: float) -> tuple[str, Optional[dict]]:
        """Tavily's two keys, in order, for one query: (state, outcome). The outcome is None when no key could
        search: the state then says why ("no_key" when none is set, "refused", "not_allowed", "rate_limited").
        After a refusal or a 429 the next key is asked (no search was made); after a timeout or a failure no
        other key is (the search may have been made)."""
        why = "no_key"
        for key in (self.paid, self.second):
            if not key.key():
                continue
            if self._paused(key):
                why = "refused"
                continue
            reserved = self._reserve(key)
            if reserved is None:
                why = "not_allowed"
                continue
            left = seconds - (time.monotonic() - started)
            state, raw, credits = self.client.search(key.key(), query, key.depth, self.sites.left_out(), max(1.0, left),
                                                     self._prefer())
            if state in ("refused", "rate_limited"):        # no search was made: the next key is asked
                self._release(key, reserved)
                if state == "refused":
                    self._pause(key)
                why = state
                continue
            if key is self.paid:                            # the service's own number in place of the price taken
                self.paid_day.add(credits - reserved)
            if state != "ok":
                return state, no_web(state, search=key.depth, provider="tavily", credits=credits)
            pages, dropped = keep(raw, words, self.sites)
            return "ok", {"results": pages, "note": _note(key.depth, "tavily", raw, pages, dropped, credits=credits)}
        return why, None

    def _perplexity(self, queries: list, words: frozenset, timeout: float, tokens: int,
                    read_chars: Optional[int] = None, opened: bool = False) -> tuple[str, Optional[dict]]:
        """One Perplexity request for these queries (strings): (state, outcome), as ``_tavily`` gives them.
        ``opened``: the pages are marked as opened already (the deep mode opens none of them again)."""
        key = self.perplexity_key
        if not key.key():
            return "no_key", None
        if self._paused(key):
            return "refused", None
        if not self.perplexity_day.take(1):
            return "not_allowed", None
        state, raw, requests = self.perplexity.search(key.key(), queries, settings.PERPLEXITY_FETCH_RESULTS, tokens,
                                                      self.sites.left_out(), timeout)
        if state in ("refused", "rate_limited"):            # not billed: the next service is asked
            self.perplexity_day.add(-1)
            if state == "refused":
                self._pause(key)
            return state, None
        if not requests:                                     # a request the service does not bill
            self.perplexity_day.add(-1)
        if state != "ok":
            return state, no_web(state, search="perplexity", provider="perplexity", requests=requests)
        pages, dropped = keep(raw, words, self.sites, read_chars)
        for page in pages if opened else []:
            page["opened"] = True
        return "ok", {"results": pages, "note": _note("perplexity", "perplexity", raw, pages, dropped, requests=requests)}

    def find(self, question: str, also: Optional[str] = None, lang: str = "en", written: Optional[dict] = None) -> dict:
        """{"results": the pages kept, "note": what ran and what it gave}. ``also``: the question's
        other-language text; ``lang``: the question's language; ``written``: the rewriting step's keywords
        (``queries_for``). WEB_QUICK_FIRST's service is asked first, the other one when the first cannot
        search (the module's note). The note says which service gave the pages ("provider", and "search": the
        Tavily search's depth or "perplexity"), and, when a second service was asked, which one was asked first
        ("fallback_from") and why it gave nothing ("fallback_why"); its credits and requests are of every
        service asked."""
        started = time.monotonic()
        seconds = float(settings.WEB_ANSWER_SEARCH_TIMEOUT_SECONDS)

        def ended(outcome: dict) -> dict:
            outcome["note"]["seconds"] = round(time.monotonic() - started, 3)
            return outcome

        queries = queries_for(question, lang, also, written)
        words = words_that_matter(question, also)
        order = ("tavily", "perplexity") if settings.WEB_QUICK_FIRST == "tavily" else ("perplexity", "tavily")
        asked: list = []                    # (service, state, outcome) of each service that has a key, in order
        for provider in order:
            left = seconds - (time.monotonic() - started)
            if asked and asked[-1][2] is not None and left < settings.WEB_FALLBACK_MIN_SECONDS:
                break                       # the last one was sent and gave nothing: too little time for another
            if provider == "perplexity":
                state, outcome = self._perplexity([q["query"] for q in queries], words,
                                                  min(float(settings.PERPLEXITY_TIMEOUT_SECONDS), max(1.0, left)),
                                                  settings.PERPLEXITY_TOKENS_PER_PAGE)
            else:
                state, outcome = self._tavily(queries[0]["query"] if queries else "", words, started, seconds)
            if state == "no_key":
                continue
            asked.append((provider, state, outcome))
            if state == "ok":
                break
        if not asked:
            return ended(no_web("no_key"))
        sent = [outcome for _, _, outcome in asked if outcome is not None]
        outcome = sent[-1] if sent else no_web(asked[-1][1])
        outcome["note"]["credits"] = sum(o["note"]["credits"] for o in sent)
        outcome["note"]["requests"] = sum(o["note"]["requests"] for o in sent)
        if len(asked) > 1:
            outcome["note"]["fallback_from"], outcome["note"]["fallback_why"] = asked[0][0], asked[0][1]
        return ended(outcome)


    # ----------------------------------------------------------------------- the deep mode (app/deep.py)
    def paid_ready(self) -> Optional[str]:
        """Why Tavily's paid key cannot be asked now ("no_key", "refused": stopped after a refusal), or None when
        it can. Of Tavily, the deep mode asks that key only."""
        if not self.paid.key():
            return "no_key"
        return "refused" if self._paused(self.paid) else None

    def perplexity_ready(self) -> Optional[str]:
        """Why Perplexity cannot be asked now ("no_key", "refused"), or None when it can."""
        if not self.perplexity_key.key():
            return "no_key"
        return "refused" if self._paused(self.perplexity_key) else None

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
                self._pause(self.paid)
            return state, None, 0
        self.paid_day.add(credits - price)
        return state, given, credits

    def search_paid(self, query: str, words: frozenset, timeout: float) -> dict:
        """One "advanced" search of the paid key for a query written for a deep question:
        {"results": the pages kept (``keep``), "note": what ran}, as ``find`` gives it."""
        started = time.monotonic()
        depth = self.paid.depth
        state, raw, credits = self._paid_call(
            DEPTH_CREDITS[depth],
            lambda: self.client.search(self.paid.key(), query, depth, self.sites.left_out(), timeout, self._prefer()))
        if state != "ok":
            outcome = no_web(state, search=depth if credits else None, provider="tavily" if credits else None, credits=credits)
        else:
            pages, dropped = keep(raw, words, self.sites)
            outcome = {"results": pages, "note": _note(depth, "tavily", raw, pages, dropped, credits=credits)}
        outcome["note"]["seconds"] = round(time.monotonic() - started, 3)
        return outcome

    def search_perplexity_deep(self, queries: list, words: frozenset, timeout: float) -> dict:
        """One Perplexity request for a deep question, with up to five of its queries (strings): {"results",
        "note"}, as ``search_paid`` gives it. The pages come with up to DEEP_PAGE_CHARS of text (the size of a
        page opened whole; PERPLEXITY_DEEP_TOKENS_PER_PAGE) and are marked as opened: the extract route is not
        spent on them."""
        started = time.monotonic()
        state, outcome = self._perplexity(list(queries)[:PERPLEXITY_MAX_QUERIES], words, timeout,
                                          settings.PERPLEXITY_DEEP_TOKENS_PER_PAGE, read_chars=settings.DEEP_PAGE_CHARS,
                                          opened=True)
        outcome = outcome if outcome is not None else no_web(state)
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

    def start(self, question: str, also: Optional[str] = None, in_scope: Optional[bool] = None, lang: str = "en",
              written: Optional[dict] = None) -> None:
        """Start the search, unless the rewriting step said the question is out of scope. Once for a request.
        ``lang``: the question's language; ``written``: the rewriting step's keywords (``WebSearch.find``)."""
        if self._started:
            return
        self._started = True
        if in_scope is False:
            self._outcome = no_web("out_of_scope")
            self._done.set()
            return

        def run() -> None:
            try:
                self._outcome = self._service.find(question, also, lang, written)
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
