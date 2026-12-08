"""The route of the written answer.

    POST /api/chat    one question, and the earlier turns of its conversation when it is a
                      follow-up -> the evidence, then a short answer that cites it

With the web inside the answer (settings.WEB_IN_ANSWER; app/web_search.py) a question is also searched on the
web, once, beside the stores; the pages kept are sources of the answer, and the answer line says what ran
(``answer.web_search``: which search, how many pages were returned and read, how many were dropped and why,
or why there was no page). It holds counts and words of a fixed list: no query, no page, no host.

With WEB_BOX on instead, the web box of the version before: a second route (``web_router``, mounted only then;
app/web_step.py):

    POST /api/chat/web    the question as it was searched, the answer's text and the ticket the chat
                          reply's answer carried -> a short part written from a web search

It stands behind the same guard as ``POST /api/ask``: the session token of the human
check, the limits per visitor and per token, the service's daily limit, a body limit (held
before the route reads the body: app/body_limit.py), and the eval's way in. A question here
counts as a question there.

The answer comes as lines of JSON (``application/x-ndjson``), sent as they are ready:

    {"type": "progress", "step": "corpus", "state": "done", "seconds": 2.8, "cards": 3, "passages": 7}
                                                                  a step started or ended: "plan" (deep only),
                                                                  "corpus", "web", "reading" (deep only),
                                                                  "writing", "checking"; ``seconds`` since the
                                                                  request came; counts, never a text
    {"type": "heartbeat", "seconds": 40.0}                        when no other line was sent for
                                                                  STREAM_HEARTBEAT_SECONDS: nothing happened,
                                                                  the answer is still being made
    {"type": "evidence", "rewritten": false, "evidence": {...}}    what POST /api/ask returns, for the question
                                                                  that was searched (``evidence.question``); with
                                                                  ``evidence.searches`` when the literature was
                                                                  searched in both languages (ask_service.py)
    {"type": "answer", "answer": {"state": "ok", "sentences": [...], "sources": [...]}, "calls": [...]}

One evidence line and then one answer line, as before; the other two kinds stand anywhere before the answer,
and a reader that does not know them skips them. **The answer's text is sent in one piece**, after both checks
read it: the first check holds a unit against the ones before it and numbers the sources, and the second is
one call for the whole answer, so a section sent earlier would be a section the checks had not finished with.

**The deep mode** (``"mode": "deep"`` in the request, only with settings.DEEP; app/deep.py). The response
starts at once: its progress lines say what is being done, the evidence line comes when the sources that go
to the writer are chosen, and a refusal for want of a store is then a line, {"type": "error", "error":
"stores_unavailable", "message": ...}, since the status was already sent. The answer says its mode and what
the deep steps did (``answer.mode``, ``answer.deep``: the facets' names and counts). A deep question counts
as DEEP_COUNTS_AS questions against the visitor's limits and has two counts of its own; at most DEEP_AT_ONCE
are answered at once. Over any of these it is refused before any line, with a code that starts with "deep_":
the page then offers the quick mode. With the setting off the mode is refused ("deep_off").

``answer.state`` is "ok", "not_covered" (the evidence does not answer the question), or
the reason no answer was written (no key, the day's allowance spent, a timeout, ...): the
page then shows the evidence, as it did before there was a written answer. ``calls`` has
one entry per model call made for the question: what it was for, its state, its token
counts and its seconds; that is what a cost is measured from. A refusal
(limits, no session, a body too large, no store answering) is a JSON error with its
status, as on ``/api/ask``, and comes before any line.

When nobody waits for the answer any more (the route gave up at ASK_TIMEOUT_SECONDS, it
refused for want of a store, or the visitor left before the answer line), the graph is told
(``Deps.gone``) and makes no model call and takes none from the day's allowance. The answer
is waited for at most ``answer_wait_seconds()`` after the evidence; past it, it says "failed".

Every question passes the rewriting step first (``answer_graph.contextualize``): one model
call before the search, which makes a follow-up stand alone and gives the question in the
other of the two languages. So a question takes two model calls, and the first is made
before it is known whether a store answers or the visitor stays.

The earlier turns come from the browser, which is where a conversation is kept. They are
bounded here and read by that one step only. Nothing of a request is kept after its answer,
and neither a question nor an answer is logged.
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
import time
from typing import AsyncIterator, Literal, Optional

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from app import answer_graph, answer_model, ask_service, settings, web_search, web_step
from app.routers.ask import MESSAGES, ApiError, access

log = logging.getLogger("oxcart.ask")

router = APIRouter(tags=["chat"])
web_router = APIRouter(tags=["chat"])


class Turn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(..., min_length=1, max_length=settings.ASK_MAX_QUESTION_CHARS)
    answer: str = Field("", max_length=settings.CHAT_THREAD_ANSWER_CHARS)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(..., min_length=1, max_length=settings.ASK_MAX_QUESTION_CHARS)
    thread: list[Turn] = Field(default_factory=list, max_length=settings.CHAT_THREAD_TURNS)
    mode: Literal["quick", "deep"] = "quick"


def _line(value: dict) -> bytes:
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def _run(asked: dict, deps: answer_graph.Deps, put) -> None:
    """The whole graph in one thread of its own. ``put`` is given each node's result as the node ends,
    ("update", {node: what it returned}); then the error, if there was one, ("error", it); then ("end", None)."""
    try:
        for update in answer_graph.GRAPH.stream(asked, context=deps, stream_mode="updates"):
            put(("update", update))
    except Exception as exc:
        put(("error", exc))
    finally:
        put(("end", None))


def _took(seen: dict, update: dict) -> list:
    """Keep what a node returned (``seen``), and name the nodes of the update."""
    for change in update.values():
        change = change or {}
        seen["calls"] += change.get("calls", [])
        seen.update({k: v for k, v in change.items() if k != "calls"})
    return list(update)


async def _until_the_evidence(events: asyncio.Queue, seen: dict, early: list) -> None:
    """Wait for the end of ``retrieve``, keeping what the nodes returned so far, and the progress said so far
    (``early``). Raises what the graph raised."""
    while True:
        kind, value = await events.get()
        if kind == "progress":
            early.append(value)
        elif kind == "error":
            raise value
        elif kind == "end":
            return
        elif "retrieve" in _took(seen, value):
            return


def answer_wait_seconds() -> float:
    """How long the answer is waited for once the evidence was sent: the model calls left (``write`` and, for
    a structured answer with its second check on, ``verify``; the rewriting call was made before the evidence,
    inside ASK_TIMEOUT_SECONDS), as many times as the SDK makes them, and a margin. With a first writer of
    another provider, ``write`` is its call and then the usual model's, which is given what is left of the two
    (settings.py). Past it the answer says "failed"."""
    calls = settings.ANSWER_TIMEOUT_SECONDS
    if settings.PREMIUM:        # two writers in order: the first one's call, and what the second is then left with
        calls = settings.PREMIUM_TIMEOUT_SECONDS + settings.ANSWER_SECOND_TIMEOUT_SECONDS
    if settings.STRUCTURED and settings.ANSWER_VERIFY:
        calls += settings.ANSWER_VERIFY_TIMEOUT_SECONDS
    waited = calls * (answer_model.MAX_RETRIES + 1) + ANSWER_WAIT_MARGIN_SECONDS
    if settings.WEB_IN_ANSWER:      # the web search is waited for before the writer is called, at most this long
        waited += settings.WEB_ANSWER_SEARCH_TIMEOUT_SECONDS + web_search.WAIT_MARGIN_SECONDS
    return waited


def deep_wait_seconds() -> float:
    """How long a deep question's answer is waited for, from its first line: the deep timeout. Every step at
    its longest: the rewriting call and the plan; for each round the searches, the pages opened and the
    grader; the writer (and the usual model behind it, when another writes first); the second check; a margin.
    Past it the answer says "failed"."""
    rounds = 1 + settings.DEEP_MORE_ROUNDS
    a_round = (settings.DEEP_SEARCH_TIMEOUT_SECONDS + settings.DEEP_EXTRACT_TIMEOUT_SECONDS + 2
               + settings.DEEP_GRADE_TIMEOUT_SECONDS)
    writing = settings.DEEP_TIMEOUT_SECONDS + (settings.DEEP_SECOND_TIMEOUT_SECONDS if settings.DEEP_FIRST else 0)
    checking = settings.DEEP_VERIFY_TIMEOUT_SECONDS if settings.ANSWER_VERIFY else 0
    return (settings.REWRITE_TIMEOUT_SECONDS + settings.DEEP_PLAN_TIMEOUT_SECONDS + rounds * a_round
            + writing + checking + ANSWER_WAIT_MARGIN_SECONDS)


ANSWER_WAIT_MARGIN_SECONDS = 5.0
# What a response and the log line say of a model call. The last four are there only for a call of the first
# writer (answer_graph._call).
CALL_FIELDS = ("purpose", "state", "input_tokens", "output_tokens", "seconds", "model", "reasoning_tokens",
               "cached_tokens", "cache_write_tokens", "reasoned")
LEFT_CHECK_SECONDS = 0.02
# Why a deep question is refused, as the page is told: every code starts with "deep_", and the page offers
# the quick mode for any of them.
DEEP_MESSAGES = {
    "deep_off": "Deep research is not available here.",
    "deep_busy": "Deep research is busy with other questions right now. Try again in a minute, or ask in quick mode.",
    "deep_visitor_daily_limit": "You have reached today's limit of deep research questions. You can still ask in quick mode.",
    "deep_daily_limit": "The demo has reached its limit of deep research questions for today. You can still ask in quick mode.",
    "deep_limit": "A deep research question counts as several questions, and your limit has no room for it now. "
                  "You can ask in quick mode.",
}
DEEP_BUSY_RETRY_SECONDS = 30
# What the answer line says of the deep steps: the facets' names and counts (answer_graph.plan's note).
DEEP_NOTE_FIELDS = ("plan", "facets", "rounds", "corpus_searches", "opened", "floor", "graded", "grader", "kept", "to_writer",
                    "search_credits", "extract_credits")


async def _left(request: Request) -> bool:
    """Has the visitor gone? After the body, the only message a request can still receive is the disconnect:
    it is looked for, briefly."""
    try:
        message = await asyncio.wait_for(request.receive(), timeout=LEFT_CHECK_SECONDS)
    except asyncio.TimeoutError:
        return False
    return message.get("type") == "http.disconnect"


async def _watch(request: Request, deps: answer_graph.Deps) -> None:
    """Tell the graph when the visitor leaves while the lines are being sent: after the body, the only
    message a request can still receive is the disconnect."""
    try:
        while True:
            message = await request.receive()
            if message.get("type") == "http.disconnect":
                deps.gone.set()
                return
    except Exception:
        return


def _deep_access(state, visitor: Optional[str], token: Optional[str]) -> None:
    """The limits of a deep question, in an order that counts nothing for a question that is then refused: the
    visitor's and the service's limits must have room for DEEP_COUNTS_AS questions; one of the DEEP_AT_ONCE
    places must be free; then the deep mode's own two counts, and the others. Raises the refusal. On return
    a place is held: the graph's thread gives it back."""
    weight = settings.DEEP_COUNTS_AS

    def refuse(code: str, wait: int = 0) -> ApiError:
        return ApiError(429, code, DEEP_MESSAGES[code], wait)

    allowed, reason, wait = state.limiter.allows(visitor, token, weight)
    if not allowed:
        raise refuse("deep_limit", wait)
    if not state.deep_places.acquire(blocking=False):
        raise refuse("deep_busy", DEEP_BUSY_RETRY_SECONDS)
    allowed, reason, wait = state.deep_limiter.check(visitor, token)
    if allowed:
        allowed, _, wait = state.limiter.check(visitor, token, weight)
        reason = "deep_limit"
    else:
        reason = "deep_daily_limit" if reason == "service_daily_limit" else "deep_visitor_daily_limit"
    if not allowed:
        state.deep_places.release()
        raise refuse(reason, wait)


