"""Ask the test set through POST /api/chat and report on the written answers.

    OXCART_API=https://<backend> OXCART_EVAL_KEY=<secret> python -m eval.chat_arm run --label <name> [--pace 0.5]
    python -m eval.chat_arm table --label <name> [--grades <judge dir>/grades.json] [--asked <dir>/asked.json] [--publish]

`run` asks every question once (catalogue, literature, out of scope) and the follow-up
threads (or, with `--ids` and `--more`, the questions named; with `--mode deep`, in the deep mode: its
numbers are eval/deep_table.py's), and keeps what came back under local-data/eval/chat/<label>/:

    answers.jsonl    one line per question: the evidence line and the answer line as received.
                     THIS FILE HOLDS TEXT OF THE LITERATURE (passages, and answers written from them).

It also writes the two files eval/ask_arm.py writes, from the evidence of the chat route,
so the retrieval counts of the two routes can be compared with the same scorer.

`table` prints, from that file and the judge's grades when they are given:

- retrieval through this route (a page that answers among the passages shown for the question);
- the languages of the shown passages: how many are in the other language than the question, and how many
  questions get passages in both (the passage's language is told by its words, oxcart/language.py);
- how each question ended (answered, not covered, or the reason nothing was written), by
  part and by language;
- the share of the answers' sentences that carried no citation;
- when grades are given: supported and correct, by part and language, literature over
  both denominators;
- the follow-up threads: is the issue of the first question among the issues returned
  for the follow-up, with the conversation and with the follow-up asked alone;
- with the web inside the answer (the backend's ASK_WEB): which search ran for each question and why none did,
  the pages returned, read and dropped, the credits used, the answers that cite a web page by part, the
  sentences written with a web cite and what each check removed of them, the notes that say two sources
  disagree, and, with grades, how the judge marked the shown sentences that cite a web page;
- tokens and cost per question (mean and maximum), and the waits.

`--publish` writes eval/outcomes/answers_<label>.json: ids, states, counts, token counts,
grades, whether each answer carried a ticket for the web step (`web_ticket`, never the
ticket itself), what the web search did for the question and which shown sentences cite a web page
(`web_search`, `web_sentences`: counts, fixed words and numbers of sentences; never a query, a page, a
host or an address), and a summary of the run: retrieval through this route (counts) and the two
waits (median and 95th percentile), the languages of the shown passages (counts) and each kind of model call
(seconds, tokens, cost). No question's answer and no passage.
"""

from __future__ import annotations

import argparse
import collections
import json
import os
import statistics
import time
import urllib.error
import urllib.request
from pathlib import Path

from eval import ask_arm, catalogue_arm, measures, stores
from oxcart import language

API = os.environ.get("OXCART_API", "http://127.0.0.1:8090").rstrip("/")
OUT = stores.REPO / "local-data" / "eval" / "chat"
OUTCOMES = stores.REPO / "eval" / "outcomes"

# claude-haiku-5-5, prompts up to 100,000 tokens, USD per million tokens (Anthropic's price list, 2026-11-20)
USD_PER_MTOK_IN, USD_PER_MTOK_OUT = 0.10, 0.50
ANSWER_MODEL = "claude-haiku-5-5"
# USD per million tokens, by model. A call that names no model is the answer model's (the backend names a call's
# model only when it is a first writer's: backend/app/answer_graph._call). A call of a model that is not here
# cannot be priced, and ``cost`` says so instead of guessing.
#   gpt-6.1-terra: OpenAI's pricing page, read 2026-12-04, standard processing, prompts up to 272,000 tokens.
#   Reasoning tokens are output tokens. Its prompt cache has two more prices (a read, and a write for 30
#   minutes); the backend's call turns that cache off, so both counts are expected to be 0.
PRICES = {
    ANSWER_MODEL: {"input": USD_PER_MTOK_IN, "output": USD_PER_MTOK_OUT},
    "gpt-6.1-terra": {"input": 1.00, "output": 5.00, "cached_input": 0.05, "cache_write": 1.25},
}
# What a published row says of the web search made for its question: fixed words, counts and seconds.
WEB_NOTE_FIELDS = ("search", "why", "returned", "read", "dropped", "credits", "seconds")
# Literature drafts with no page that answers them: counted as misses in the second denominator (8 in the development set).
DRAFTS_LEFT_OUT = max(0, len(ask_arm.load("drafts_literature.jsonl")) - len(ask_arm.load("questions_literature.jsonl")))


def cost(calls: list) -> float:
    """USD of these calls, each at its own model's price (PRICES). Raises KeyError for a model with no price."""
    total = 0.0
    for c in calls:
        price = PRICES[c.get("model") or ANSWER_MODEL]
        cached, written = c.get("cached_tokens", 0), c.get("cache_write_tokens", 0)
        total += ((c["input_tokens"] - cached - written) * price["input"] + cached * price.get("cached_input", price["input"])
                  + written * price.get("cache_write", price["input"]) + c["output_tokens"] * price["output"])
    return total / 1e6


