"""The numbers of a run of deep questions (eval/chat_arm.py run --mode deep), and the rule it is held to.

    python -m eval.deep_table --label <run> --lacking <id,id,..> [--grades <dir>/grades.json] [--asked <dir>/asked.json]
        [--judge <name>] [--publish]

It reads local-data/eval/chat/<label>/answers.jsonl and prints counts: no answer, no passage, no page, no query
and no facet's name. `--lacking` names the questions of the run that the corpus does not hold.

**The rule**, fixed before the run it was written for (2026-12-05); all four must hold:

    a. shown sentences the judge marks as supported ("yes"): at least 88 in 100
    b. shown sentences that cite a web page, marked as supported: at least 85 in 100
    c. of the questions the corpus lacks: at least two with a written answer that cites a web page
    d. late, cut or not finished in the deep timeout: at most one question

What counts for d: a question whose stream gave no answer line (it ended, it gave an error line, or the request
failed), or whose answer's state is a call's failure (a timeout, a reply cut at its room, the route's "failed").
An answer the writer or a check decided (ok, not_covered, out_of_scope, uncited, unstated, empty, no_evidence)
finished in time and does not count for d; its state is reported.

Without a rule: words, sections and tables of the shown answers; facets; searches, pages opened and credits;
the units each check removed; the seconds to the first progress line, to the evidence and to the answer (the
answer's text comes in one piece, so its first text is its end); the cost of a question (the model calls at
their price, and the search service's credits at its pay-as-you-go price).

`--publish` writes eval/outcomes/deep_<label>.json: ids, states, counts, marks and seconds.
"""

from __future__ import annotations

import argparse
import json
import statistics
from pathlib import Path

from eval import chat_arm

SUPPORTED_AT_LEAST = 0.88
WEB_SUPPORTED_AT_LEAST = 0.85
LACKING_WITH_A_WEB_CITE_AT_LEAST = 2
NOT_FINISHED_AT_MOST = 1
# The states of an answer that the writer or a check decided: it finished, whatever it says.
DECIDED = ("ok", "not_covered", "out_of_scope", "uncited", "unstated", "empty", "no_evidence")
# The search service's pay-as-you-go price of a credit, USD (its page on credits, read 2026-12-05). A plan's
# credits cost less.
USD_PER_CREDIT = 0.008


def finished(row: dict) -> bool:
    """Did the question get an answer the writer or a check decided, inside the deep timeout? (The rule's d.)"""
    return "error" not in row and (row.get("answer") or {}).get("state") in DECIDED


def step_seconds(row: dict) -> dict:
    """Seconds from the request to the first "start" of each step the route named (its progress lines)."""
    out: dict = {}
    for step in row.get("steps") or []:
        if step.get("state") == "start" and step.get("step") not in out:
            out[step["step"]] = step.get("seconds")
    return out


def question_numbers(row: dict, grade: dict | None = None, asked: str | None = None) -> dict:
    """One question of the run, as counts: no text."""
    answer = row.get("answer") or {}
    out = {"id": row["id"], "part": row["part"], "lang": row["lang"],
           "state": answer.get("state") or f"error: {row.get('error')}", "finished": finished(row),
           "seconds": {"first_progress": row.get("progress_seconds"), "evidence": row.get("first_seconds"),
                       "answer": row.get("seconds"), "steps": step_seconds(row)},
           "heartbeats": row.get("heartbeats", 0)}
    if "error" in row:
        return out
    counts = answer.get("counts") or {}
    note = answer.get("deep") or {}
    web = answer.get("web_search") or {}
    calls = row.get("calls") or []
    credits = web.get("credits", 0) + web.get("extract_credits", 0)
    shown = answer.get("sentences") or []
    cites_web = chat_arm.web_sentences(answer) if answer.get("state") == "ok" else []
    out.update({
        "writer": (answer.get("writer") or {}).get("model") or chat_arm.ANSWER_MODEL,
        "plan": note.get("plan"), "facets": len(note.get("facets") or []), "rounds": note.get("rounds"),
        "corpus_searches": note.get("corpus_searches"), "web_searches": web.get("searches", 0),
        "pages": {"returned": web.get("returned", 0), "opened": note.get("opened", 0), "to_writer": web.get("read", 0)},
        "credits": {"search": web.get("credits", 0), "extract": web.get("extract_credits", 0)},
        "no_web_why": web.get("why"),
        "graded": note.get("graded"), "grader": note.get("grader"), "kept": note.get("kept"), "to_writer": note.get("to_writer"),
        "calls": [{"purpose": c["purpose"], "state": c["state"], "seconds": c["seconds"], "input_tokens": c["input_tokens"],
                   "output_tokens": c["output_tokens"], **({"model": c["model"]} if c.get("model") else {})} for c in calls],
        "usd": {"model_calls": round(chat_arm.cost(calls), 5), "credits": round(credits * USD_PER_CREDIT, 5),
                "total": round(chat_arm.cost(calls) + credits * USD_PER_CREDIT, 5)},
    })
    if answer.get("state") == "ok":
        removed_second = counts.get("units_not_stated", 0)
        out.update({"words": counts.get("words"), "form": chat_arm.form_of(answer), "covers": answer.get("covers"),
                    # the first check: the quotes and its guards (another language, a repeat); as chat_arm.web_counts
                    "units": {"written": counts.get("sentences", 0), "shown": len(shown),
                              "removed_by_the_first_check": max(0, counts.get("sentences", 0) - removed_second - len(shown)),
                              "removed_by_the_second_check": removed_second,
                              "without_a_citation_that_holds": counts.get("sentences_without_citation", 0),
                              "in_another_language": counts.get("units_in_another_language", 0),
                              "repeated": counts.get("units_repeated", 0)},
                    "sources_cited": len(answer.get("sources") or []),
                    "web_pages_cited": sum(s.get("kind") == "web" for s in answer.get("sources") or []),
                    "sentences_citing_a_web_page": len(cites_web)})
        if grade:
            given = {s["n"]: s["supported"] for s in grade["sentences"]}
            marks = [given[n] for n in range(1, len(shown) + 1) if n in given]
            web_marks = [given[i + 1] for i in cites_web if i + 1 in given]
            out["judged"] = {"sentences": len(marks), **{m: marks.count(m) for m in ("yes", "partly", "no")},
                             "web": {"sentences": len(web_marks), **{m: web_marks.count(m) for m in ("yes", "partly", "no")}},
                             "correct": grade.get("correct"), **({"asked": asked} if asked else {})}
    return out