@router.post("/chat")
async def chat(payload: ChatRequest, request: Request) -> StreamingResponse:
    question = " ".join(payload.question.split())
    if not question:
        raise ApiError(422, "invalid_request", "Write a question first.")
    in_depth = payload.mode == "deep"
    if in_depth and not settings.DEEP:
        raise ApiError(400, "deep_off", DEEP_MESSAGES["deep_off"])
    visitor, token = access(request)
    state = request.app.state
    if in_depth:
        _deep_access(state, visitor, token)
    else:
        allowed, reason, wait = state.limiter.check(visitor, token)
        if not allowed:
            raise ApiError(429, reason, MESSAGES[reason], wait)

    began = time.monotonic()
    loop = asyncio.get_running_loop()
    events: asyncio.Queue = asyncio.Queue()

    def put(item: tuple) -> None:           # from the graph's thread to the loop that sends the lines
        try:
            loop.call_soon_threadsafe(events.put_nowait, item)
        except RuntimeError:                # the loop is closed: nobody reads any more
            pass

    def said(event: dict) -> None:
        put(("progress", {**event, "seconds": round(time.monotonic() - began, 1)}))

    first = getattr(state, "answer_first", None)        # a first writer of another provider: only when it is set
    writer = answer_model.WritersInOrder(first, state.answer_model, state.premium_allowance.take) if first is not None else None
    searching = getattr(state, "web_search", None)      # the web inside the answer: only when it is on
    deep_first = getattr(state, "deep_first", None) if in_depth else None
    # the deep mode's searches ask for no picture found by description: its evidence carries none
    steps = ask_service.without_pictures(state.ask) if in_depth else state.ask
    deps = answer_graph.Deps(retrieve=lambda q, also=None: ask_service.gather(q, steps, also),
                             model=state.answer_model, take=state.answer_allowance.take,
                             evidence_sent=threading.Event(), writer=writer, progress=said,
                             web=searching.question() if searching is not None and not in_depth else None,
                             deep_web=searching if in_depth else None,
                             deep_writer=(answer_model.WritersInOrder(deep_first, state.answer_model, lambda: True, deep=True)
                                          if deep_first is not None else None))
    asked = {"question": question,
             "thread": [{"question": " ".join(t.question.split()), "answer": t.answer} for t in payload.thread],
             **({"mode": "deep"} if in_depth else {})}

    def run() -> None:
        try:
            _run(asked, deps, put)
        finally:
            if in_depth:
                state.deep_places.release()

    threading.Thread(target=run, name="chat-graph", daemon=True).start()
    seen: dict = {"calls": []}
    early: list = []                        # what was said of the steps before the first line could be sent
    if not in_depth:
        try:
            await asyncio.wait_for(_until_the_evidence(events, seen, early), timeout=settings.ASK_TIMEOUT_SECONDS)
        except asyncio.TimeoutError:
            deps.gone.set()                 # nobody waits for this answer: no model call is made for it
            raise ApiError(504, "timeout", "The search took too long. Please try again.")
        if seen.get("error") or "evidence" not in seen:
            deps.gone.set()
            raise ApiError(503, "stores_unavailable",
                           "Neither the catalogue nor the literature could be reached. Please try again in a minute.")

    async def lines() -> AsyncIterator[bytes]:
        answered = False
        watcher: Optional[asyncio.Task] = None
        try:
            going = {event["step"] for event in early if event.get("state") == "start"} \
                - {event["step"] for event in early if event.get("state") == "done"}
            if not in_depth:
                # what was said of the steps so far and the evidence, in one piece: one send, as the evidence
                # alone was, so that a visitor who already left is seen before anything else is sent
                yield b"".join([*(_line({"type": "progress", **event}) for event in early),
                                _line({"type": "evidence", "rewritten": bool(seen.get("rewritten")), "evidence": seen["evidence"]})])
                if await _left(request):
                    return                  # the visitor left with the evidence: the answer is not written
                deps.evidence_sent.set()
            watcher = asyncio.create_task(_watch(request, deps))
            answer: dict = {"state": "failed"}
            deadline = time.monotonic() + (deep_wait_seconds() if in_depth else answer_wait_seconds())
            last = time.monotonic()
            while True:
                now = time.monotonic()
                if now >= deadline:
                    break
                try:
                    kind, value = await asyncio.wait_for(
                        events.get(), timeout=max(0.01, min(deadline - now, last + settings.STREAM_HEARTBEAT_SECONDS - now)))
                except asyncio.TimeoutError:
                    if time.monotonic() < deadline:
                        last = time.monotonic()
                        yield _line({"type": "heartbeat", "seconds": round(last - began, 1)})
                    continue
                if kind == "end":
                    break
                if kind == "error":         # the answer says it failed: the lines sent stay
                    log.warning("chat failed while the answer was made: %s", type(value).__name__)
                    answer = {"state": "failed"}
                    break
                if kind == "progress":
                    (going.add if value.get("state") == "start" else going.discard)(value["step"])
                    last = time.monotonic()
                    yield _line({"type": "progress", **value})
                    continue
                nodes = _took(seen, value)
                if seen.get("error"):       # a deep question, and no store answered its own search
                    break
                if "deep_select" in nodes:  # a deep question's evidence: the sources that go to the writer
                    last = time.monotonic()
                    yield _line({"type": "evidence", "rewritten": bool(seen.get("rewritten")), "evidence": seen["evidence"]})
                    deps.evidence_sent.set()
                if any((value[node] or {}).get("answer") for node in nodes):
                    answer = seen["answer"]
            for step in sorted(going):      # a step that never said it ended: it has, one way or another
                yield _line({"type": "progress", "step": step, "state": "done", "seconds": round(time.monotonic() - began, 1)})
            if seen.get("error") or "evidence" not in seen:
                deps.gone.set()
                answered = True             # nothing more is owed: the refusal is the last line
                if seen.get("error"):
                    yield _line({"type": "error", "error": "stores_unavailable",
                                 "message": "Neither the catalogue nor the literature could be reached. Please try again in a minute."})
                else:
                    yield _line({"type": "answer", "answer": {"state": "failed", **({"mode": "deep"} if in_depth else {})}, "calls": []})
                return
            evidence = seen["evidence"]
            calls = [{k: c[k] for k in CALL_FIELDS if k in c} for c in seen["calls"]]
            searched = (seen.get("web") or {}).get("note") if searching is not None else None
            if searching is not None:                       # what the web search did, or why no page was read
                answer = {**answer, "web_search": searched or web_search.no_web("not_waited_for")["note"]}
            if answer.get("sources"):                       # a web page's title, as a response shows it
                answer = {**answer, "sources": [{**source, "title": web_search.short_title(source.get("title"))}
                                                if source.get("kind") == "web" else source for source in answer["sources"]]}
            if in_depth:                                    # what the deep steps did: names of facets and counts
                note = seen.get("deep") or {}
                answer = {**answer, "mode": "deep", "deep": {k: note[k] for k in DEEP_NOTE_FIELDS if k in note}}
                if settings.ANSWER_KEEP_DRAFT and "quick_sources" in note:      # a developer's evaluation only
                    answer["deep"]["quick_sources"] = note["quick_sources"]
                if answer.get("state") == "ok" and "writer" not in answer:      # a deep answer names its model
                    answer["writer"] = {"model": settings.ANSWER_MODEL}
            web = getattr(state, "web", None)               # the web box of the version before: only with WEB_BOX on
            # no ticket when a store did not answer: that our sources do not cover the question is not known then
            answered_by_both = "unavailable" not in (evidence["mode"]["catalogue"], evidence["mode"]["literature"])
            ticket = None
            if web is not None and answered_by_both and not in_depth:   # it can read the search service's usage: not on the loop
                ticket = await run_in_threadpool(web.ticket_for, answer, evidence["question"])
            if ticket:
                answer = {**answer, "web": ticket}
            yield _line({"type": "answer", "answer": answer, "calls": calls})
            answered = True
            deep_counts = {k: v for k, v in (answer.get("deep") or {}).items() if k not in ("facets", "quick_sources")}
            log.info(json.dumps({"event": "chat", "request_id": getattr(request.state, "request_id", None),
                                 "who": "eval" if visitor is None else "visitor", "chars": len(question),
                                 "turns": len(payload.thread), "rewritten": bool(seen.get("rewritten")),
                                 "texts_searched": len(evidence.get("searches") or []) or 1,
                                 "mode": evidence["mode"], "issues": len(evidence["issues"]),
                                 "passages": len(evidence["passages"]), "timings": evidence["timings"],
                                 "answer": answer["state"], "counts": answer.get("counts"),
                                 "model_calls": calls, **({"web_ticket": bool(ticket)} if web is not None else {}),
                                 **({"web_search": answer["web_search"]} if searching is not None else {}),
                                 **({"deep": {**deep_counts, "facets": len((answer.get("deep") or {}).get("facets") or []),
                                              "seconds": round(time.monotonic() - began, 1)}} if in_depth else {})}))
        finally:
            if watcher is not None:
                watcher.cancel()
            if not answered:
                deps.gone.set()             # closed before the answer line was sent: nobody waits for it

    return StreamingResponse(lines(), media_type="application/x-ndjson", headers={"X-Accel-Buffering": "no"})


