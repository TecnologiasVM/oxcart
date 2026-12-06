"""The stored examples with their answers: the questions asked once, and the file the page's build fetches.

    python -m eval.stored_examples ask  --kept DIR [--ids ex-1,ex-2]
    python -m eval.stored_examples read --kept DIR                      the kept replies' numbers again, no call
    python -m eval.stored_examples make --kept DIR --ids ex-1,ex-2,... --out stored-answers.json [--passages EXPORT]

``ask`` sends each question of eval/data/stored_examples.json once, in deep mode, through the chat route of a
running backend (OXCART_API, OXCART_EVAL_KEY, as eval/chat_arm.py), keeps the whole reply in DIR/replies.jsonl
and prints numbers only. Every question is a paid deep question: one that is already kept is not asked again
unless it is named in --ids, and never a third time.

By program an answer passes with: state ok, no error, at least LEAST_SHOWN units shown, and the second check
removing at most a third of the units written (``passes``). Which of the passing ones are shown is chosen by a
reader outside this program; ``make`` writes the chosen ones, each with its last kept reply, which must pass.

The file ``make`` writes is public once it is on the figures host, for as long as it is there. So of a web
page an answer cites it holds what names the page and the words quoted from it, and not the page's text, which
a live answer shows to the one who asked; and an e-mail address standing in any of its text is replaced by
``ADDRESS_MARK``. ``make`` prints how many it replaced, never the address.

A kept reply names the figures of a passage's page only when the backend that answered had FIGURES_BASE set.
With ``--passages``, ``make`` names them afterwards, with no call: EXPORT is the folder of the literature's
export (``manifest.json`` and ``objects.jsonl.gz``, as scripts/load_cluster.py reads it). A kept reply holds
the shown excerpt of a passage, and the backend names figures from the passage's whole stored text, so each
shown passage is looked for among the passages loaded in the cluster, by its document, its page and its
excerpt, and its figures are named as the backend names them (app/figures.py, with FIGURES_BASE and
FIGURES_REMOVED set as the service has them). A passage that is not found, or is found more than once with
different figures, gets none; both are counted and printed.

DIR and the file ``make`` writes hold text of the literature: they stay outside the repository. The page's
build fetches the file from the figures host (frontend/scripts/store-examples.mjs).
"""

from __future__ import annotations

import argparse
import datetime
import gzip
import json
import re
import sys
from pathlib import Path

from eval import chat_arm, deep_table

QUESTIONS = Path(__file__).parent / "data" / "stored_examples.json"
LEVELS = ("basic", "intermediate", "advanced", "expert")
TOPICS = ("thematic", "airmail", "postal_history", "cancellations", "varieties", "forgeries")
LEAST_SHOWN = 6
MOST_TIMES = 2          # a question that fails may be asked once more

# Of a kept reply, what the page reads of a stored example (frontend/lib/ask.ts): the rest is not written.
EVIDENCE_FIELDS = ("question", "mode", "issues", "passages", "timings")
ISSUE_FIELDS = ("issue_id", "title", "score", "matched_by", "card")
PASSAGE_FIELDS = ("doc_id", "page", "chunk_type", "text", "clipped", "score", "figures")
WRITTEN_FIELDS = ("state", "sentences", "sources", "layout", "counts", "stated_check", "writer", "covers", "web_search",
                  "mode", "deep", "format")
# Of a web page the answer cites: what names it and the words quoted from it. Its text is not written.
WEB_SOURCE_FIELDS = ("id", "kind", "index", "n", "title", "url", "host", "tier", "quotes")
ADDRESS = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
ADDRESS_MARK = "[e-mail]"


def questions() -> list:
    listed = json.loads(QUESTIONS.read_text(encoding="utf-8"))
    for q in listed:
        assert q["level"] in LEVELS and q["lang"] in ("es", "en") and (q["topic"] is None or q["topic"] in TOPICS), q["id"]
    assert len({q["id"] for q in listed}) == len(listed)
    return listed


def passes(reply: dict) -> tuple[bool, dict]:
    """(whether a kept reply may be shown as a stored example, the numbers the rule read)."""
    answer = reply.get("answer") or {}
    counts = answer.get("counts") or {}
    written, removed, shown = counts.get("sentences", 0), counts.get("units_not_stated", 0), len(answer.get("sentences") or [])
    read = {"error": reply.get("error"), "state": answer.get("state"), "units_written": written, "units_shown": shown,
            "removed_by_the_second_check": removed, "stated_check": answer.get("stated_check")}
    ok = (not reply.get("error") and answer.get("state") == "ok" and shown >= LEAST_SHOWN and 3 * removed <= written)
    return ok, read