def rule_of(questions: list, lacking: set) -> dict:
    """The four lines of the rule over these questions' numbers, each with its counts and whether it holds.
    A line that has nothing to count (no judged sentence) does not hold: it was not shown to."""
    judged = [q["judged"] for q in questions if q.get("judged")]
    sentences, yes = sum(j["sentences"] for j in judged), sum(j["yes"] for j in judged)
    web, web_yes = sum(j["web"]["sentences"] for j in judged), sum(j["web"]["yes"] for j in judged)
    cited = [q["id"] for q in questions if q["id"] in lacking and q["state"] == "ok" and q.get("sentences_citing_a_web_page")]
    late = [q["id"] for q in questions if not q["finished"]]
    return {
        "a": {"supported": yes, "of": sentences, "holds": bool(sentences) and yes / sentences >= SUPPORTED_AT_LEAST},
        "b": {"supported": web_yes, "of": web, "holds": bool(web) and web_yes / web >= WEB_SUPPORTED_AT_LEAST},
        "c": {"with_a_web_cite": len(cited), "of": len(lacking), "holds": len(cited) >= LACKING_WITH_A_WEB_CITE_AT_LEAST},
        "d": {"not_finished": len(late), "of": len(questions), "holds": len(late) <= NOT_FINISHED_AT_MOST},
    }


def _spread(values: list) -> str:
    values = [v for v in values if isinstance(v, (int, float))]
    if not values:
        return "none"
    return f"median {statistics.median(values):g}, from {min(values):g} to {max(values):g} (n={len(values)})"


