"""The deep mode (settings.DEEP): what a question asked with ``"mode": "deep"`` does before its writer, as
steps the graph's deep nodes call (app/answer_graph.py). Nothing here calls a model; the two model calls of
these steps (the plan and the grader) are ``answer_model``'s, made by the nodes.

    plan      one model call reads the question that stands alone (and nothing else) and gives three to six
              facets of it, other names of its subject and web queries in Spanish and English. ``read_plan``
              holds it to its bounds; a plan that cannot be used leaves the question alone to be searched.
    search    the question and every facet are searched in both stores, each as a question of its own (the
              same search a quick question gets: ``ask_service.gather``), and the web queries on the web,
              all side by side (``search``): each query one Tavily search, and in the first round all of
              them in one Perplexity request. What they return are the candidates (``candidates_of``): a page
              both services returned is Tavily's (``tavily_first``), and a site gives WEB_PER_SITE pages at
              most (``cap_per_site``).
    read      the best web pages of Tavily are opened whole through its extract route (``open_pages``): of
              each, the stretch nearest the question is kept. Perplexity's come with that much text already.
    floor     the cards and the passages of the question's own search, which are what a quick question's
              writer is given, are kept without the grader (``floor_of``): they always reach the writer.
    grade     one model call reads the other candidates and says, of each, whether it is on the question,
              whether it repeats an earlier one, and which facet it serves (``graded``, ``apply_grades``).
    again     at most DEEP_MORE_ROUNDS more rounds, for the facets left with nothing (``facets_without``).
    select    the floor, and of what the grader kept as many as fill DEEP_TO_WRITER, a web page and a source
              of the corpus in turns (``select``), as the evidence the page shows and the writer cites
              (``evidence_of``).

**A deep answer is never written from less than a quick one.** The grader removes among the sources the facets'
searches and the web added; it is never given the ones the question's own search found, and cannot drop them.

**The bounds of one question** (settings.py, "The deep mode"): DEEP_MAX_FACETS facets, DEEP_MORE_ROUNDS more
rounds, DEEP_SEARCH_CREDITS and DEEP_EXTRACT_CREDITS credits of Tavily, one Perplexity request, DEEP_GRADED
sources graded in all, DEEP_TO_WRITER to the writer.

**What reaches the search services.** The web queries of the plan, which read the question that stands alone
and nothing else (for a follow-up, the question as the rewriting step wrote it from the conversation), each with
"Costa Rica" in it (``web_search.with_costa_rica``); when there is no plan, the quick mode's queries
(``web_search.queries_for``). And, to Tavily, the addresses of pages it returned itself, to be opened. No text
of a card, a passage or an answer, and nothing that identifies a visitor. Of Tavily only the paid key is asked;
Perplexity once, in the first round. Without either a deep question runs on the catalogue and the literature
alone.

**A web page is data.** An opened page enters the grader's and the writer's messages between the same marks
as any source; it is held for its one answer and no longer.

Nothing here raises on what a model or the search service returned. Logs carry counts and states only.
"""

from __future__ import annotations

import concurrent.futures
import hashlib
import logging
import threading
import time
from typing import Any, Callable, Optional

from app import ask_service, settings, web_search
from app.graph_link import Unavailable

log = logging.getLogger("oxcart.ask")

FACET_NAME_CHARS = 60
OTHER_NAMES = 4
OTHER_NAME_CHARS = 60
WEB_QUERIES = 4
MIN_FACETS = 3
# Of the sources graded in a round, at most this many are cards and this many web pages: the rest are passages.
CARDS_GRADED, PAGES_GRADED = 6, 10
KIND_NAMES = {"issue": "catalogue card", "passage": "literature passage", "web": "web page"}


def _text(value: Any, limit: int) -> str:
    text = " ".join(str(value or "").split())
    return text if len(text) <= limit else ""