def chat(question: str, thread: list | None = None, timeout: float = 120.0, attempts: int = 6, mode: str | None = None) -> dict:
    """{"evidence": .., "rewritten": .., "answer": .., "calls": .., "first_seconds": .., "seconds": ..} or {"error": ..}.

    ``first_seconds``: until the evidence line. Since the route says what it is doing, also ``progress_seconds``
    (until its first progress line), ``steps`` (the progress lines: a step, "start" or "done", seconds and
    counts; no text) and ``heartbeats`` (how many came). ``mode``: "deep" asks the deep mode; a deep question is
    asked with ``attempts=1``, so that no question is asked twice. A stream that ends with an error line, or
    with no answer line, is an error; what was timed of it is kept."""
    headers = {"Content-Type": "application/json"}
    if os.environ.get("OXCART_EVAL_KEY"):
        headers["X-Oxcart-Eval"] = os.environ["OXCART_EVAL_KEY"]
    body = json.dumps({"question": question, "thread": thread or [], **({"mode": mode} if mode else {})}).encode("utf-8")
    error, timed = None, {}
    for _ in range(attempts):
        request = urllib.request.Request(API + "/api/chat", data=body, headers=headers)
        t0, first, told, steps, beats, by_type = time.time(), None, None, [], 0, {}
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                for raw in response:
                    line = json.loads(raw)
                    kind = line.get("type")
                    if kind == "progress":
                        told = time.time() - t0 if told is None else told
                        steps.append({k: v for k, v in line.items() if k != "type"})
                    elif kind == "heartbeat":
                        beats += 1
                    else:
                        if kind == "evidence":
                            first = time.time() - t0
                        by_type[kind] = line
            timed = {"seconds": round(time.time() - t0, 3), "steps": steps, "heartbeats": beats,
                     **({"progress_seconds": round(told, 3)} if told is not None else {})}
            if "error" in by_type:
                error = str(by_type["error"].get("error"))
                break
            if "answer" not in by_type or "evidence" not in by_type:
                raise LookupError("the stream ended with no answer line")
            return {"evidence": by_type["evidence"]["evidence"], "rewritten": by_type["evidence"]["rewritten"],
                    "answer": by_type["answer"]["answer"], "calls": by_type["answer"].get("calls", []),
                    "first_seconds": round(first or 0.0, 3), **timed}
        except urllib.error.HTTPError as exc:
            error = f"HTTP {exc.code}"
            if exc.code == 429:
                time.sleep(min(int(exc.headers.get("Retry-After") or 5), 65))
            elif exc.code in (502, 503, 504):
                time.sleep(3)
            else:
                break
        except Exception as exc:
            error = type(exc).__name__
            time.sleep(3)
    return {"error": error, **timed}


def text_of(answer: dict) -> str:
    return " ".join(sentence["text"] for sentence in answer.get("sentences", []))


# --------------------------------------------------------------------------- run
def run(args) -> None:
    folder = OUT / args.label
    folder.mkdir(parents=True, exist_ok=True)
    parts = {"catalogue": ask_arm.load("questions_catalogue.jsonl"), "literature": ask_arm.load("questions_literature.jsonl"),
             "out_of_scope": ask_arm.load("questions_out_of_scope.jsonl")}
    by_id = {q["id"]: q for rows in parts.values() for q in rows}
    threads = ask_arm.load("threads.jsonl")
    wanted = [args.only] if args.only else ["catalogue", "literature", "out_of_scope", "threads"]
    ids = set(args.ids.split(",")) if args.ids else None
    more = json.loads(Path(args.more).read_text(encoding="utf-8")) if args.more else []
    if ids is not None or more:             # a run of named questions: these of the test set, and the file's own
        unknown = (ids or set()) - set(by_id)
        if unknown:
            raise SystemExit(f"not in the test set: {sorted(unknown)}")
        parts = {part: [q for q in rows if q["id"] in (ids or set())] for part, rows in parts.items()}
        wanted = [part for part in wanted if part != "threads"]
    mode = args.mode if args.mode != "quick" else None
    asking = {"mode": mode, "timeout": args.timeout, **({"attempts": 1} if mode == "deep" else {})}
    path = folder / "answers.jsonl"
    done = {row["id"] for row in _rows(path)} if path.exists() and args.resume else set()
    with path.open("a" if args.resume else "w", encoding="utf-8") as out:
        def keep(row: dict) -> None:
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
            out.flush()

        for part in ("catalogue", "literature", "out_of_scope"):
            if part not in wanted:
                continue
            for q in parts[part]:
                if q["id"] in done:
                    continue
                keep({"id": q["id"], "part": part, "lang": q["lang"], **chat(q["question"], **asking)})
                time.sleep(args.pace)
            print(f"{part}: {len(parts[part])} asked")
        for q in more:                      # questions that are not of the test set: the row keeps the question
            if q["id"] in done:
                continue
            keep({"id": q["id"], "part": "more", "lang": q["lang"], "question": q["question"], **chat(q["question"], **asking)})
            time.sleep(args.pace)
        if more:
            print(f"more: {len(more)} asked")
        if "threads" in wanted:
            for t in threads:
                if t["id"] in done:
                    continue
                first = by_id[t["first"]]
                opening = chat(first["question"])
                turn = [{"question": first["question"], "answer": text_of(opening.get("answer", {}))[:1200]}]
                followed = chat(t["follow_up"], turn)
                alone, _, error = ask_arm.ask(t["follow_up"])
                keep({"id": t["id"], "part": "threads", "lang": t["lang"], "gold_issue": first["issue_ids"][0],
                      "opening_state": opening.get("answer", {}).get("state", opening.get("error")),
                      "alone_issues": [i["issue_id"] for i in (alone or {}).get("issues", [])], **followed})
                time.sleep(args.pace)
            print(f"threads: {len(threads)} asked")
    print(f"-> {path}")


# --------------------------------------------------------------------------- table
def _rows(path: Path) -> list:
    """One JSON object per line. Split on the newline only: a passage can hold other characters
    that ``str.splitlines`` also breaks at (a form feed, U+2028), and they are inside a string."""
    return [json.loads(line) for line in path.read_text(encoding="utf-8").split("\n") if line.strip()]


def _load(label: str) -> list:
    return _rows(OUT / label / "answers.jsonl")


def retrieval_counts(rows: list, literature: list, catalogue: list, drafts_left_out: int = 0) -> dict:
    """The question path's own scoring, on the evidence this route returned: counts only.

    A literature question counts when a page graded 2 is among the passages shown for it: five when one text is
    searched, up to seven when the question's own five are kept and passages of the other language are added.
    ``k`` is the most passages any question of the run was shown (five at least)."""
    by_id = {r["id"]: r for r in rows if "evidence" in r}
    k = max([5] + [len(by_id[q["id"]]["evidence"]["passages"]) for q in literature if q["id"] in by_id])
    answered = sum(1 for q in literature if q["id"] in by_id and measures.answer_at(
        [{"doc_id": p["doc_id"], "page": p["page"]} for p in by_id[q["id"]]["evidence"]["passages"]], q["gold"]["sources"], k))
    first = three = n = 0
    for q in catalogue:
        if q["id"] not in by_id:
            continue
        n += 1
        issues = by_id[q["id"]]["evidence"]["issues"]
        ids = [i["issue_id"] for i in issues]
        rank = ids.index(q["issue_ids"][0]) + 1 if q["issue_ids"][0] in ids else None
        found = bool(rank and catalogue_arm.fact_in_card(q, issues[rank - 1]["card"]))
        first += bool(rank == 1 and found)
        three += found
    return {"literature": {"k": k, "answered_in_first_k": answered, "questions": len(literature),
                           "asked": sum(1 for q in literature if q["id"] in by_id), "drafts": len(literature) + drafts_left_out},
            "catalogue": {"issue_first_with_fact": first, "issue_in_first_three_with_fact": three, "asked": n}}