def table(args) -> None:
    rows = chat_arm._load(args.label)
    grades = {g["id"]: g for g in json.loads(Path(args.grades).read_text(encoding="utf-8"))["answers"]} if args.grades else {}
    asked = {g["id"]: g["asked"] for g in json.loads(Path(args.asked).read_text(encoding="utf-8"))["answers"]} if args.asked else {}
    lacking = set(args.lacking.split(",")) if args.lacking else set()
    unknown = lacking - {r["id"] for r in rows}
    if unknown:
        raise SystemExit(f"not in the run: {sorted(unknown)}")
    questions = [question_numbers(r, grades.get(r["id"]), asked.get(r["id"])) for r in rows]
    rule = rule_of(questions, lacking)

    print(f"{len(questions)} deep questions; states: " + ", ".join(f"{q['id']}={q['state']}" for q in questions))
    print("\nThe rule" + ("" if grades else " (a and b need the judge's grades)"))
    a, b, c, d = rule["a"], rule["b"], rule["c"], rule["d"]
    share = lambda n, of: f"{n} of {of}" + (f" ({100 * n / of:.1f} in 100)" if of else "")      # noqa: E731
    print(f"  a. shown sentences marked as supported, at least 88 in 100: {share(a['supported'], a['of'])}: {'holds' if a['holds'] else 'DOES NOT HOLD'}")
    print(f"  b. shown sentences that cite a web page, marked as supported, at least 85 in 100: {share(b['supported'], b['of'])}: {'holds' if b['holds'] else 'DOES NOT HOLD'}")
    print(f"  c. of the {c['of']} the corpus lacks, with a written answer that cites a web page, at least 2: {c['with_a_web_cite']}: {'holds' if c['holds'] else 'DOES NOT HOLD'}")
    print(f"  d. late, cut or not finished, at most 1: {d['not_finished']} of {d['of']}: {'holds' if d['holds'] else 'DOES NOT HOLD'}")
    print("  ALL FOUR HOLD" if all(line["holds"] for line in rule.values()) else "  THE RULE DOES NOT HOLD")

    ok = [q for q in questions if q["state"] == "ok"]
    done = [q for q in questions if "usd" in q]
    print("\nWithout a rule")
    print(f"  shown answers: {len(ok)}; words: {_spread([q['words'] for q in ok])}")
    print(f"  sections: {_spread([q['form']['sections'] for q in ok])}; answers with a table: {sum(q['form']['tables'] > 0 for q in ok)}; "
          f"with a list: {sum(q['form']['lists'] > 0 for q in ok)}; tables in all: {sum(q['form']['tables'] for q in ok)}")
    print(f"  facets: {_spread([q['facets'] for q in done])}; plans: " + ", ".join(sorted({str(q['plan']) for q in done})))
    print(f"  rounds: {_spread([q['rounds'] for q in done])}; corpus searches: {_spread([q['corpus_searches'] for q in done])}")
    print(f"  web searches: {_spread([q['web_searches'] for q in done])}; pages opened: {_spread([q['pages']['opened'] for q in done])}; "
          f"pages to the writer: {_spread([q['pages']['to_writer'] for q in done])}")
    print(f"  credits a question, search: {_spread([q['credits']['search'] for q in done])}; extract: {_spread([q['credits']['extract'] for q in done])}; "
          f"in all {sum(q['credits']['search'] + q['credits']['extract'] for q in done)}")
    print(f"  sources graded: {_spread([q['graded'] for q in done])}; kept: {_spread([q['kept'] for q in done])}; to the writer: {_spread([q['to_writer'] for q in done])}")
    units = {k: sum(q["units"][k] or 0 for q in ok) for k in ("written", "shown", "removed_by_the_first_check", "removed_by_the_second_check")}
    print(f"  units written {units['written']}: removed by the check of the quotes and its guards {units['removed_by_the_first_check']}, "
          f"by the second check {units['removed_by_the_second_check']}, shown {units['shown']}")
    print(f"  sentences that cite a web page, shown: {sum(q['sentences_citing_a_web_page'] for q in ok)}, in {sum(q['sentences_citing_a_web_page'] > 0 for q in ok)} answers")
    print(f"  seconds to the first progress line: {_spread([q['seconds']['first_progress'] for q in questions])}")
    print(f"  seconds to the evidence: {_spread([q['seconds']['evidence'] for q in questions])}")
    print(f"  seconds to the answer (its first text and its end): {_spread([q['seconds']['answer'] for q in questions])}")
    print(f"  cost of a question, USD: {_spread([q['usd']['total'] for q in done])}; model calls {_spread([q['usd']['model_calls'] for q in done])}; "
          f"credits {_spread([q['usd']['credits'] for q in done])}")
    if grades:
        print("  correct (questions with a reference): " + ", ".join(f"{q['id']}={q['judged']['correct']}" for q in ok
                                                                       if q.get("judged") and q["judged"]["correct"] != "no reference"))
    if args.publish:
        chat_arm.OUTCOMES.mkdir(parents=True, exist_ok=True)
        path = chat_arm.OUTCOMES / f"deep_{args.label}.json"
        path.write_text(json.dumps({
            "label": args.label, "mode": "deep", "judge": args.judge or None, "questions_the_corpus_lacks": sorted(lacking),
            "rule": {"at_least_supported": SUPPORTED_AT_LEAST, "at_least_web_supported": WEB_SUPPORTED_AT_LEAST,
                     "at_least_lacking_with_a_web_cite": LACKING_WITH_A_WEB_CITE_AT_LEAST, "at_most_not_finished": NOT_FINISHED_AT_MOST,
                     **rule, "holds": all(line["holds"] for line in rule.values())},
            "usd_per_credit": USD_PER_CREDIT, "questions": questions}, indent=1) + "\n", encoding="utf-8")
        print(f"-> {path}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--label", required=True)
    parser.add_argument("--lacking", default="", help="the ids of the questions the corpus does not hold, with commas")
    parser.add_argument("--grades", help="grades.json of the judge's first pass (eval.answer_judge collect)")
    parser.add_argument("--asked", help="asked.json of the judge's second pass (eval.answer_judge collect-asked)")
    parser.add_argument("--judge", default="", help="the judge's name, for the published file")
    parser.add_argument("--publish", action="store_true")
    table(parser.parse_args())


if __name__ == "__main__":
    main()