# --------------------------------------------------------------------------- the web step (WEB_BOX)
class WebRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(..., min_length=1, max_length=settings.ASK_MAX_QUESTION_CHARS)   # as it was searched
    answer: str = Field("", max_length=settings.WEB_ANSWER_CHARS)                         # empty for "not covered"
    ticket: str = Field(..., min_length=1, max_length=300)


@web_router.post("/chat/web")
async def chat_web(payload: WebRequest, request: Request) -> dict:
    """One web part, for the answer a ticket was made for. The same guard as the chat route: the session in
    hosted mode, both visitor counts (it counts as a question), the service's daily limit, the eval's way in.
    Then the ticket; then the search allowance and one model call of the day's allowance (web_step.py)."""
    visitor, token = access(request)
    allowed, reason, wait = request.app.state.limiter.check(visitor, token)
    if not allowed:
        raise ApiError(429, reason, MESSAGES[reason], wait)
    web = request.app.state.web
    state = web.tickets.redeem(payload.ticket, payload.question, payload.answer)
    if state is None:
        raise ApiError(403, "ticket_refused", "This web search can no longer be made.")
    question = " ".join(payload.question.split())
    allowance = request.app.state.answer_allowance
    reply, note = await run_in_threadpool(web.run, question, payload.answer, state, request.app.state.answer_model,
                                          allowance.take, allowance.give_back)
    log.info(json.dumps({"event": "web", "request_id": getattr(request.state, "request_id", None),
                         "who": "eval" if visitor is None else "visitor", "ticket": state, "state": reply["state"],
                         "reason": note["reason"], "rule": web.searches.rule, "counts": reply["counts"],
                         "timings": note["timings"], "model_calls": reply["calls"]}))
    return reply