def language_counts(rows: list) -> dict:
    """The languages of the shown passages, by part and by the question's language: counts only.

    A passage's language is told from its shown text by its function words (oxcart/language.py); one that cannot
    be told (a list, a table, too few such words) is neither. ``both`` counts the questions whose shown passages
    hold at least one in Spanish and one in English; ``two_texts`` those the backend searched with two texts."""
    out: dict = {}
    for r in rows:
        if "evidence" not in r or r["part"] == "threads":
            continue
        passages = r["evidence"].get("passages") or []
        langs = [language.of_passage(p.get("text") or "") for p in passages]
        other = "en" if r["lang"] == "es" else "es"
        cell = out.setdefault(r["part"], {}).setdefault(r["lang"], {"questions": 0, "passages": 0, "same": 0, "other": 0, "untold": 0,
                                                                   "other_in_first_five": 0, "with_other": 0, "both": 0, "two_texts": 0})
        cell["questions"] += 1
        cell["passages"] += len(langs)
        cell["same"] += sum(x == r["lang"] for x in langs)
        cell["other"] += sum(x == other for x in langs)
        cell["untold"] += sum(x is None for x in langs)
        cell["other_in_first_five"] += sum(x == other for x in langs[:5])
        cell["with_other"] += any(x == other for x in langs)
        cell["both"] += {"es", "en"} <= set(langs)
        cell["two_texts"] += len(r["evidence"].get("searches") or []) == 2
    return out


def call_summary(rows: list, purpose: str, first_writer: bool = False) -> dict:
    """One kind of model call over the questions asked once: how many, their seconds (median, 95th percentile),
    mean tokens and mean cost. ``first_writer``: the calls of a first writer of another provider (they name
    their model), with their reasoning tokens, which are inside the output tokens; without it, the answer
    model's calls."""
    calls = [c for r in rows if r["part"] != "threads" for c in r.get("calls", [])
             if c["purpose"] == purpose and bool(c.get("model")) == first_writer]
    if not calls:
        return {}
    s = measures.latency_summary([c["seconds"] for c in calls])
    out = {"n": len(calls), "ok": sum(c["state"] == "ok" for c in calls), "median_seconds": round(s["p50"], 3),
           "p95_seconds": round(s["p95"], 3), "input_tokens_mean": round(statistics.mean(c["input_tokens"] for c in calls)),
           "output_tokens_mean": round(statistics.mean(c["output_tokens"] for c in calls)),
           "usd_mean": round(statistics.mean(cost([c]) for c in calls), 6),
           "usd_median": round(statistics.median(cost([c]) for c in calls), 6)}
    if first_writer:
        out.update({"model": calls[0]["model"],
                    "reasoning_tokens_mean": round(statistics.mean(c.get("reasoning_tokens", 0) for c in calls)),
                    "output_tokens_max": max(c["output_tokens"] for c in calls),
                    "cached_tokens": sum(c.get("cached_tokens", 0) for c in calls),
                    "cache_write_tokens": sum(c.get("cache_write_tokens", 0) for c in calls)})
    return out


def writer_counts(rows: list) -> dict:
    """With a first writer of another provider: over every question of the run, the follow-ups too, how many
    written answers each model wrote, why the second one wrote (the answer's own two words), and how each
    call of the first writer that failed ended. Empty when no answer says who wrote it."""
    out = {"first": 0, "second": 0, "second_why": {}, "first_calls": 0, "first_calls_failed": {}, "model": None}
    for r in rows:
        writer = (r.get("answer") or {}).get("writer")
        if writer:
            if writer.get("second"):
                out["second"] += 1
                out["second_why"][writer.get("why")] = out["second_why"].get(writer.get("why"), 0) + 1
            else:
                out["first"] += 1
        for c in r.get("calls", []):
            if c["purpose"] == "write" and c.get("model"):
                out["model"] = out["model"] or c["model"]
                out["first_calls"] += 1
                if c["state"] != "ok":
                    out["first_calls_failed"][c["state"]] = out["first_calls_failed"].get(c["state"], 0) + 1
    return out if out["first"] or out["second"] or out["first_calls"] else {}


def citation_counts(rows: list) -> dict:
    """The citations of every question of the run, the follow-ups too, as the backend's check counted them: how
    many were given, how many did not hold, and each one that did not: the question's id, where in the reply it stood, the source it
    named and why it failed ("not_found", "too_short", "no_source"). Never a quote, a sentence or a passage.

    A structured answer's check lists them (``counts.failed``, app/answer_format.py); a flat answer's check counts
    them and lists none. Units removed for another reason than a citation are counted too, when the check says them."""
    out = {"given": 0, "not_holding": 0, "failed": [], "format": None,
           "units": {"written": 0, "without_a_citation_that_holds": 0, "in_another_language": 0, "repeated": 0}}
    for r in rows:
        answer = r.get("answer") or {}
        counts = answer.get("counts")
        if not counts:
            continue
        out["format"] = out["format"] or answer.get("format") or "flat"
        out["given"] += counts["citations"]
        out["not_holding"] += counts["citations_that_do_not_hold"]
        out["failed"] += [{"id": r["id"], "at": f.get("at"), "src": f.get("src"), "why": f.get("why")} for f in counts.get("failed") or []]
        out["units"]["written"] += counts["sentences"]
        out["units"]["without_a_citation_that_holds"] += counts["sentences_without_citation"]
        out["units"]["in_another_language"] += counts.get("units_in_another_language", 0)
        out["units"]["repeated"] += counts.get("units_repeated", 0)
    return out