# --------------------------------------------------------------------------- the plan
def read_plan(data: Any) -> Optional[dict]:
    """The plan a model replied with, held to its bounds: {"facets": [{"name", "es", "en"}], "other_names":
    [..], "web_queries": [{"query", "language"}]}. None when it has fewer than three facets that can be
    searched: the question is then searched alone (``no_plan``)."""
    if not isinstance(data, dict):
        return None
    facets, seen = [], set()
    for facet in data.get("facets") if isinstance(data.get("facets"), list) else []:
        if not isinstance(facet, dict):
            continue
        name = " ".join(str(facet.get("name") or "").split())[:FACET_NAME_CHARS]
        es, en = (_text(facet.get(lang), settings.ASK_MAX_QUESTION_CHARS) for lang in ("es", "en"))
        if name and es and en and name.casefold() not in seen:
            seen.add(name.casefold())
            facets.append({"name": name, "es": es, "en": en})
        if len(facets) == settings.DEEP_MAX_FACETS:
            break
    if len(facets) < MIN_FACETS:
        return None
    names = []
    for name in data.get("other_names") if isinstance(data.get("other_names"), list) else []:
        name = _text(name, OTHER_NAME_CHARS)
        if name and name not in names and len(names) < OTHER_NAMES:
            names.append(name)
    queries = []
    for query in data.get("web_queries") if isinstance(data.get("web_queries"), list) else []:
        if not isinstance(query, dict) or query.get("language") not in ("es", "en"):
            continue
        given = query.get("query")
        # the quick mode's rules: the spaces made single, cut to WEB_QUERY_CHARS, "Costa Rica" in each
        text = web_search.with_costa_rica(given if isinstance(given, str) else "")
        if text and text.casefold() not in {q["query"].casefold() for q in queries} and len(queries) < WEB_QUERIES:
            queries.append({"query": text, "language": query["language"]})
    return {"facets": facets, "other_names": names, "web_queries": queries}


def no_plan(question: str, also: Optional[dict], lang: str, web: bool = True, written: Optional[dict] = None) -> dict:
    """What is searched when there is no plan: the question alone, and on the web the quick mode's queries
    (``web_search.queries_for``: the rewriting step's keywords, ``written``, or the question and its
    other-language text with the fixed words of their language). ``web`` False: no web query (a question the
    rewriting step called out of scope)."""
    other = (also or {}).get("question") if (also or {}).get("lang") not in (None, lang) else None
    queries = web_search.queries_for(question, lang, other, written) if web else []
    return {"facets": [], "other_names": [], "web_queries": queries}


# --------------------------------------------------------------------------- what is searched in a round
def store_searches(plan: dict, question: str, also: Optional[dict], lang: str, round_: int, empty: list) -> list:
    """The searches of the stores for a round: (facet number, the text, its other-language text as ``also``).
    Facet 0 is the question itself. The first round searches the question and every facet; a later round
    searches again the facets left with nothing (``empty``, their numbers), each with the subject's other
    names beside it. A facet is searched in the question's language and, as ``also``, in the other one."""
    other = "en" if lang == "es" else "es"
    limit = settings.ASK_MAX_QUESTION_CHARS

    def of(facet: dict, more: str = "") -> tuple:
        return (f"{facet[lang]}{more}"[:limit], {"question": f"{facet[other]}{more}"[:limit], "lang": other})

    if round_ == 1:
        out = [(0, question, also)]
        out += [(n, *of(facet)) for n, facet in enumerate(plan["facets"], 1)]
        return out
    names = "; ".join(plan["other_names"])
    if not names:
        return []                   # the same text would find the same passages
    return [(n, *of(plan["facets"][n - 1], f" ({names})")) for n in empty if 0 < n <= len(plan["facets"])]