def kept_replies(folder: Path) -> list:
    path = folder / "replies.jsonl"
    return [json.loads(line) for line in path.open(encoding="utf-8")] if path.exists() else []


def without_addresses(value, counted: list):
    """``value`` with every e-mail address in its text replaced by the mark; each one adds 1 to ``counted``."""
    if isinstance(value, str):
        text, found = ADDRESS.subn(ADDRESS_MARK, value)
        counted.extend([1] * found)
        return text
    if isinstance(value, list):
        return [without_addresses(item, counted) for item in value]
    if isinstance(value, dict):
        return {key: without_addresses(item, counted) for key, item in value.items()}
    return value


def stored(question: dict, reply: dict) -> dict:
    """One example as the page reads it: its question and labels, the evidence and the written answer."""
    evidence = reply["evidence"]
    written = {k: reply["answer"][k] for k in WRITTEN_FIELDS if k in reply["answer"]}
    if "sources" in written:
        written["sources"] = [{k: s[k] for k in WEB_SOURCE_FIELDS if k in s} if s.get("kind") == "web" else s
                              for s in written["sources"]]
    return {
        "id": question["id"], "lang": question["lang"], "level": question["level"], "topic": question["topic"],
        "question": question["question"], "asked": reply["asked"], "rewritten": bool(reply.get("rewritten")),
        "answer": {**{k: evidence[k] for k in EVIDENCE_FIELDS if k in evidence},
                   "issues": [{k: i[k] for k in ISSUE_FIELDS if k in i} for i in evidence.get("issues") or []],
                   "passages": [{k: p[k] for k in PASSAGE_FIELDS if k in p} for p in evidence.get("passages") or []]},
        "written": written,
        "calls": reply.get("calls") or [],
    }


# --------------------------------------------------------------------------- the figures, named afterwards
def _backend():
    """The backend's own modules that name a figure and tidy a stored text, so that this step names what the
    backend would have named: (app.figures, app.passage_text.tidy)."""
    root = str(Path(__file__).resolve().parents[1] / "backend")
    if root not in sys.path:
        sys.path.insert(0, root)
    from app import figures
    from app.passage_text import tidy
    return figures, tidy


def whole_texts(export: Path, wanted: set) -> dict:
    """``{(doc_id, page): [stored text, ...]}`` for the pages asked for, from the literature's export: the
    passages loaded in the cluster only (the manifest says which), since those are the ones a search finds.
    A passage's text is the one the backend's search hands on (ask_service.Literature.search): the passage
    as it was read, ``text_original``, and the stored ``text`` where there is none."""
    loaded = json.loads((export / "manifest.json").read_text(encoding="utf-8"))["loaded_in_the_cluster"]
    found: dict = {}
    with gzip.open(export / "objects.jsonl.gz", "rt", encoding="utf-8") as fh:
        for line in fh:
            o = json.loads(line)
            key = (o.get("doc_id"), o.get("page_number"))
            if key in wanted and loaded in (o.get("_candidates") or ""):
                found.setdefault(key, []).append(o.get("text_original") or o.get("text") or "")
    return found


def stretches(shown: str) -> list:
    """The stretches of a shown excerpt, as the backend joined them (ask_service.cut): "…" on a line of its
    own stands between two, and at an end where text was left out."""
    return [part for part in (piece.strip().strip("…").strip() for piece in (shown or "").split("\n…\n")) if part]


def figures_of(passage: dict, texts: dict) -> tuple[list, str]:
    """(the figures of a shown passage, "found" / "not found" / "different figures").

    The passage's whole stored text is one of its page's whose shown form holds every stretch of the excerpt.
    Several can (a passage stored twice, a short excerpt): they agree when they name the same figures."""
    figures, tidy = _backend()
    parts = stretches(passage.get("text") or "")
    named = []
    for whole in texts.get((passage.get("doc_id"), passage.get("page")), []):
        shown = tidy(whole)
        if parts and all(part in shown for part in parts):
            named.append(figures.of_passage(whole))
    if not named:
        return [], "not found"
    if any(other != named[0] for other in named[1:]):
        return [], "different figures"
    return named[0], "found"