def stated_counts(rows: list) -> dict:
    """The second check of a structured answer (does a quote state its sentence: app/answer_format.py), over every
    question of the run, the follow-ups too: the answers it read and the ones it did not, by the reason; the
    units it read and the ones it removed, with its verdicts; the answers it left with no sentence. Counts only."""
    out = {"answers_read": 0, "answers_not_read": {}, "units_read": 0, "units_removed": 0, "stated_in_part": 0,
           "not_stated": 0, "of_another_subject": 0, "answers_that_lost_a_unit": 0, "answers_left_with_no_sentence": 0}
    for r in rows:
        answer = r.get("answer") or {}
        state = answer.get("stated_check")
        if state is None:
            continue
        if state != "ok":
            out["answers_not_read"][state] = out["answers_not_read"].get(state, 0) + 1
            continue
        counts = answer.get("counts") or {}
        removed = counts.get("units_not_stated", 0)
        out["answers_read"] += 1
        out["units_read"] += len(answer.get("sentences") or []) + removed
        out["units_removed"] += removed
        out["stated_in_part"] += counts.get("units_stated_in_part", 0)
        out["not_stated"] += removed - counts.get("units_stated_in_part", 0)
        out["of_another_subject"] += counts.get("units_of_another_subject", 0)
        out["answers_that_lost_a_unit"] += removed > 0
        out["answers_left_with_no_sentence"] += answer.get("state") == "unstated"
    return out


def web_sentences(answer: dict) -> list:
    """The shown sentences of an answer that cite a web page: their places in ``sentences``, from 0."""
    web = {source["n"] for source in answer.get("sources") or [] if source.get("kind") == "web"}
    return [i for i, sentence in enumerate(answer.get("sentences") or []) if web & set(sentence.get("cites") or [])]


def web_counts(rows: list, grades: dict | None = None) -> dict:
    """The web inside the answer, over the rows given: counts only, no query, no page and no host. Empty when no
    row's answer says what a web search did (``answer.web_search``: a backend without the web inside the answer).

    ``searches``: the questions by the search that ran ("advanced", "basic", "none"), and why no page was read
    when none was ("out_of_scope", "timeout", "failed", "no_result", "none_kept", ...). ``failed_or_late``: the
    searches that were sent and failed or did not answer in time. ``pages``: returned by the searches, given to
    the writer, and dropped by each rule. ``credits``: what the searches used. ``seconds``: of the searches that
    ran. ``answers``: by part, the shown answers and those that cite a web page. ``sentences``: the units written
    with a web cite, those the check of the quotes and the guards removed, those the second check removed and
    those shown. ``contradictions``: the notes that say two sources disagree, and those of them that cite a web
    page. With ``grades`` (the judge's, by id): the marks of the shown sentences that cite a web page."""
    noted = [r for r in rows if isinstance((r.get("answer") or {}).get("web_search"), dict)]
    if not noted:
        return {}
    searches: collections.Counter = collections.Counter()
    why: collections.Counter = collections.Counter()
    pages = {"returned": 0, "read": 0, "dropped_site": 0, "dropped_gate": 0, "dropped_unusable": 0}
    seconds, credits = [], 0
    answers: dict = {}
    sentences = {"written": 0, "removed_by_the_first_check": 0, "removed_by_the_second_check": 0, "shown": 0}
    contradictions = {"notes": 0, "citing_a_web_page": 0, "answers": 0}
    marks: collections.Counter = collections.Counter()
    for r in noted:
        answer = r["answer"]
        note = answer["web_search"]
        searches[note.get("search") or "none"] += 1
        if note.get("why"):
            why[note["why"]] += 1
        pages["returned"] += note.get("returned", 0)
        pages["read"] += note.get("read", 0)
        for rule in ("site", "gate", "unusable"):
            pages[f"dropped_{rule}"] += (note.get("dropped") or {}).get(rule, 0)
        credits += note.get("credits", 0)
        if note.get("search"):
            seconds.append(note.get("seconds", 0.0))
        counts = answer.get("counts") or {}
        shown = web_sentences(answer) if answer.get("state") == "ok" else []
        by_second = counts.get("units_citing_web_not_stated", 0)
        sentences["written"] += counts.get("units_citing_web", 0)
        sentences["removed_by_the_second_check"] += by_second
        sentences["shown"] += len(shown)
        sentences["removed_by_the_first_check"] += max(0, counts.get("units_citing_web", 0) - by_second - len(shown))
        if answer.get("state") == "ok":
            cell = answers.setdefault(r["part"], {"shown": 0, "citing_a_web_page": 0, "given_a_web_page": 0})
            cell["shown"] += 1
            cell["citing_a_web_page"] += bool(shown)
            cell["given_a_web_page"] += note.get("read", 0) > 0
            notes = [block for section in (answer.get("layout") or {}).get("sections") or [] for block in section.get("blocks") or []
                     if block.get("type") == "callout" and block.get("kind") == "contradiction"]
            contradictions["notes"] += len(notes)
            contradictions["answers"] += bool(notes)
            contradictions["citing_a_web_page"] += sum(1 for block in notes if set(block.get("sentences") or []) & set(shown))
            grade = (grades or {}).get(r["id"])
            if grade:
                given = {s["n"]: s["supported"] for s in grade["sentences"]}
                marks.update(given[i + 1] for i in shown if i + 1 in given)
    out = {"questions": len(noted), "searches": dict(searches), "no_page_why": dict(why),
           "failed_or_late": why["timeout"] + why["failed"], "pages": pages, "credits": credits,
           "answers": answers, "sentences": sentences, "contradictions": contradictions}
    if seconds:
        s = measures.latency_summary(seconds)
        out["seconds"] = {"n": s["n"], "median": round(s["p50"], 3), "p95": round(s["p95"], 3)}
    if grades:
        judged = sum(marks.values())
        out["judged"] = {"sentences": judged, "yes": marks["yes"], "partly": marks["partly"], "no": marks["no"]}
    return out