def web_queries(plan: dict, round_: int, credits_left: int, asked: int, price: int) -> list:
    """The web queries of a round, in the plan's order from the first not yet asked, as many as the credits
    left pay for. The first round leaves the price of one search for a later round, when there may be one."""
    if price <= 0:
        return []
    room = credits_left
    if round_ == 1 and settings.DEEP_MORE_ROUNDS > 0:
        room -= price
    return plan["web_queries"][asked: asked + max(0, room // price)]


def perplexity_queries(plan: dict, quick: list) -> list:
    """The queries of a deep question's one Perplexity request: the plan's web queries and, when the plan has
    fewer than two, the question's own ones (the quick mode's, ``web_search.queries_for``); five at most."""
    out = [query["query"] for query in plan["web_queries"]]
    if len(out) < 2:
        for query in quick:
            if query["query"].casefold() not in {o.casefold() for o in out}:
                out.append(query["query"])
    return out[:web_search.PERPLEXITY_MAX_QUERIES]


# --------------------------------------------------------------------------- one round's searches
def search(retrieve: Callable[..., Any], web: Any, stores: list, queries: list, words: frozenset,
           gone: Optional[threading.Event] = None, perplexity: Optional[list] = None) -> tuple[list, list]:
    """The stores and the web searched side by side, each in a thread of its own, waited for at most
    DEEP_SEARCH_TIMEOUT_SECONDS: ([(facet number, evidence, read) for a store search that answered],
    [the outcome of each web search, in their order: web_search's {"results", "note"}]). ``queries``: one
    Tavily search each (``WebSearch.search_paid``); ``perplexity``: the queries of one Perplexity request
    (``WebSearch.search_perplexity_deep``), whose outcome comes after the others. A search that failed or was
    late is left out (a web search: its outcome says why). Raises Unavailable when the question's own search
    (facet 0) found no store: nothing can be said of the corpus then."""
    deadline = time.monotonic() + settings.DEEP_SEARCH_TIMEOUT_SECONDS
    pool = concurrent.futures.ThreadPoolExecutor(max_workers=max(1, len(stores) + len(queries) + 1), thread_name_prefix="deep-search")
    try:
        def one_store(text: str, also: Optional[dict]) -> Any:
            found = retrieve(text, also)
            return found if isinstance(found, tuple) else (found, [])

        def one_query(query: str) -> dict:
            if gone is not None and gone.is_set():
                return web_search.no_web("nobody_waiting")
            return web.search_paid(query, words, float(settings.WEB_ANSWER_SEARCH_TIMEOUT_SECONDS))

        def one_request(texts: list) -> dict:
            if gone is not None and gone.is_set():
                return web_search.no_web("nobody_waiting")
            return web.search_perplexity_deep(texts, words, float(settings.WEB_ANSWER_SEARCH_TIMEOUT_SECONDS))

        store_futures = [(n, pool.submit(one_store, text, also)) for n, text, also in stores]
        web_futures = [pool.submit(one_query, q["query"]) for q in queries] if web is not None else []
        if web is not None and perplexity:
            web_futures.append(pool.submit(one_request, list(perplexity)))

        def wait_for(futures: list) -> None:
            concurrent.futures.wait(futures, timeout=max(0.0, deadline - time.monotonic()))

        wait_for([f for _, f in store_futures])
        found, main_failed = [], False
        for n, future in store_futures:
            try:
                if not future.done():
                    raise TimeoutError
                evidence, read = future.result()
                found.append((n, evidence, read))
            except Exception as exc:
                main_failed = main_failed or n == 0
                if not isinstance(exc, (Unavailable, TimeoutError)):
                    log.warning("deep store search failed: %s", type(exc).__name__)
        wait_for(web_futures)
        outcomes = []
        for future in web_futures:
            try:
                outcomes.append(future.result() if future.done() else web_search.no_web("timeout"))
            except Exception as exc:
                log.warning("deep web search failed: %s", type(exc).__name__)
                outcomes.append(web_search.no_web("failed"))
        if main_failed:
            raise Unavailable("the question's own search")
        return found, outcomes
    finally:
        pool.shutdown(wait=False, cancel_futures=True)


# --------------------------------------------------------------------------- the candidates
def _passage_key(entry: dict) -> tuple:
    return ("passage", entry.get("doc_id"), entry.get("page"), (entry.get("text") or "")[:80])


def floor_of(found: list, lines_of: Callable[[dict], list]) -> list:
    """The floor of a deep answer: the cards and the passages of the question's own search (facet 0 of
    ``found``), which are the sources a quick question's writer is given for the same question
    (answer_graph.sources_of: every card, and every passage that has text, with what the model reads of it).
    They are candidates the grader is never given: each is kept ("floor": True, on the question, under the
    question itself), in the order the search returned them."""
    main = next(((evidence, read) for n, evidence, read in found if n == 0), None)
    if main is None:
        return []
    cards, passages, _ = candidates_of([(0, *main)], [], 1, [], lines_of)
    floor = cards + passages
    for candidate in floor:
        candidate.update({"floor": True, "on": True, "repeats": False, "serves": 0})
    return floor


def marks_of(evidence: dict) -> list:
    """What names each card and each passage with text of an evidence, with no text of it: ["issue", its id]
    and ["passage", its document, its page, a digest of its text]. A developer's evaluation compares the marks
    of the question's own search with those of the evidence the writer was given (settings.ANSWER_KEEP_DRAFT)."""
    marks = [["issue", issue.get("issue_id")] for issue in evidence.get("issues") or []]
    marks += [["passage", entry.get("doc_id"), entry.get("page"), hashlib.sha256((entry.get("text") or "").encode("utf-8")).hexdigest()[:16]]
              for entry in evidence.get("passages") or [] if (entry.get("text") or "").strip()]
    return marks


def beside_the_floor(candidates: list) -> list:
    """The candidates that are not of the floor: the ones the grader reads."""
    return [c for c in candidates if not c.get("floor")]


def candidates_of(found: list, outcomes: list, round_: int, have: list, lines_of: Callable[[dict], list]) -> tuple[list, list, list]:
    """The new candidates of a round, (cards, passages, web pages): what its searches returned that is not
    among ``have`` already, each kind in turns over the searches (the first of each search, then the second
    of each, ...), so that no one search fills the list. A candidate: {"key", "kind", "round", "facet" (the search that found it first),
    "title", "text" (what the grader and the writer read)} and, by kind, "issue" (the card), "entry" (the
    passage as the page shows it), "page" (the web page). ``lines_of``: a card's lines, in the question's
    language (answer_graph.card_lines)."""
    seen = {candidate["key"] for candidate in have}
    cards, passages, pages = [], [], []

    def turns(lists: list) -> list:
        return [(n, items[i]) for i in range(max((len(items) for _, items in lists), default=0))
                for n, items in lists if i < len(items)]

    for n, issue in turns([(n, evidence.get("issues") or []) for n, evidence, _ in found]):
        key = ("issue", issue.get("issue_id"))
        if key not in seen:
            seen.add(key)
            cards.append({"key": key, "kind": "issue", "round": round_, "facet": n, "issue": issue,
                          "title": f"Card of the Mena catalogue: {issue.get('title') or issue.get('issue_id')}",
                          "text": "\n".join(lines_of(issue))})
    with_read = [(n, [(entry, read[i] if i < len(read) and (read[i] or "").strip() else entry.get("text") or "")
                      for i, entry in enumerate(evidence.get("passages") or [])]) for n, evidence, read in found]
    for n, (entry, given) in turns(with_read):
        key = _passage_key(entry)
        if key not in seen and (entry.get("text") or "").strip():
            seen.add(key)
            passages.append({"key": key, "kind": "passage", "round": round_, "facet": n, "entry": entry,
                             "title": f"{entry.get('doc_id')}, page {entry.get('page')}", "text": given})
    for _, page in turns([(0, outcome.get("results") or []) for outcome in outcomes]):
        key = ("web", web_search.address_key(page["url"]))
        if key not in seen:
            seen.add(key)
            pages.append({"key": key, "kind": "web", "round": round_, "facet": 0, "page": dict(page),
                          "title": page["title"], "text": page["text"]})
    return cards, passages, pages


def tavily_first(outcomes: list) -> list:
    """The outcomes of a round's web searches, with a page that both services returned left to Tavily's
    outcome only: Tavily's page can still be opened whole. A page is the same when its address is
    (``web_search.address_key``)."""
    perplexity = lambda outcome: (outcome.get("note") or {}).get("provider") == "perplexity"      # noqa: E731
    tavily = {web_search.address_key(page["url"]) for outcome in outcomes if not perplexity(outcome)
              for page in outcome.get("results") or []}
    return [{**outcome, "results": [page for page in outcome.get("results") or [] if web_search.address_key(page["url"]) not in tavily]}
            if perplexity(outcome) else outcome for outcome in outcomes]


def cap_per_site(pages: list, have: list, site_of: Callable[[str], str]) -> list:
    """Of a round's new web pages (candidates, in their order), the ones whose site (``site_of`` of the host)
    has fewer than WEB_PER_SITE pages among the candidates of the question so far (``have``) and the pages
    before it: the services return one site many times, and a search's own cap holds for that search only."""
    count: dict = {}
    for candidate in have:
        if candidate["kind"] == "web":
            site = site_of(candidate["page"]["host"])
            count[site] = count.get(site, 0) + 1
    out = []
    for candidate in pages:
        site = site_of(candidate["page"]["host"])
        if count.get(site, 0) < settings.WEB_PER_SITE:
            count[site] = count.get(site, 0) + 1
            out.append(candidate)
    return out


def to_grade(cards: list, passages: list, pages: list, room: int) -> list:
    """Of a round's new candidates, the ones the grader reads: at most ``room``, of which at most CARDS_GRADED
    cards and PAGES_GRADED web pages (specialist sites first, then listings, then the others)."""
    order = {"specialist": 0, "listing": 1}
    pages = sorted(pages, key=lambda c: order.get(c["page"].get("tier"), 2))       # a stable sort: the search's order within a tier
    cards, pages = cards[:min(CARDS_GRADED, room)], pages[:min(PAGES_GRADED, max(0, room - min(CARDS_GRADED, len(cards))))]
    return cards + passages[:max(0, room - len(cards) - len(pages))] + pages


def open_pages(web: Any, candidates: list, question: str, credits_left: int, gone: Optional[threading.Event] = None) -> tuple[int, int, str]:
    """The best web pages among ``candidates`` opened whole (Tavily's extract route), at most
    DEEP_PAGES_A_ROUND and only when ``credits_left`` pays for the request: of each opened page, the stretch
    of DEEP_PAGE_CHARS characters nearest the question takes the place of the pieces the search returned. A
    page marked opened already (Perplexity's, which came with that much text) is not opened again.
    (pages opened, credits used, the state: "ok", "none" when there is no page or no credit to open one, or
    why the request gave nothing)."""
    pages = [c for c in candidates if c["kind"] == "web" and not c["page"].get("opened")][:settings.DEEP_PAGES_A_ROUND]
    price = web_search.EXTRACT_CREDITS_FOR_FIVE[settings.DEEP_EXTRACT_DEPTH]
    if not pages or web is None or credits_left < price or (gone is not None and gone.is_set()):
        return 0, 0, "none"
    state, texts, credits = web.open_pages([c["page"]["url"] for c in pages], float(settings.DEEP_EXTRACT_TIMEOUT_SECONDS))
    opened = 0
    for candidate in pages:
        whole = texts.get(candidate["page"]["url"])
        whole = whole.strip() if isinstance(whole, str) else ""
        if len(whole) <= len(candidate["text"]):       # nothing more than the search gave: the pieces stay
            continue
        text, _ = ask_service.cut(whole, question, settings.DEEP_PAGE_CHARS, nearest=True)
        candidate["text"] = candidate["page"]["text"] = text
        candidate["page"]["opened"] = True
        opened += 1
    return opened, credits, state


# --------------------------------------------------------------------------- the grader
def graded(candidates: list, question: str) -> list:
    """What the grader is given of each candidate: its kind, its title and DEEP_GRADE_CHARS of its text (of a
    longer text, the stretch nearest the question)."""
    return [{"kind": KIND_NAMES[c["kind"]], "title": c["title"],
             "text": ask_service.cut(c["text"], question, settings.DEEP_GRADE_CHARS, nearest=True)[0]} for c in candidates]


def apply_grades(candidates: list, data: Any, facets: int) -> bool:
    """Write the grader's reply on ``candidates`` (the ones it was given, numbered from 1 in their order):
    each gets "on" (on the question), "repeats" (True when it repeats an earlier one of the same reply) and
    "serves" (a facet's number, 0 for none). A candidate the reply does not name is kept: the grader removes,
    it does not choose. False when the reply holds no grade at all (nothing is written then). A facet's number
    is the plan's, the same in every round; "repeats" is told within one round's reply only (a source found
    again in a later round is not a candidate twice: ``candidates_of``)."""
    grades = data.get("grades") if isinstance(data, dict) else None
    by_n: dict = {}
    for grade in grades if isinstance(grades, list) else []:
        if isinstance(grade, dict) and isinstance(grade.get("n"), int) and not isinstance(grade.get("n"), bool) \
                and isinstance(grade.get("on_question"), bool):
            by_n.setdefault(grade["n"], grade)
    if not by_n:
        return False
    for n, candidate in enumerate(candidates, 1):
        grade = by_n.get(n) or {}
        repeats, serves = grade.get("repeats"), grade.get("facet")
        candidate["on"] = grade.get("on_question", True)
        candidate["repeats"] = isinstance(repeats, int) and not isinstance(repeats, bool) and 0 < repeats < n
        candidate["serves"] = serves if isinstance(serves, int) and not isinstance(serves, bool) and 0 < serves <= facets else 0
    return True


def not_graded(candidates: list) -> None:
    """The grader could not be asked or gave nothing: every candidate stays, under the search that found it."""
    for candidate in candidates:
        candidate.update({"on": True, "repeats": False, "serves": candidate["facet"]})


def kept(candidates: list) -> list:
    """The candidates that stay: the floor, and the ones the grader did not remove."""
    return [c for c in candidates if c.get("on") and not c.get("repeats")]


def facets_without(candidates: list, facets: int) -> list:
    """The numbers of the facets no kept candidate serves (a source of the floor serves the question itself)."""
    served = {c["serves"] for c in kept(candidates)}
    return [n for n in range(1, facets + 1) if n not in served]


def _round_the_facets(sources: list, facets: int) -> list:
    """``sources`` in turns over what they serve: the first that serves the question in general, the first of
    each facet, then the second of each, and so on, each in the candidates' order."""
    groups = [[c for c in sources if c["serves"] == n] for n in range(0, facets + 1)]
    return [group[i] for i in range(max((len(group) for group in groups), default=0)) for group in groups if i < len(group)]


def select(candidates: list, facets: int) -> list:
    """The DEEP_TO_WRITER sources that go to the writer. First the floor (``floor_of``), whole: what a quick
    question's writer is given. Then, in the room that is left, the candidates the grader kept: a web page,
    then a card or a passage, in turns (the floor holds no web page), each kind going round the facets
    (``_round_the_facets``); when one kind has no more, the other fills the room. Returned as the writer is
    given them: the cards, the passages, the web pages, each kind in the candidates' order, so the floor's
    cards and passages keep the numbers they have in a quick answer."""
    chosen = [c for c in candidates if c.get("floor")][:settings.DEEP_TO_WRITER]
    others = beside_the_floor(kept(candidates))
    pages = _round_the_facets([c for c in others if c["kind"] == "web"], facets)
    corpus = _round_the_facets([c for c in others if c["kind"] != "web"], facets)
    for i in range(max(len(pages), len(corpus))):
        chosen += (pages[i:i + 1] + corpus[i:i + 1])[:max(0, settings.DEEP_TO_WRITER - len(chosen))]
    place = {id(c): i for i, c in enumerate(candidates)}
    chosen.sort(key=lambda c: (("issue", "passage", "web").index(c["kind"]), place[id(c)]))
    return chosen


# --------------------------------------------------------------------------- what the writer and the page get
def evidence_of(chosen: list, main: dict, started: float) -> tuple[dict, list, list]:
    """(the evidence the page shows, what the writer reads of each passage, the web pages): the chosen
    sources in the shape a quick question's evidence has, so that the writer, both checks and the page read
    a deep answer's sources as they read any (answer_graph.sources_of). ``main``: the evidence of the
    question's own search, for the stores' state."""
    issues = [c["issue"] for c in chosen if c["kind"] == "issue"]
    passages = [c for c in chosen if c["kind"] == "passage"]
    pages = [{k: c["page"].get(k) for k in ("title", "host", "url", "tier", "text")} for c in chosen if c["kind"] == "web"]
    evidence = {"question": main.get("question"), "mode": main.get("mode"), "issues": issues,
                "passages": [c["entry"] for c in passages],
                "timings": {"total_ms": int((time.time() - started) * 1000)}}
    return evidence, [c["text"] for c in passages], pages


def web_note(notes: list, pages: int, opened: int, extract_credits: int, why: Optional[str]) -> dict:
    """What a deep question's web searches did, in the fields a quick question's note has (web_search.find),
    summed over its searches, and four more: how many searches ran, which services ran them ("providers", in
    the order they first answered), how many pages were opened whole and what the opening cost. ``read`` is
    the pages given to the writer. ``why``: why no page was read, when none was and the searches do not say.
    ``notes``: the note of each web search made."""
    ran = [n for n in notes if n.get("search")]
    dropped = {k: sum((n.get("dropped") or {}).get(k, 0) for n in notes) for k in web_search.DROPS}
    if not pages and why is None:
        why = next((n["why"] for n in notes if n.get("why")), "none_kept" if ran else "not_searched")
    providers = list(dict.fromkeys(n["provider"] for n in ran if n.get("provider")))
    return {"search": ran[0]["search"] if ran else None, "provider": providers[0] if providers else None,
            "why": None if pages else why, "returned": sum(n["returned"] for n in notes), "read": pages, "dropped": dropped,
            "credits": sum(n["credits"] for n in notes), "requests": sum(n.get("requests", 0) for n in notes),
            "seconds": round(max((n["seconds"] for n in notes), default=0.0), 3),
            "searches": len(ran), "providers": providers, "opened": opened, "extract_credits": extract_credits}