def name_figures(replies: list, export: Path) -> list:
    """Give every shown passage of the kept replies the figures of its whole stored text, in place, and
    return one row of counts per reply. A passage the backend already named figures for keeps them."""
    figures, _ = _backend()
    if not figures.on():
        sys.exit("--passages names figures as the backend does: set FIGURES_BASE, and FIGURES_REMOVED, as the service has them")
    shown = [(reply, passage) for reply in replies for passage in reply["evidence"].get("passages") or []]
    texts = whole_texts(export, {(p.get("doc_id"), p.get("page")) for _, p in shown})
    rows = {reply["id"]: {"id": reply["id"], "passages": 0, "with_figures": 0, "figures": 0, "named_by_the_backend": 0,
                          "not_found": [], "different_figures": []} for reply in replies}
    for reply, passage in shown:
        row = rows[reply["id"]]
        row["passages"] += 1
        if passage.get("figures"):
            row["named_by_the_backend"] += 1
            continue
        named, how = figures_of(passage, texts)
        if how != "found":
            row["not_found" if how == "not found" else "different_figures"].append([passage.get("doc_id"), passage.get("page")])
        elif named:
            passage["figures"] = named
            row["with_figures"] += 1
            row["figures"] += len(named)
    return list(rows.values())


def ask(folder: Path, ids: list) -> int:
    folder.mkdir(parents=True, exist_ok=True)
    kept = kept_replies(folder)
    times = {q["id"]: sum(r["id"] == q["id"] for r in kept) for q in questions()}
    failed = 0
    with (folder / "replies.jsonl").open("a", encoding="utf-8") as out:
        for q in questions():
            if (ids and q["id"] not in ids) or (not ids and times[q["id"]]):
                continue
            if times[q["id"]] >= MOST_TIMES:
                print(json.dumps({"id": q["id"], "not_asked": f"already asked {times[q['id']]} times"}))
                continue
            reply = chat_arm.chat(q["question"], attempts=1, mode="deep")
            row = {"id": q["id"], "part": "examples", "lang": q["lang"], "asked": datetime.date.today().isoformat(), **reply}
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
            out.flush()
            failed += not told(row, times[q["id"]] + 1)
    return failed


def told(row: dict, time: int) -> bool:
    """Print one kept reply's numbers (no text of it) and whether it passes."""
    ok, read = passes(row)
    try:
        numbers = deep_table.question_numbers(row) if "error" not in row else {}
    except KeyError as unknown:         # a writer whose price this checkout does not hold: the numbers without a cost
        numbers = {"no_price_for": str(unknown)}
    print(json.dumps({"id": row["id"], "time": time, "passes": ok, **read, "numbers": numbers}, ensure_ascii=False))
    return ok


def read(folder: Path) -> int:
    """Every kept reply again, numbers only: no call is made."""
    times: dict = {}
    failed = 0
    for row in kept_replies(folder):
        times[row["id"]] = times.get(row["id"], 0) + 1
        failed += not told(row, times[row["id"]])
    return failed


def make(folder: Path, ids: list, out: Path, export: Path | None = None) -> None:
    last = {}
    for reply in kept_replies(folder):
        last[reply["id"]] = reply
    by_id = {q["id"]: q for q in questions()}
    for qid in ids:
        if qid not in by_id or qid not in last:
            sys.exit(f"{qid}: not a question of the list, or never asked")
        ok, read = passes(last[qid])
        if not ok:
            sys.exit(f"{qid}: its last kept reply does not pass ({json.dumps(read)})")
    if export:
        for row in name_figures([last[qid] for qid in ids], export):
            print(json.dumps(row, ensure_ascii=False))
    examples = [stored(by_id[qid], last[qid]) for qid in ids]
    replaced: list = []
    examples = without_addresses(examples, replaced)
    pages = sum(s.get("kind") == "web" for e in examples for s in e["written"].get("sources") or [])
    out.write_text(json.dumps({"version": 2, "generated": max(e["asked"] for e in examples), "examples": examples},
                              ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"stored answers: {len(examples)} written to {out.name}, {out.stat().st_size} bytes; "
          f"web pages cited, written without their text: {pages}; e-mail addresses replaced: {len(replaced)}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("verb", choices=("ask", "read", "make"))
    ap.add_argument("--kept", required=True, help="the private folder of the kept replies, outside the repository")
    ap.add_argument("--ids", default="")
    ap.add_argument("--out")
    ap.add_argument("--passages", help="make: the folder of the literature's export, to name the figures of the shown passages")
    args = ap.parse_args()
    ids = [i for i in args.ids.split(",") if i]
    if args.verb in ("ask", "read"):
        failed = ask(Path(args.kept), ids) if args.verb == "ask" else read(Path(args.kept))
        print(f"answers that do not pass: {failed}")
    else:
        if not ids or not args.out:
            sys.exit("make needs --ids and --out")
        make(Path(args.kept), ids, Path(args.out), Path(args.passages) if args.passages else None)


if __name__ == "__main__":
    main()