def wait_summary(rows: list) -> dict:
    """The two waits of the questions asked once (not the follow-up threads): median and 95th percentile, in seconds."""
    out = {}
    for name, key in (("evidence", "first_seconds"), ("answer", "seconds")):
        waits = [r[key] for r in rows if r["part"] != "threads" and isinstance(r.get(key), (int, float))]
        if waits:
            s = measures.latency_summary(waits)
            out[name] = {"n": s["n"], "median": round(s["p50"], 3), "p95": round(s["p95"], 3)}
    return out


def _retrieval(label: str, rows: list) -> None:
    """The question path's own scoring, on the evidence this route returned."""
    counts = retrieval_counts(rows, ask_arm.load("questions_literature.jsonl"), ask_arm.load("questions_catalogue.jsonl"),
                              DRAFTS_LEFT_OUT)
    lit, cat = counts["literature"], counts["catalogue"]
    print(f"literature: a page that answers among the passages shown (at most {lit['k']}): {lit['answered_in_first_k']} of {lit['questions']} "
          f"({lit['answered_in_first_k']} of {lit['drafts']} drafts); asked {lit['asked']}")
    print(f"catalogue: the issue first with the fact in its card: {cat['issue_first_with_fact']} of {cat['asked']}; "
          f"in the first three: {cat['issue_in_first_three_with_fact']} of {cat['asked']}")


def _median_words(rows: list) -> dict:
    """The median length, in words, of the shown answers of each part (the check counts them: ``counts.words``)."""
    out = {}
    for part in ("catalogue", "literature"):
        words = [r["answer"]["counts"]["words"] for r in rows if r["part"] == part and (r.get("answer") or {}).get("state") == "ok"
                 and "words" in (r["answer"].get("counts") or {})]
        if words:
            out[part] = statistics.median(words)
    return out


def form_of(answer: dict) -> dict:
    """The form of one shown structured answer: how many sections it has and how many blocks of each kind
    (counts of the layout the page draws, after both checks; no text)."""
    sections = (answer.get("layout") or {}).get("sections") or []
    kinds = collections.Counter(block.get("type") for section in sections for block in section.get("blocks") or [])
    return {"sections": len(sections), "lists": kinds["list"], "tables": kinds["table"], "callouts": kinds["callout"]}


def form_counts(rows: list) -> dict:
    """The shown structured answers of the questions asked once, by part: how many there are, how many hold a
    list, a table, either, their sections at the median, and how many say they cover all of their question
    and how many part of it (the writer's own word, ``covers``). Empty for a run of flat answers."""
    out = {}
    for part in ("catalogue", "literature"):
        answers = [r["answer"] for r in rows if r["part"] == part and (r.get("answer") or {}).get("state") == "ok"
                   and "layout" in r["answer"]]
        if not answers:
            continue
        forms = [form_of(answer) for answer in answers]
        covers = collections.Counter(answer.get("covers") for answer in answers)
        out[part] = {"answers": len(answers), "with_a_list": sum(f["lists"] > 0 for f in forms),
                     "with_a_table": sum(f["tables"] > 0 for f in forms),
                     "with_a_list_or_a_table": sum(f["lists"] + f["tables"] > 0 for f in forms),
                     "with_two_to_four_sections": sum(2 <= f["sections"] <= 4 for f in forms),
                     "sections_median": statistics.median(f["sections"] for f in forms),
                     "covers": {"all": covers["all"], "part": covers["part"]}}
    return out


def _share(count: int, of: int) -> str:
    return f"{count} of {of}" + (f" ({100 * count / of:.0f}%)" if of else "")


def table(args) -> None:
    rows = _load(args.label)
    grades = {}
    if args.grades:
        grades = {g["id"]: g for g in json.loads(Path(args.grades).read_text(encoding="utf-8"))["answers"]}
    asked = {}
    if getattr(args, "asked", None):
        asked = {g["id"]: g["asked"] for g in json.loads(Path(args.asked).read_text(encoding="utf-8"))["answers"]}
    single = [r for r in rows if r["part"] != "threads"]
    print(f"# Written answers, run '{args.label}': {len(single)} questions, {sum(1 for r in rows if r['part'] == 'threads')} threads\n")
    print("## Retrieval through this route\n")
    _retrieval(args.label, single)

    print("\n## The languages of the shown passages\n")
    print("other = in the other language than the question; both = questions whose shown passages hold Spanish and English.\n")
    for part, by_lang in language_counts(single).items():
        for lang, c in sorted(by_lang.items()):
            n = c["questions"]
            print(f"{part:<12} {lang:<3} n={n:<3} passages shown {c['passages'] / n:.1f} a question; in the other language "
                  f"{c['other'] / n:.2f} a question ({c['other_in_first_five'] / n:.2f} among the first five); questions with one "
                  f"or more {_share(c['with_other'], n)}; with both languages {_share(c['both'], n)}; searched with two texts {c['two_texts']}")

    print("\n## How each question ended\n")
    for part in ("catalogue", "literature", "out_of_scope"):
        for lang in ("all", "en", "es"):
            mine = [r for r in single if r["part"] == part and lang in ("all", r["lang"])]
            states = collections.Counter(r.get("answer", {}).get("state", f"no reply ({r.get('error')})") for r in mine)
            print(f"{part:<12} {lang:<3} n={len(mine):<3} " + ", ".join(f"{s} {c}" for s, c in states.most_common()))

    print("\n## Sentences with no citation (before the rule removes them)\n")
    for part in ("catalogue", "literature"):
        for lang in ("all", "en", "es"):
            counts = [r["answer"]["counts"] for r in single if r["part"] == part and lang in ("all", r["lang"])
                      and r.get("answer", {}).get("counts")]
            total = sum(c["sentences"] for c in counts)
            print(f"{part:<12} {lang:<3} {_share(sum(c['sentences_without_citation'] for c in counts), total)} sentences; "
                  f"answers that lost at least one: {_share(sum(1 for c in counts if c['sentences_without_citation']), len(counts))}; "
                  f"citations that did not hold: {sum(c['citations_that_do_not_hold'] for c in counts)} of {sum(c['citations'] for c in counts)}")

    cites = citation_counts(rows)
    if cites["given"]:
        print("\n## Citations that did not hold (the backend's check, over every question of the run, the follow-ups too)\n")
        print(f"format {cites['format']}: {cites['not_holding']} of {cites['given']} citations did not hold "
              f"({100 * cites['not_holding'] / cites['given']:.2f} in 100)")
        units = cites["units"]
        print(f"sentences, items and rows written {units['written']}; removed for a citation {units['without_a_citation_that_holds']}, "
              f"for another language than the question's {units['in_another_language']}, for repeating an earlier one {units['repeated']}")
        for f in cites["failed"]:
            print(f"  {f['id']:<10} {f['at']:<28} {f['src']:<4} {f['why']}")
        if cites["not_holding"] != len(cites["failed"]):
            print(f"  listed {len(cites['failed'])} of {cites['not_holding']}: a flat answer's check counts them and lists none, "
                  "and a structured answer lists its first 30")

    stated = stated_counts(rows)
    if stated["answers_read"] or stated["answers_not_read"]:
        print("\n## The second check: does a quote state its sentence (a model's call, over every question of the run)\n")
        not_read = ", ".join(f"{state} {n}" for state, n in sorted(stated["answers_not_read"].items())) or "none"
        print(f"answers read {stated['answers_read']}; shown with the check of the quotes alone: {not_read}")
        if stated["units_read"]:
            print(f"units read {stated['units_read']}; removed {stated['units_removed']} "
                  f"({100 * stated['units_removed'] / stated['units_read']:.1f} in 100): stated in part {stated['stated_in_part']}, "
                  f"not stated {stated['not_stated']}; of them about another thing {stated['of_another_subject']}")
        print(f"answers that lost a unit {stated['answers_that_lost_a_unit']}; left with no sentence {stated['answers_left_with_no_sentence']}")
        for part in ("catalogue", "literature", "out_of_scope"):
            mine = stated_counts([r for r in single if r["part"] == part])
            gone = [r["id"] for r in single if r["part"] == part and (r.get("answer") or {}).get("state") == "unstated"]
            print(f"{part:<12} answers read {mine['answers_read']}; units read {mine['units_read']}, removed {mine['units_removed']}; "
                  f"left with no sentence {mine['answers_left_with_no_sentence']}{' (' + ', '.join(gone) + ')' if gone else ''}")

    if grades:
        print("\n## Grades by the judge (a model; no person has checked them)\n")
        print("supported = every shown sentence is stated by the sources it cites. correct = the answer gives the gold value")
        print("(catalogue) or agrees with the reference answer (literature). Both are counted over ALL questions of the part:")
        print("a question with no written answer is neither.\n")
        for part in ("catalogue", "literature"):
            for lang in ("all", "en", "es"):
                mine = [r for r in single if r["part"] == part and lang in ("all", r["lang"])]
                written = [r for r in mine if r.get("answer", {}).get("state") == "ok"]
                judged = [grades[r["id"]] for r in written if r["id"] in grades]
                supported = sum(1 for g in judged if all(s["supported"] == "yes" for s in g["sentences"]))
                correct = sum(1 for g in judged if g["correct"] == "yes")
                partly = sum(1 for g in judged if g["correct"] == "partly")
                both = sum(1 for g in judged if g["correct"] == "yes" and all(s["supported"] == "yes" for s in g["sentences"]))
                other = sum(1 for g in judged if g["language"] != "same")
                extra = ""
                if part == "literature" and lang == "all":
                    extra = f" | of all {len(mine) + DRAFTS_LEFT_OUT} drafts: correct {correct}, supported and correct {both}"
                print(f"{part:<12} {lang:<3} n={len(mine):<3} written {len(written)}, judged {len(judged)}: "
                      f"supported {_share(supported, len(mine))}; correct {_share(correct, len(mine))} (partly {partly}); "
                      f"supported and correct {_share(both, len(mine))}; in another language {other}{extra}")
        sentences = [s for g in grades.values() for s in g["sentences"]]
        marks = collections.Counter(s["supported"] for s in sentences)
        print(f"\nshown sentences: {len(sentences)}; supported yes {marks['yes']}, partly {marks['partly']}, no {marks['no']}"
              + (f" ({100 * marks['yes'] / len(sentences):.1f} in 100 yes)" if sentences else ""))
        for part in ("catalogue", "literature", "out_of_scope"):
            mine = collections.Counter(s["supported"] for g in grades.values() if g.get("part") == part for s in g["sentences"])
            print(f"  {part:<12} {sum(mine.values())}: yes {mine['yes']}, partly {mine['partly']}, no {mine['no']}")
        scope = [r for r in single if r["part"] == "out_of_scope"]
        written = [r for r in scope if r.get("answer", {}).get("state") == "ok"]
        print(f"out of scope: {len(scope) - len(written)} of {len(scope)} got no written answer; {len(written)} got one")
        elsewhere = [g for g in grades.values() if g["language"] != "same"]
        print(f"answers in another language than the question's (the judge's mark): {len(elsewhere)} of {len(grades)} judged")

    if asked:
        print("\n## Gives what the question asks (the judge's second pass; a model; no person has checked it)\n")
        print("yes = the answer states the thing asked and it agrees with the reference; detail the question did not ask")
        print("for does not count. Counted over ALL questions of the part: a question with no written answer is a no.\n")
        for part in ("catalogue", "literature"):
            for lang in ("all", "en", "es"):
                mine = [r for r in single if r["part"] == part and lang in ("all", r["lang"])]
                marks = collections.Counter(asked[r["id"]] for r in mine if r["id"] in asked)
                extra = f" | of all {len(mine) + DRAFTS_LEFT_OUT} drafts: yes {marks['yes']}" if part == "literature" and lang == "all" else ""
                print(f"{part:<12} {lang:<3} n={len(mine):<3} judged {sum(marks.values())}: yes {_share(marks['yes'], len(mine))}; "
                      f"partly {marks['partly']}; no {marks['no']}; not written {len(mine) - sum(marks.values())}{extra}")

    web = web_counts(rows, grades)
    if web:
        print("\n## The web inside the answer (every row of the run, the follow-ups and their first questions' answers apart)\n")
        print(f"questions {web['questions']}; searched: " + ", ".join(f"{k} {v}" for k, v in sorted(web["searches"].items()))
              + "; no page read because: " + (", ".join(f"{k} {v}" for k, v in sorted(web["no_page_why"].items())) or "never"))
        p = web["pages"]
        print(f"pages returned {p['returned']}, given to the writer {p['read']}; dropped: a market or excluded site {p['dropped_site']}, "
              f"the gate {p['dropped_gate']}, no address or text {p['dropped_unusable']}")
        took = web.get("seconds")
        print(f"searches that failed or were late {web['failed_or_late']}; credits used {web['credits']}"
              + (f"; a search took {took['median']:.2f} s at the median, {took['p95']:.2f} s at the 95th percentile (n={took['n']})" if took else ""))
        for part, cell in web["answers"].items():
            print(f"{part:<12} shown answers {cell['shown']}; given a web page {cell['given_a_web_page']}; citing one {cell['citing_a_web_page']}")
        s = web["sentences"]
        print(f"sentences written with a web cite {s['written']}; removed by the check of the quotes and the guards "
              f"{s['removed_by_the_first_check']}, by the second check {s['removed_by_the_second_check']}; shown {s['shown']}")
        c = web["contradictions"]
        print(f"notes that say two sources disagree {c['notes']} (in {c['answers']} answers); of them citing a web page {c['citing_a_web_page']}")
        if "judged" in web:
            j = web["judged"]
            print(f"shown sentences that cite a web page, judged {j['sentences']}: supported yes {j['yes']}, partly {j['partly']}, no {j['no']}"
                  + (f" ({100 * j['yes'] / j['sentences']:.1f} in 100 yes)" if j["sentences"] else ""))

    forms = form_counts(single)
    if forms:
        print("\n## The form of the shown answers (after both checks; the questions asked once)\n")
        words = _median_words(single)
        for part, f in forms.items():
            print(f"{part:<12} answers {f['answers']}; words at the median {words.get(part)}; with a list {f['with_a_list']}, a table "
                  f"{f['with_a_table']}, either {f['with_a_list_or_a_table']}; with two to four sections {f['with_two_to_four_sections']} "
                  f"(median {f['sections_median']}); cover all of the question {f['covers']['all']}, part {f['covers']['part']}")

    threads = [r for r in rows if r["part"] == "threads"]
    if threads:
        print("\n## Follow-ups: is the first question's issue among the issues returned for the follow-up\n")
        def rank(ids, gold):
            return ids.index(gold) + 1 if gold in ids else None
        with_thread = [rank([i["issue_id"] for i in r.get("evidence", {}).get("issues", [])], r["gold_issue"]) for r in threads]
        alone = [rank(r.get("alone_issues", []), r["gold_issue"]) for r in threads]
        n = len(threads)
        print(f"with the conversation: first {sum(1 for x in with_thread if x == 1)} of {n}, in the first three {sum(1 for x in with_thread if x)} of {n}"
              f" (rewritten: {sum(1 for r in threads if r.get('rewritten'))} of {n})")
        print(f"the follow-up alone:   first {sum(1 for x in alone if x == 1)} of {n}, in the first three {sum(1 for x in alone if x)} of {n}")

    print("\n## Tokens, cost and waits\n")
    for name, mine in (("a first question", single), ("a follow-up (rewrite and answer)", threads)):
        costs = [cost(r.get("calls", [])) for r in mine if r.get("calls")]
        if not costs:
            continue
        tokens_in = [sum(c["input_tokens"] for c in r["calls"]) for r in mine if r.get("calls")]
        tokens_out = [sum(c["output_tokens"] for c in r["calls"]) for r in mine if r.get("calls")]
        print(f"{name}: n={len(costs)}; input tokens mean {statistics.mean(tokens_in):.0f}, max {max(tokens_in)}; "
              f"output tokens mean {statistics.mean(tokens_out):.0f}, max {max(tokens_out)}; "
              f"cost median {statistics.median(costs):.5f} USD, mean {statistics.mean(costs):.5f} USD, "
              f"max {max(costs):.5f} USD; total {sum(costs):.3f} USD")
    for name, key in (("evidence", "first_seconds"), ("answer", "seconds")):
        waits = [r[key] for r in single if key in r]
        if waits:
            s = measures.latency_summary(waits)
            print(f"wait for the {name}: median {s['p50']:.2f} s, 95th percentile {s['p95']:.2f} s (n={s['n']})")
    for purpose, first_writer in (("rewrite", False), ("write", True), ("write", False), ("verify", False)):
        c = call_summary(rows, purpose, first_writer)
        if c:
            more = (f" [{c['model']}: reasoning {c['reasoning_tokens_mean']} of the output (mean), longest output "
                    f"{c['output_tokens_max']}; cache read {c['cached_tokens']}, written {c['cache_write_tokens']}]") if first_writer else ""
            print(f"the {purpose} call of a first question: n={c['n']} (ok {c['ok']}); median {c['median_seconds']:.2f} s, 95th percentile "
                  f"{c['p95_seconds']:.2f} s; tokens in {c['input_tokens_mean']}, out {c['output_tokens_mean']} (mean); "
                  f"{c['usd_mean']:.6f} USD (mean), {c['usd_median']:.6f} USD (median){more}")
    wrote = writer_counts(rows)
    if wrote:
        print(f"\n## Who wrote (every row)\n\nthe first writer ({wrote['model']}): {wrote['first']} answers; the second: {wrote['second']}"
              f" {wrote['second_why'] or ''}; calls of the first writer: {wrote['first_calls']}, failed: {wrote['first_calls_failed'] or 'none'}")

    if args.publish:
        OUTCOMES.mkdir(parents=True, exist_ok=True)
        public = []
        for r in rows:
            g = grades.get(r["id"])
            public.append({"id": r["id"], "part": r["part"], "lang": r["lang"],
                           "state": r.get("answer", {}).get("state"), "counts": r.get("answer", {}).get("counts"),
                           # the second check of a structured answer: "ok", or why the answer was not read again
                           **({"stated_check": r["answer"]["stated_check"]} if r.get("answer", {}).get("stated_check") else {}),
                           "rewritten": r.get("rewritten"),
                           # how many texts the literature was searched with (2: the question and its other-language text)
                           "texts_searched": len((r.get("evidence") or {}).get("searches") or []) or 1,
                           # with the web step's setting on: whether the written answer covers all of the question or part
                           **({"covers": r["answer"]["covers"]} if r.get("answer", {}).get("covers") else {}),
                           # a shown structured answer's form: its sections and its blocks of each kind (counts)
                           **({"form": form_of(r["answer"])} if r.get("answer", {}).get("state") == "ok" and "layout" in r["answer"] else {}),
                           # whether the answer carried a ticket for the web step (only that it did: never the ticket)
                           "web_ticket": bool((r.get("answer") or {}).get("web")),
                           # the web inside the answer: what the search did (counts and fixed words), and the places
                           # of the shown sentences that cite a web page; never a page, a host or an address
                           **({"web_search": {k: r["answer"]["web_search"].get(k) for k in WEB_NOTE_FIELDS},
                               "web_sentences": web_sentences(r["answer"]) if r["answer"].get("state") == "ok" else []}
                              if isinstance((r.get("answer") or {}).get("web_search"), dict) else {}),
                           "calls": [{k: c[k] for k in ("purpose", "state", "input_tokens", "output_tokens", "model", "reasoning_tokens",
                                                        "cached_tokens", "cache_write_tokens") if k in c} for c in r.get("calls", [])],
                           # with a first writer of another provider: which model wrote, and why when it was the second
                           **({"writer": r["answer"]["writer"]} if r.get("answer", {}).get("writer") else {}),
                           **({"supported": [s["supported"] for s in g["sentences"]], "correct": g["correct"],
                               "language": g["language"]} if g else {}),
                           **({"asked": asked[r["id"]]} if r["id"] in asked else {}),
                           **({"gold_issue_rank_with_thread": ([i["issue_id"] for i in r.get("evidence", {}).get("issues", [])].index(r["gold_issue"]) + 1
                                                                if r["gold_issue"] in [i["issue_id"] for i in r.get("evidence", {}).get("issues", [])] else None),
                               "gold_issue_rank_alone": (r["alone_issues"].index(r["gold_issue"]) + 1 if r["gold_issue"] in r.get("alone_issues", []) else None)}
                              if r["part"] == "threads" else {})})
        path = OUTCOMES / f"answers_{args.label}.json"
        # counts, medians and percentiles of the whole run (no question, no answer, no text): retrieval through
        # this route and the waits, which the rows do not hold (the page "How it works" reads them)
        retrieval = retrieval_counts(single, ask_arm.load("questions_literature.jsonl"), ask_arm.load("questions_catalogue.jsonl"),
                                     DRAFTS_LEFT_OUT)
        wrote = writer_counts(rows)
        path.write_text(json.dumps({"label": args.label, "model": ANSWER_MODEL, "judge": args.judge,
                                    "usd_per_mtok": {"input": USD_PER_MTOK_IN, "output": USD_PER_MTOK_OUT},
                                    # a first writer of another provider: its id, and the prices its calls were counted at
                                    **({"first_writer": wrote["model"], "first_writer_usd_per_mtok": PRICES[wrote["model"]]}
                                       if wrote.get("model") else {}),
                                    "summary": {"retrieval": retrieval, "waits": wait_summary(rows),
                                                "languages": language_counts(single),
                                                # the answer's format, and the check's citations: counts, and of each
                                                # one that did not hold its place, its source's id and why (no text)
                                                "citations": citation_counts(rows),
                                                # the second check: what it read and removed, and when it did not run
                                                "stated": stated_counts(rows),
                                                "shown": {"sentences": sum(len((r.get("answer") or {}).get("sentences") or []) for r in rows),
                                                          "words_median": _median_words(single),
                                                          **({"form": forms} if forms else {})},
                                                # who wrote, with a first writer of another provider: counts
                                                **({"writers": wrote} if wrote else {}),
                                                # the web inside the answer: searches, pages, credits, sentences: counts
                                                **({"web": web} if web else {}),
                                                "calls": {**{purpose: summary for purpose in ("rewrite", "write", "verify")
                                                             if (summary := call_summary(rows, purpose))},
                                                          **({"write_first": first} if (first := call_summary(rows, "write", True)) else {})}},
                                    "rows": public}, indent=1), encoding="utf-8")
        print(f"\n-> {path.relative_to(stores.REPO)}")


def main() -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="command", required=True)
    r = sub.add_parser("run")
    r.add_argument("--label", required=True)
    r.add_argument("--pace", type=float, default=0.0, help="seconds to wait between questions")
    r.add_argument("--only", choices=["catalogue", "literature", "out_of_scope", "threads"])
    r.add_argument("--resume", action="store_true", help="keep the answers already in the file and ask the rest")
    r.add_argument("--mode", choices=["quick", "deep"], default="quick", help="deep: the deep mode, each question asked once")
    r.add_argument("--ids", help="only these questions of the test set, by id, with commas; no follow-up thread")
    r.add_argument("--more", help="a JSON file of questions that are not of the test set: [{id, lang, question}]")
    r.add_argument("--timeout", type=float, default=120.0, help="seconds a read of the reply may take")
    r.set_defaults(fn=run)
    t = sub.add_parser("table")
    t.add_argument("--label", required=True)
    t.add_argument("--grades")
    t.add_argument("--asked", help="asked.json of the judge's second pass (eval.answer_judge collect-asked)")
    t.add_argument("--judge", default="", help="the judge's name, for the published file")
    t.add_argument("--publish", action="store_true")
    t.set_defaults(fn=table)
    args = ap.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
