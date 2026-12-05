"""The written answers' eval tools. Every text is made up."""

import json

import pytest

from eval import answer_judge, chat_arm, deep_table


def test_cost_adds_every_call_at_the_listed_prices():
    calls = [{"input_tokens": 1_000_000, "output_tokens": 0}, {"input_tokens": 0, "output_tokens": 1_000_000}]
    assert chat_arm.cost(calls) == pytest.approx(chat_arm.USD_PER_MTOK_IN + chat_arm.USD_PER_MTOK_OUT)
    assert chat_arm.cost([]) == 0


def test_the_text_of_an_answer_is_its_sentences():
    assert chat_arm.text_of({"sentences": [{"text": "One."}, {"text": "Two."}]}) == "One. Two."
    assert chat_arm.text_of({"state": "not_covered"}) == ""


def test_judge_inputs_are_written_under_local_data_only(tmp_path):
    args = type("Args", (), {"dir": str(tmp_path / "judge"), "label": "x", "references": None})()
    with pytest.raises(SystemExit):
        answer_judge.prepare(args)


def test_collect_keeps_marks_only_and_refuses_a_grade_that_does_not_match_its_input(tmp_path, capsys):
    (tmp_path / "inputs").mkdir()
    (tmp_path / "outputs").mkdir()
    for name, reference in (("cat-1", {"kind": "printer", "gold_value": ["A printer"]}), ("lit-1", None), ("lit-2", None), ("lit-3", None)):
        (tmp_path / "inputs" / f"{name}.json").write_text(json.dumps(
            {"id": name, "part": name[:3], "lang": "en", "question": "A question?", "reference": reference,
             "sentences": [{"n": 1, "text": "One.", "cites": [1]}, {"n": 2, "text": "Two.", "cites": [1]}], "sources": []}))
    grade = {"sentences": [{"n": 1, "supported": "yes", "reason": "a made-up reason"}, {"n": 2, "supported": "partly", "reason": "r"}],
             "correct": "yes", "correct_reason": "another made-up reason", "language": "same"}
    (tmp_path / "outputs" / "cat-1.json").write_text(json.dumps({"id": "cat-1", **grade}))
    (tmp_path / "outputs" / "lit-1.json").write_text(json.dumps({"id": "lit-1", **grade}))
    (tmp_path / "outputs" / "lit-2.json").write_text(json.dumps({"id": "lit-2", **grade, "sentences": grade["sentences"][:1]}))
    answer_judge.collect(type("Args", (), {"dir": str(tmp_path)})())
    graded = json.loads((tmp_path / "grades.json").read_text())["answers"]
    assert [g["id"] for g in graded] == ["cat-1", "lit-1"]
    assert graded[0] == {"id": "cat-1", "part": "cat", "lang": "en", "correct": "yes", "language": "same",
                         "sentences": [{"n": 1, "supported": "yes"}, {"n": 2, "supported": "partly"}]}
    assert graded[1]["correct"] == "no reference"            # no reference to compare with: not counted as correct
    assert "made-up reason" not in (tmp_path / "grades.json").read_text()
    out = capsys.readouterr().out
    assert "lit-2: the grade does not match its input" in out and "lit-3: no grade" in out


def test_the_first_pass_is_told_what_it_was_told_before_the_second_measure_existed():
    # Runs graded before and after must stay comparable: the first pass's instructions are fixed.
    import hashlib
    assert hashlib.sha256(answer_judge.PROMPT.encode()).hexdigest() == "825affb99423b87fb797fa8b8fffd14b0a856ad9babee529fd817c27fdf74e4f"
    assert set(answer_judge.SCHEMA["required"]) == {"id", "sentences", "correct", "correct_reason", "language"}


def test_the_second_pass_keeps_its_mark_only_and_refuses_a_grade_that_does_not_match(tmp_path, capsys):
    (tmp_path / "inputs").mkdir()
    (tmp_path / "outputs").mkdir()
    for name, reference in (("cat-1", {"kind": "printer", "gold_value": ["A printer"]}), ("lit-1", {"reference_answer": "A made-up reference."}),
                            ("lit-2", None), ("lit-3", {"reference_answer": "r"}), ("lit-4", {"reference_answer": "r"})):
        (tmp_path / "inputs" / f"{name}.json").write_text(json.dumps(
            {"id": name, "part": "catalogue" if name.startswith("cat") else "literature", "lang": "en",
             "question": "A question?", "answer": "A made-up answer.", "reference": reference}))
    (tmp_path / "outputs" / "cat-1.json").write_text(json.dumps({"id": "cat-1", "asked": "yes", "reason": "a made-up reason"}))
    (tmp_path / "outputs" / "lit-1.json").write_text(json.dumps({"id": "lit-1", "asked": "partly", "reason": "r"}))
    (tmp_path / "outputs" / "lit-2.json").write_text(json.dumps({"id": "lit-2", "asked": "yes", "reason": "r"}))
    (tmp_path / "outputs" / "lit-3.json").write_text(json.dumps({"id": "lit-9", "asked": "yes", "reason": "r"}))
    answer_judge.collect_asked(type("Args", (), {"dir": str(tmp_path)})())
    text = (tmp_path / "asked.json").read_text()
    graded = {a["id"]: a["asked"] for a in json.loads(text)["answers"]}
    assert graded == {"cat-1": "yes", "lit-1": "partly", "lit-2": "no reference"}
    assert "made-up" not in text
    out = capsys.readouterr().out
    assert "PROBLEM lit-3" in out and "PROBLEM lit-4" in out


def test_the_second_pass_writes_under_local_data_only(tmp_path):
    args = type("Args", (), {"dir": str(tmp_path / "judge"), "label": "x", "references": None})()
    with pytest.raises(SystemExit):
        answer_judge.prepare_asked(args)


def test_a_row_is_one_line_even_when_its_text_holds_other_line_characters(tmp_path):
    path = tmp_path / "answers.jsonl"
    rows = [{"id": "a", "text": "a form feed \x0c and a line separator \u2028 inside a made-up passage"}, {"id": "b", "text": "plain"}]
    path.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf-8")
    assert chat_arm._rows(path) == rows


def test_ranking_cases_are_well_formed_and_their_place_is_read_from_the_issues():
    from eval import ask_arm, ranking_cases
    cases = ask_arm.load("ranking_cases.jsonl")
    assert cases and len({c["id"] for c in cases}) == len(cases)
    assert all(c["type"] == "ranking" and c["question"].strip() and all(i.startswith("CR-") for i in c["issue_ids"]) for c in cases)
    case = {"issue_ids": ["CR-9999-MADE-UP"]}
    assert ranking_cases.place(case, [{"issue_id": "CR-1"}, {"issue_id": "CR-9999-MADE-UP"}]) == 2
    assert ranking_cases.place(case, [{"issue_id": "CR-1"}]) is None
    several = {"issue_ids": ["CR-A", "CR-B"]}
    assert ranking_cases.place(several, [{"issue_id": "CR-1"}, {"issue_id": "CR-B"}, {"issue_id": "CR-A"}]) == 2
    assert ranking_cases.place({"issue_ids": []}, [{"issue_id": "CR-1"}]) is None


# --------------------------------------------------------------------------- the published summary
LIT_Q = [{"id": "lit-1", "gold": {"sources": [{"doc_id": "DOC A", "pages": [3], "grade": 2}]}},
         {"id": "lit-2", "gold": {"sources": [{"doc_id": "DOC B", "pages": [9], "grade": 2}]}},
         {"id": "lit-3", "gold": {"sources": [{"doc_id": "DOC C", "pages": [1], "grade": 1}]}}]
CAT_Q = [{"id": "cat-1", "issue_ids": ["I-1"], "fact": "printer", "gold": {"value": ["A printer"], "params": {}}},
         {"id": "cat-2", "issue_ids": ["I-2"], "fact": "printer", "gold": {"value": ["A printer"], "params": {}}},
         {"id": "cat-3", "issue_ids": ["I-3"], "fact": "printer", "gold": {"value": ["A printer"], "params": {}}}]
CARD = {"printers": ["A printer"], "stamps": [], "dates": {}, "acts": []}


def _row(qid, part, passages=(), issues=(), first=1.0, seconds=3.0):
    return {"id": qid, "part": part, "lang": "en", "first_seconds": first, "seconds": seconds,
            "evidence": {"passages": [{"doc_id": d, "page": p, "text": "A made-up passage."} for d, p in passages],
                         "issues": [{"issue_id": i, "card": CARD} for i in issues]},
            "answer": {"state": "ok", "sentences": [{"text": "A made-up sentence.", "cites": [1]}],
                       "counts": {"sentences": 1, "sentences_without_citation": 0, "citations": 1, "citations_that_do_not_hold": 0}},
            "calls": [{"purpose": "write", "state": "ok", "input_tokens": 10, "output_tokens": 2, "seconds": 1.0}]}


RUN = [_row("lit-1", "literature", [("DOC X", 1), ("DOC A", 3)], first=1.0, seconds=2.0),
       _row("lit-2", "literature", [("DOC B", 8)], first=2.0, seconds=4.0),
       _row("lit-3", "literature", [("DOC C", 1)], first=3.0, seconds=6.0),
       _row("cat-1", "catalogue", issues=["I-1", "I-9"], first=4.0, seconds=8.0),
       _row("cat-2", "catalogue", issues=["I-9", "I-2"], first=5.0, seconds=10.0),
       # cat-3 got no reply: it is not counted as asked
       {"id": "cat-3", "part": "catalogue", "lang": "en", "error": "HTTP 500"},
       {"id": "thr-1", "part": "threads", "lang": "en", "first_seconds": 99.0, "seconds": 99.0, "gold_issue": "I-1",
        "alone_issues": [], "evidence": {"issues": [], "passages": []}, "answer": {"state": "ok"}, "calls": []}]


def test_retrieval_counts_a_page_graded_2_in_the_first_five_and_the_issue_with_its_fact():
    counts = chat_arm.retrieval_counts([r for r in RUN if r["part"] != "threads"], LIT_Q, CAT_Q, drafts_left_out=2)
    # lit-1: a page graded 2 at rank 2; lit-2: another page of the gold document; lit-3: graded 1 only
    assert counts["literature"] == {"k": 5, "answered_in_first_k": 1, "questions": 3, "asked": 3, "drafts": 5}
    # cat-1 first, cat-2 second, cat-3 not asked
    assert counts["catalogue"] == {"issue_first_with_fact": 1, "issue_in_first_three_with_fact": 2, "asked": 2}


def test_a_page_counts_among_all_the_passages_shown_five_or_seven():
    seven = [("DOC X", n) for n in range(1, 7)] + [("DOC A", 3)]            # the page graded 2 is the seventh shown
    rows = [_row("lit-1", "literature", seven), _row("lit-2", "literature", [("DOC B", 8)])]
    counts = chat_arm.retrieval_counts(rows, LIT_Q[:2], [], drafts_left_out=0)
    assert counts["literature"]["k"] == 7 and counts["literature"]["answered_in_first_k"] == 1
    assert chat_arm.retrieval_counts([_row("lit-1", "literature", seven[:5])], LIT_Q[:1], [])["literature"] == {
        "k": 5, "answered_in_first_k": 0, "questions": 1, "asked": 1, "drafts": 1}


def test_the_waits_are_of_the_questions_asked_once_and_leave_out_the_threads():
    waits = chat_arm.wait_summary(RUN)
    assert waits["evidence"] == {"n": 5, "median": 3.0, "p95": 4.8}
    assert waits["answer"] == {"n": 5, "median": 6.0, "p95": 9.6}
    assert chat_arm.wait_summary([]) == {}


def test_the_published_file_has_the_summary_and_no_text(tmp_path, monkeypatch):
    label = "made-up"
    (tmp_path / "chat" / label).mkdir(parents=True)
    (tmp_path / "chat" / label / "answers.jsonl").write_text("\n".join(json.dumps(r) for r in RUN) + "\n", encoding="utf-8")
    monkeypatch.setattr(chat_arm, "OUT", tmp_path / "chat")
    monkeypatch.setattr(chat_arm, "OUTCOMES", tmp_path / "outcomes")
    monkeypatch.setattr(chat_arm, "DRAFTS_LEFT_OUT", 2)
    monkeypatch.setattr(chat_arm.ask_arm, "load", lambda name: {"questions_literature.jsonl": LIT_Q,
                                                                 "questions_catalogue.jsonl": CAT_Q}.get(name, []))
    monkeypatch.setattr(chat_arm.stores, "REPO", tmp_path)
    args = type("Args", (), {"label": label, "grades": None, "asked": None, "judge": "a judge", "publish": True})()
    chat_arm.table(args)
    text = (tmp_path / "outcomes" / f"answers_{label}.json").read_text(encoding="utf-8")
    published = json.loads(text)
    assert published["summary"]["retrieval"]["literature"]["answered_in_first_k"] == 1
    assert published["summary"]["retrieval"]["catalogue"]["issue_first_with_fact"] == 1
    assert published["summary"]["waits"]["answer"]["median"] == 6.0
    assert len(published["rows"]) == len(RUN)
    for made_up in ("A made-up passage.", "A made-up sentence.", "DOC A", "first_seconds"):
        assert made_up not in text


def test_the_citations_that_did_not_hold_are_counted_and_each_one_is_listed_without_its_text(tmp_path, monkeypatch, capsys):
    structured = dict(RUN[0], answer={
        "state": "ok", "format": "structured", "sentences": [{"text": "A made-up sentence.", "cites": [1]}],
        "draft": {"summary": [{"text": "A made-up draft sentence.", "cites": [{"src": "L2", "quote": "a made-up quote"}]}]},
        "counts": {"sentences": 4, "sentences_without_citation": 2, "citations": 5, "citations_that_do_not_hold": 2,
                   "units_in_another_language": 1, "units_repeated": 0,
                   "failed": [{"at": "summary.1", "src": "L2", "why": "not_found"},
                              {"at": "sections.0.blocks.1.0", "src": "C9", "why": "no_source"}]}})
    rows = [structured] + RUN[1:]
    counts = chat_arm.citation_counts(rows)
    assert (counts["format"], counts["given"], counts["not_holding"]) == ("structured", 9, 2)      # a row with no counts adds none
    assert counts["failed"] == [{"id": "lit-1", "at": "summary.1", "src": "L2", "why": "not_found"},
                                {"id": "lit-1", "at": "sections.0.blocks.1.0", "src": "C9", "why": "no_source"}]
    assert counts["units"] == {"written": 8, "without_a_citation_that_holds": 2, "in_another_language": 1, "repeated": 0}
    assert chat_arm.citation_counts(RUN)["format"] == "flat" and chat_arm.citation_counts(RUN)["failed"] == []
    assert chat_arm.call_summary(rows, "write")["usd_median"] == pytest.approx(chat_arm.cost(RUN[0]["calls"]))
    # the table says them, and the published file holds them and no text: not the draft either
    label = "made-up-structured"
    (tmp_path / "chat" / label).mkdir(parents=True)
    (tmp_path / "chat" / label / "answers.jsonl").write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    monkeypatch.setattr(chat_arm, "OUT", tmp_path / "chat")
    monkeypatch.setattr(chat_arm, "OUTCOMES", tmp_path / "outcomes")
    monkeypatch.setattr(chat_arm.ask_arm, "load", lambda name: {"questions_literature.jsonl": LIT_Q,
                                                                 "questions_catalogue.jsonl": CAT_Q}.get(name, []))
    monkeypatch.setattr(chat_arm.stores, "REPO", tmp_path)
    chat_arm.table(type("Args", (), {"label": label, "grades": None, "asked": None, "judge": "", "publish": True})())
    said = capsys.readouterr().out
    assert "2 of 9 citations did not hold (22.22 in 100)" in said and "sections.0.blocks.1.0" in said
    text = (tmp_path / "outcomes" / f"answers_{label}.json").read_text(encoding="utf-8")
    assert json.loads(text)["summary"]["citations"]["failed"] == counts["failed"]
    for made_up in ("A made-up draft sentence.", "a made-up quote", "A made-up sentence."):
        assert made_up not in text


def test_the_second_check_is_counted_what_it_read_what_it_removed_and_when_it_did_not_run(tmp_path, monkeypatch, capsys):
    def answer(state="ok", check="ok", shown=2, removed=0, part=0, other=0, **more):
        counts = {"sentences": shown + removed, "sentences_without_citation": 0, "citations": shown + removed,
                  "citations_that_do_not_hold": 0, "words": 9 * shown,
                  **({"units_not_stated": removed, "units_stated_in_part": part, "units_of_another_subject": other} if check == "ok" else {})}
        return {"state": state, "format": "structured", "counts": counts, "stated_check": check,
                **({"sentences": [{"text": "A made-up sentence.", "cites": [1]}] * shown} if state == "ok" else {}), **more}
    verify = {"purpose": "verify", "state": "ok", "input_tokens": 3000, "output_tokens": 600, "seconds": 3.5}
    rows = [dict(RUN[0], answer=answer(removed=2, part=1, other=1, removed_text=[{"text": "A made-up removed sentence."}]),
                 calls=RUN[0]["calls"] + [verify]),
            dict(RUN[1], answer=answer(state="unstated", shown=0, removed=3, part=3)),
            dict(RUN[2], answer=answer(check="timeout")), *RUN[3:]]
    stated = chat_arm.stated_counts(rows)
    assert stated == {"answers_read": 2, "answers_not_read": {"timeout": 1}, "units_read": 7, "units_removed": 5, "stated_in_part": 4,
                      "not_stated": 1, "of_another_subject": 1, "answers_that_lost_a_unit": 2, "answers_left_with_no_sentence": 1}
    assert chat_arm.stated_counts(RUN)["answers_read"] == 0 and chat_arm.stated_counts(RUN)["answers_not_read"] == {}
    summary = chat_arm.call_summary(rows, "verify")
    assert (summary["n"], summary["median_seconds"]) == (1, 3.5) and summary["usd_mean"] == pytest.approx(3000 * 0.1e-6 + 600 * 0.5e-6)
    label = "made-up-stated"
    (tmp_path / "chat" / label).mkdir(parents=True)
    (tmp_path / "chat" / label / "answers.jsonl").write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    monkeypatch.setattr(chat_arm, "OUT", tmp_path / "chat")
    monkeypatch.setattr(chat_arm, "OUTCOMES", tmp_path / "outcomes")
    monkeypatch.setattr(chat_arm.ask_arm, "load", lambda name: {"questions_literature.jsonl": LIT_Q,
                                                                 "questions_catalogue.jsonl": CAT_Q}.get(name, []))
    monkeypatch.setattr(chat_arm.stores, "REPO", tmp_path)
    chat_arm.table(type("Args", (), {"label": label, "grades": None, "asked": None, "judge": "", "publish": True})())
    said = capsys.readouterr().out
    assert "answers read 2; shown with the check of the quotes alone: timeout 1" in said
    assert "units read 7; removed 5 (71.4 in 100): stated in part 4, not stated 1; of them about another thing 1" in said
    assert "left with no sentence 1" in said and "the verify call of a first question: n=1" in said
    text = (tmp_path / "outcomes" / f"answers_{label}.json").read_text(encoding="utf-8")
    published = json.loads(text)
    assert published["summary"]["stated"] == stated and published["summary"]["calls"]["verify"]["n"] == 1
    assert [r.get("stated_check") for r in published["rows"][:3]] == ["ok", "ok", "timeout"] and published["rows"][1]["state"] == "unstated"
    assert "A made-up removed sentence." not in text and "A made-up sentence." not in text


def test_each_published_row_says_whether_its_answer_carried_a_web_ticket_and_never_the_ticket(tmp_path, monkeypatch):
    label = "made-up-tickets"
    rows = [dict(RUN[0], answer=dict(RUN[0]["answer"], web={"ticket": "a-made-up-ticket-value", "expires_in": 120})),
            dict(RUN[1]),
            {"id": "cat-3", "part": "catalogue", "lang": "en", "error": "HTTP 500"}]
    (tmp_path / "chat" / label).mkdir(parents=True)
    (tmp_path / "chat" / label / "answers.jsonl").write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    monkeypatch.setattr(chat_arm, "OUT", tmp_path / "chat")
    monkeypatch.setattr(chat_arm, "OUTCOMES", tmp_path / "outcomes")
    monkeypatch.setattr(chat_arm.ask_arm, "load", lambda name: {"questions_literature.jsonl": LIT_Q,
                                                                 "questions_catalogue.jsonl": CAT_Q}.get(name, []))
    monkeypatch.setattr(chat_arm.stores, "REPO", tmp_path)
    chat_arm.table(type("Args", (), {"label": label, "grades": None, "asked": None, "judge": "", "publish": True})())
    text = (tmp_path / "outcomes" / f"answers_{label}.json").read_text(encoding="utf-8")
    published = json.loads(text)["rows"]
    assert [r["web_ticket"] for r in published] == [True, False, False]
    assert "a-made-up-ticket-value" not in text and "expires_in" not in text


# --------------------------------------------------------------------------- the languages of the shown passages
SPANISH_TEXT = "El resello de la emisión se hizo en la imprenta para los sellos que se usaron en la provincia."
ENGLISH_TEXT = "The overprint of the issue was made at the printing office for the stamps that were used there."


def _shown(qid, lang, texts, searches=0):
    row = _row(qid, "literature")
    row["lang"] = lang
    row["evidence"]["passages"] = [{"doc_id": "D", "page": n, "text": t} for n, t in enumerate(texts)]
    if searches:
        row["evidence"]["searches"] = [{"question": "q", "lang": lang, "state": "ok"}] * searches
    return row


def test_the_languages_of_the_shown_passages_are_counted_by_the_questions_language():
    rows = [_shown("lit-1", "en", [ENGLISH_TEXT, SPANISH_TEXT, "1863 1864", ENGLISH_TEXT, ENGLISH_TEXT, SPANISH_TEXT], searches=2),
            _shown("lit-2", "en", [ENGLISH_TEXT]),
            _shown("lit-3", "es", [SPANISH_TEXT, SPANISH_TEXT]),
            {"id": "lit-4", "part": "literature", "lang": "en", "error": "HTTP 500"},          # no reply: not counted
            dict(_shown("thr-1", "en", [SPANISH_TEXT]), part="threads")]                       # nor a thread
    counts = chat_arm.language_counts(rows)["literature"]
    assert counts["en"] == {"questions": 2, "passages": 7, "same": 4, "other": 2, "untold": 1, "other_in_first_five": 1,
                            "with_other": 1, "both": 1, "two_texts": 1}
    assert counts["es"] == {"questions": 1, "passages": 2, "same": 2, "other": 0, "untold": 0, "other_in_first_five": 0,
                            "with_other": 0, "both": 0, "two_texts": 0}


def test_each_kind_of_model_call_is_summed_up_apart():
    rows = [dict(_row("lit-1", "literature"), calls=[
                {"purpose": "rewrite", "state": "ok", "input_tokens": 1000, "output_tokens": 100, "seconds": 1.0},
                {"purpose": "write", "state": "ok", "input_tokens": 4000, "output_tokens": 400, "seconds": 3.0}]),
            dict(_row("lit-2", "literature"), calls=[
                {"purpose": "rewrite", "state": "timeout", "input_tokens": 0, "output_tokens": 0, "seconds": 5.0},
                {"purpose": "write", "state": "ok", "input_tokens": 2000, "output_tokens": 200, "seconds": 2.0}])]
    rewrite = chat_arm.call_summary(rows, "rewrite")
    assert (rewrite["n"], rewrite["ok"], rewrite["median_seconds"], rewrite["input_tokens_mean"]) == (2, 1, 3.0, 500)
    assert rewrite["usd_mean"] == round((1000 * 0.10 + 100 * 0.50) / 1e6 / 2, 6)
    assert chat_arm.call_summary(rows, "write")["n"] == 2 and chat_arm.call_summary(rows, "web") == {}


# ---------------------------------------------------------------- a first writer of another provider
FIRST = "gpt-6.1-terra"


def test_a_call_is_priced_at_its_own_models_price_and_reasoning_is_output():
    first = {"purpose": "write", "state": "ok", "model": FIRST, "input_tokens": 1_000_000, "output_tokens": 1_000_000,
             "reasoning_tokens": 400_000, "seconds": 9.0}
    usual = {"purpose": "verify", "state": "ok", "input_tokens": 1_000_000, "output_tokens": 1_000_000, "seconds": 3.0}
    assert chat_arm.cost([first]) == pytest.approx(1.00 + 5.00)             # the reasoning is inside the output: not added
    assert chat_arm.cost([first, usual]) == pytest.approx(6.00 + chat_arm.USD_PER_MTOK_IN + chat_arm.USD_PER_MTOK_OUT)
    # the provider's prompt cache, were it ever on: a read and a write have their own prices
    cached = {**first, "output_tokens": 0, "cached_tokens": 400_000, "cache_write_tokens": 200_000}
    assert chat_arm.cost([cached]) == pytest.approx(0.4 * 1.00 + 0.4 * 0.05 + 0.2 * 1.25)
    with pytest.raises(KeyError):                                           # a model with no listed price is not guessed
        chat_arm.cost([{**first, "model": "a-model-nobody-priced"}])


def test_who_wrote_is_counted_and_the_first_writers_calls_are_summed_apart():
    def row(n, calls, writer=None, part="catalogue"):
        return {"id": f"q-{n}", "part": part, "lang": "en", "calls": calls,
                "answer": {"state": "ok", **({"writer": writer} if writer else {})}}

    def call(purpose, state="ok", model=None, tokens=(1000, 100), reasoning=0, seconds=2.0):
        return {"purpose": purpose, "state": state, "input_tokens": tokens[0], "output_tokens": tokens[1], "seconds": seconds,
                **({"model": model, "reasoning_tokens": reasoning} if model else {})}

    rows = [
        row(1, [call("rewrite"), call("write", model=FIRST, tokens=(5000, 1200), reasoning=300, seconds=8.0), call("verify")],
            {"model": FIRST}),
        row(2, [call("rewrite"), call("write", "timeout", FIRST, (0, 0), seconds=30.0), call("write", tokens=(5000, 900)), call("verify")],
            {"model": "claude-haiku-5-5", "second": True, "why": "not_available"}),
        row(3, [call("rewrite"), call("write", tokens=(5000, 800)), call("verify")],
            {"model": "claude-haiku-5-5", "second": True, "why": "daily_count"}, part="threads"),
    ]
    assert chat_arm.writer_counts(rows) == {"first": 1, "second": 2, "second_why": {"not_available": 1, "daily_count": 1},
                                           "first_calls": 2, "first_calls_failed": {"timeout": 1}, "model": FIRST}
    first = chat_arm.call_summary(rows, "write", first_writer=True)
    assert (first["n"], first["ok"], first["model"]) == (2, 1, FIRST)
    assert (first["input_tokens_mean"], first["output_tokens_mean"], first["reasoning_tokens_mean"], first["output_tokens_max"]) == (2500, 600, 150, 1200)
    assert first["usd_mean"] == pytest.approx((5000 * 1.00 + 1200 * 5.00) / 1e6 / 2)
    usual = chat_arm.call_summary(rows, "write")                             # the answer model's own writing calls
    assert usual["n"] == 1 and "model" not in usual
    assert chat_arm.writer_counts([row(4, [call("rewrite"), call("write"), call("verify")])]) == {}    # no first writer: nothing said


def test_the_form_of_the_shown_answers_is_counted_by_part():
    def answer(covers, *sections, state="ok"):
        return {"state": state, "covers": covers,
                "layout": {"summary": [0], "not_found": [],
                           "sections": [{"heading": "A made-up heading", "blocks": [{"type": kind} for kind in kinds]} for kinds in sections]}}

    rows = [
        {"id": "q-1", "part": "literature", "answer": answer("all", ["paragraph", "list"], ["table"], ["paragraph"])},
        {"id": "q-2", "part": "literature", "answer": answer("part", ["paragraph"])},
        {"id": "q-3", "part": "literature", "answer": answer("part", ["list", "list"], ["callout"])},
        {"id": "q-4", "part": "literature", "answer": {"state": "not_covered"}},             # no answer: not counted
        {"id": "q-5", "part": "catalogue", "answer": answer("all")},                         # a summary alone
        {"id": "q-6", "part": "threads", "answer": answer("all", ["table"])},                # a follow-up: not a part
    ]
    assert chat_arm.form_of(rows[0]["answer"]) == {"sections": 3, "lists": 1, "tables": 1, "callouts": 0}
    assert chat_arm.form_of(rows[2]["answer"]) == {"sections": 2, "lists": 2, "tables": 0, "callouts": 1}
    assert chat_arm.form_counts(rows) == {
        "literature": {"answers": 3, "with_a_list": 2, "with_a_table": 1, "with_a_list_or_a_table": 2,
                       "with_two_to_four_sections": 2, "sections_median": 2, "covers": {"all": 1, "part": 2}},
        "catalogue": {"answers": 1, "with_a_list": 0, "with_a_table": 0, "with_a_list_or_a_table": 0,
                      "with_two_to_four_sections": 0, "sections_median": 0, "covers": {"all": 1, "part": 0}},
    }
    assert chat_arm.form_counts([{"id": "q-7", "part": "catalogue", "answer": {"state": "ok", "sentences": []}}]) == {}   # a flat answer



# --------------------------------------------------------------------------- the web inside the answer
def _web_row(qid, part, note, sentences=(), sources=(), counts=None, state="ok", blocks=()):
    row = _row(qid, part)
    row["answer"] = {"state": state, "web_search": note,
                     **({"sentences": list(sentences), "sources": list(sources),
                         "counts": {"sentences": len(sentences), "sentences_without_citation": 0, "citations": len(sentences),
                                    "citations_that_do_not_hold": 0, **(counts or {})},
                         "layout": {"summary": [], "not_found": [], "sections": [{"heading": "", "blocks": list(blocks)}]}} if state == "ok" else {})}
    return row


def _note(search="advanced", why=None, returned=5, read=2, credits=2, seconds=2.0, **dropped):
    return {"search": search, "why": why, "returned": returned, "read": read, "credits": credits, "seconds": seconds,
            "dropped": {"unusable": 0, "site": 0, "gate": 0, **dropped}}


WEB_PAGE = {"n": 2, "id": "W1", "kind": "web", "index": 0, "title": "A made-up page", "quotes": ["made-up words of the page"],
            "host": "society.example", "url": "https://society.example/a-made-up-address", "tier": "specialist",
            "text": "The made-up text of a made-up page."}
CARD = {"n": 1, "id": "C1", "kind": "issue", "index": 0, "title": "Catalogue card: A made-up issue", "quotes": ["a made-up line"]}
WEB_RUN = [
    _web_row("cat-1", "catalogue", _note(site=1, gate=2),
             sentences=[{"text": "From the card.", "cites": [1]}, {"text": "From the page.", "cites": [2]}, {"text": "From both.", "cites": [1, 2]}],
             sources=[CARD, WEB_PAGE], counts={"units_citing_web": 5, "units_citing_web_not_stated": 1},
             blocks=[{"type": "callout", "kind": "contradiction", "sentences": [2]}, {"type": "callout", "kind": "caution", "sentences": [0]},
                     {"type": "callout", "kind": "contradiction", "sentences": [0]}]),
    _web_row("lit-1", "literature", _note(search="basic", credits=1, read=1, seconds=4.0),
             sentences=[{"text": "From the card.", "cites": [1]}], sources=[CARD], counts={"units_citing_web": 1}),
    _web_row("lit-2", "literature", _note(why="timeout", returned=0, read=0, seconds=8.0),
             sentences=[{"text": "From the card.", "cites": [1]}], sources=[CARD]),
    _web_row("oos-1", "out_of_scope", _note(search=None, why="out_of_scope", returned=0, read=0, credits=0, seconds=0.0), state="out_of_scope"),
    _row("lit-9", "literature"),                     # a row of a backend without the web: not counted
]


def test_the_web_inside_the_answer_is_counted_without_a_page_a_host_or_an_address():
    grades = {"cat-1": {"sentences": [{"n": 1, "supported": "yes"}, {"n": 2, "supported": "yes"}, {"n": 3, "supported": "partly"}]}}
    web = chat_arm.web_counts(WEB_RUN, grades)
    assert web["questions"] == 4
    assert web["searches"] == {"advanced": 2, "basic": 1, "none": 1}
    assert web["no_page_why"] == {"timeout": 1, "out_of_scope": 1} and web["failed_or_late"] == 1
    assert web["pages"] == {"returned": 10, "read": 3, "dropped_site": 1, "dropped_gate": 2, "dropped_unusable": 0}
    assert web["credits"] == 5 and web["seconds"]["n"] == 3
    assert web["answers"] == {"catalogue": {"shown": 1, "citing_a_web_page": 1, "given_a_web_page": 1},
                              "literature": {"shown": 2, "citing_a_web_page": 0, "given_a_web_page": 1}}
    # six units were written with a web cite: two are shown, the second check removed one, the first check the other three
    assert web["sentences"] == {"written": 6, "removed_by_the_first_check": 3, "removed_by_the_second_check": 1, "shown": 2}
    assert web["contradictions"] == {"notes": 2, "citing_a_web_page": 1, "answers": 1}
    # the judge's marks of the two shown sentences that cite the page, and of no other
    assert web["judged"] == {"sentences": 2, "yes": 1, "partly": 1, "no": 0}
    assert "judged" not in chat_arm.web_counts(WEB_RUN) and chat_arm.web_counts([_row("lit-9", "literature")]) == {}
    assert chat_arm.web_sentences(WEB_RUN[0]["answer"]) == [1, 2] and chat_arm.web_sentences({"state": "not_covered"}) == []
    for made_up in ("society.example", "made-up page", "made-up text", "made-up-address"):
        assert made_up not in json.dumps(web)


def test_a_published_row_says_what_the_web_search_did_and_never_what_it_found(tmp_path, monkeypatch, capsys):
    label = "made-up-web"
    (tmp_path / "chat" / label).mkdir(parents=True)
    (tmp_path / "chat" / label / "answers.jsonl").write_text("\n".join(json.dumps(r) for r in WEB_RUN) + "\n", encoding="utf-8")
    monkeypatch.setattr(chat_arm, "OUT", tmp_path / "chat")
    monkeypatch.setattr(chat_arm, "OUTCOMES", tmp_path / "outcomes")
    monkeypatch.setattr(chat_arm.ask_arm, "load", lambda name: {"questions_literature.jsonl": LIT_Q,
                                                                 "questions_catalogue.jsonl": CAT_Q}.get(name, []))
    monkeypatch.setattr(chat_arm.stores, "REPO", tmp_path)
    chat_arm.table(type("Args", (), {"label": label, "grades": None, "asked": None, "judge": "", "publish": True})())
    printed = capsys.readouterr().out
    assert "## The web inside the answer" in printed and "credits used 5" in printed
    assert "sentences written with a web cite 6; removed by the check of the quotes and the guards 3, by the second check 1; shown 2" in printed
    text = (tmp_path / "outcomes" / f"answers_{label}.json").read_text(encoding="utf-8")
    published = json.loads(text)
    first, last = published["rows"][0], published["rows"][-1]
    assert first["web_search"] == _note(site=1, gate=2) and first["web_sentences"] == [1, 2]
    assert published["rows"][3]["web_search"]["why"] == "out_of_scope" and published["rows"][3]["web_sentences"] == []
    assert "web_search" not in last and "web_sentences" not in last
    assert published["summary"]["web"]["credits"] == 5
    for made_up in ("society.example", "A made-up page", "made-up text", "made-up words", "made-up-address"):
        assert made_up not in text and made_up not in printed


def test_the_judge_reads_of_a_web_page_the_text_the_writer_was_given(tmp_path, monkeypatch):
    row = dict(WEB_RUN[0], id="cat-1")
    row["evidence"] = {"issues": [{"issue_id": "X", "card": {"a": "a made-up card"}}], "passages": [{"doc_id": "D", "page": 1, "text": "A passage that is not the page."}]}
    monkeypatch.setattr(answer_judge.chat_arm, "_load", lambda label: [row])
    monkeypatch.setattr(answer_judge, "_questions", lambda: {"cat-1": {"id": "cat-1", "question": "A made-up question?", "fact": "printer",
                                                                      "gold": {"value": ["A printer"], "params": {}}}})
    out = tmp_path / "local-data" / "judge"
    answer_judge.prepare(type("Args", (), {"dir": str(out), "label": "x", "references": None})())
    given = json.loads((out / "inputs" / "cat-1.json").read_text(encoding="utf-8"))
    assert [s["text"] for s in given["sources"]] == [json.dumps({"a": "a made-up card"}), "The made-up text of a made-up page."]
    assert given["sources"][1]["title"] == "A made-up page" and "society.example" not in json.dumps(given)


# ---------------------------------------------------------------- a run of deep questions (eval/deep_table.py)
def deep_row(id_="q-1", state="ok", web_cites=1, **more):
    """A made-up row of a deep run: three shown sentences, ``web_cites`` of them citing the web page."""
    sentences = [{"text": f"Sentence {n}.", "cites": [2] if n < web_cites else [1]} for n in range(3)]
    answer = {"state": state, "mode": "deep",
              "deep": {"plan": "ok", "facets": ["One", "Two", "Three"], "rounds": 1, "corpus_searches": 4, "opened": 2,
                       "graded": 30, "grader": "ok", "kept": 20, "to_writer": 14, "search_credits": 6, "extract_credits": 2},
              "web_search": {"search": "advanced", "why": None, "returned": 15, "read": 3, "credits": 6, "searches": 3,
                             "opened": 2, "extract_credits": 2}}
    if state == "ok":
        answer.update({"sentences": sentences, "covers": "all",
                       "sources": [{"n": 1, "kind": "passage"}, {"n": 2, "kind": "web"}],
                       "counts": {"sentences": 6, "sentences_without_citation": 1, "units_not_stated": 2, "words": 640},
                       "layout": {"sections": [{"blocks": [{"type": "table"}, {"type": "list"}]}, {"blocks": []}]}})
    return {"id": id_, "part": "more", "lang": "en", "answer": answer, "first_seconds": 14.2, "seconds": 61.5,
            "progress_seconds": 0.4, "heartbeats": 3,
            "steps": [{"step": "plan", "state": "start", "seconds": 0.4}, {"step": "plan", "state": "done", "seconds": 2.0},
                      {"step": "writing", "state": "start", "seconds": 14.3}],
            "calls": [{"purpose": "write", "state": "ok", "seconds": 40.0, "input_tokens": 1_000_000, "output_tokens": 0}], **more}


def test_a_deep_question_is_told_as_counts_and_holds_no_text():
    grade = {"id": "q-1", "sentences": [{"n": 1, "supported": "yes"}, {"n": 2, "supported": "partly"}, {"n": 3, "supported": "yes"}],
             "correct": "no reference"}
    got = deep_table.question_numbers(deep_row(), grade)
    assert got["state"] == "ok" and got["finished"] and got["facets"] == 3 and got["words"] == 640
    assert got["form"] == {"sections": 2, "lists": 1, "tables": 1, "callouts": 0}
    assert got["units"] == {"written": 6, "shown": 3, "removed_by_the_first_check": 1, "removed_by_the_second_check": 2,
                            "without_a_citation_that_holds": 1, "in_another_language": 0, "repeated": 0,
                            "dated_outside_their_sources": 0}
    assert got["pages"] == {"returned": 15, "opened": 2, "to_writer": 3} and got["credits"] == {"search": 6, "extract": 2}
    assert got["usd"] == {"model_calls": chat_arm.USD_PER_MTOK_IN, "credits": 0.064, "total": chat_arm.USD_PER_MTOK_IN + 0.064}
    assert got["seconds"] == {"first_progress": 0.4, "evidence": 14.2, "answer": 61.5, "steps": {"plan": 0.4, "writing": 14.3}}
    assert got["judged"] == {"sentences": 3, "yes": 2, "partly": 1, "no": 0, "web": {"sentences": 1, "yes": 1, "partly": 0, "no": 0},
                             "correct": "no reference"}
    assert "Sentence" not in json.dumps(got) and "One" not in json.dumps(got)        # no sentence, no facet's name
    # a second check asked again is two calls, each saying whether its reply held any reasoning
    check = {"purpose": "verify", "state": "ok", "seconds": 2.0, "input_tokens": 0, "output_tokens": 0}
    twice = deep_row(calls=[{**check, "reasoned": False}, {**check, "reasoned": True}])
    assert [c.get("reasoned") for c in deep_table.question_numbers(twice)["calls"]] == [False, True]
    assert "reasoned" not in got["calls"][0]


def test_the_floor_is_counted_from_the_marks_of_the_quick_sources_and_the_evidence():
    evidence = {"issues": [{"issue_id": "CR-1"}], "passages": [{"doc_id": "A bulletin", "page": 3, "text": "Made-up passage one."},
                                                             {"doc_id": "A bulletin", "page": 4, "text": " "},
                                                             {"doc_id": "A journal", "page": 9, "text": "Made-up passage of a facet."}]}
    marks = deep_table._marks(evidence)
    assert marks[0] == ["issue", "CR-1"] and len(marks) == 3 and "Made-up" not in json.dumps(marks)
    row = deep_row(evidence=evidence)
    assert deep_table.floor_reached(row) is None                                    # the reply does not name them
    row["answer"]["deep"]["quick_sources"] = marks[:2]
    assert deep_table.floor_reached(row) == {"quick_sources": 2, "among_the_deep_writers": 2, "all": True}
    row["answer"]["deep"]["quick_sources"] = [*marks[:2], ["passage", "A bulletin", 5, "0" * 16], ["issue", "CR-2"]]
    assert deep_table.floor_reached(row) == {"quick_sources": 4, "among_the_deep_writers": 2, "all": False}
    counted = deep_table.by_program([row, deep_row("q-2", evidence=evidence), {"id": "q-3", "error": "LookupError"}])["floor"]
    assert counted == {"questions": 1, "with_every_quick_source": 0, "quick_sources": 4, "among_the_deep_writers": 2, "not_all": ["q-1"]}
    assert deep_table.question_numbers(row)["floor_reached"]["all"] is False


def test_a_sentence_that_rests_on_a_title_is_counted():
    def row(text, title="Made-up archive, 4 December 2025", question="Which made-up issues are there?"):
        page = {"n": 2, "kind": "web", "title": title, "text": "The made-up bird issue was put on sale on 14 July 2019."}
        made = deep_row(question=question, evidence={"question": question, "issues": [], "passages": [{"text": "A made-up passage of 1911."}]})
        made["answer"].update({"sentences": [{"text": text, "cites": [2, 1]}, {"text": "The archive says so in 2025.", "cites": [1]}],
                               "sources": [{"n": 1, "kind": "passage", "index": 0}, page]})
        return made

    count = lambda made: tuple(deep_table.only_in_a_title(made).values())      # noqa: E731
    assert count(row("The bird issue was put on sale on 14 July 2019.")) == (1, 0, 0)
    assert count(row("The bird issue is of 2025.")) == (1, 1, 0)                    # the year is only in the title
    assert count(row("The bird issue is of 1911.")) == (1, 0, 0)                    # it is in the passage the sentence cites too
    # a question about a year does not date a page; a word of the question is the sentence's own subject
    assert count(row("The bird issue is of 2025.", question="Which made-up issues are of 2025?")) == (1, 1, 0)
    assert count(row("The archive lists the bird issue.", question="What does the made-up archive list?")) == (1, 0, 0)
    assert count(row("The archive lists the bird issue.")) == (1, 0, 1)             # a word only in the title
    assert count(row("The bird issue was first put on sale.", title="First there, 2019")) == (1, 0, 0)     # a plain word is not counted
    assert count(deep_row(state="not_covered")) == (0, 0, 0)
    assert deep_table.by_program([row("The bird issue is of 2025."), row("The archive lists the bird issue.")])["title"] == {
        "sentences_citing_a_web_page": 2, "with_a_number_only_in_a_title": 1, "with_a_word_only_in_a_title": 1}


def test_what_counts_as_not_finished_in_a_deep_run():
    assert deep_table.finished(deep_row()) and deep_table.finished(deep_row(state="not_covered"))
    assert deep_table.finished(deep_row(state="unstated"))                           # a check decided it: it finished
    assert not deep_table.finished(deep_row(state="timeout")) and not deep_table.finished(deep_row(state="failed"))
    cut = {"id": "q-2", "part": "more", "lang": "en", "error": "LookupError", "seconds": 300.0, "steps": [], "heartbeats": 29}
    assert not deep_table.finished(cut)
    assert deep_table.question_numbers(cut)["state"] == "error: LookupError" and "usd" not in deep_table.question_numbers(cut)


def test_the_rule_of_a_deep_run_holds_only_when_its_four_lines_do():
    def judged(yes, of, web_yes, web_of):
        return {"sentences": of, "yes": yes, "partly": of - yes, "no": 0, "web": {"sentences": web_of, "yes": web_yes, "partly": web_of - web_yes, "no": 0}}

    def question(id_, state="ok", web=1, finished=True, marks=None):
        return {"id": id_, "state": state, "finished": finished, "sentences_citing_a_web_page": web, **({"judged": marks} if marks else {})}

    questions = [question("a", marks=judged(44, 50, 17, 20)), question("b", marks=judged(44, 50, 0, 0), web=0),
                 question("lack-1", marks=judged(9, 10, 9, 10)), question("lack-2", web=2, marks=judged(9, 10, 8, 10)),
                 question("lack-3", state="not_covered", web=0), question("late", state="timeout", finished=False, web=0)]
    rule = deep_table.rule_of(questions, {"lack-1", "lack-2", "lack-3"})
    assert rule["a"] == {"supported": 106, "of": 120, "holds": True}            # 88.3 in 100
    assert rule["b"] == {"supported": 34, "of": 40, "holds": True}              # 85 in 100, at the line
    assert rule["c"] == {"with_a_web_cite": 2, "of": 3, "holds": True} and rule["d"] == {"not_finished": 1, "of": 6, "holds": True}
    # one sentence fewer, one answer fewer, one more question late: each line fails alone
    questions[0]["judged"] = judged(43, 50, 16, 20)
    worse = deep_table.rule_of(questions + [question("late-2", state="failed", finished=False, web=0)], {"lack-1", "lack-3"})
    assert [worse[line]["holds"] for line in "abcd"] == [False, False, False, False]
    # with nothing judged, a and b were not shown to hold
    assert not deep_table.rule_of([question("a")], set())["a"]["holds"] and not deep_table.rule_of([question("a")], set())["b"]["holds"]


def test_the_judge_reads_a_question_that_is_not_of_the_test_set_from_its_row(tmp_path, monkeypatch):
    row = {"id": "more-1", "part": "more", "lang": "en", "question": "A made-up question?",
           "evidence": {"issues": [], "passages": [{"text": "A made-up passage."}]},
           "answer": {"state": "ok", "sentences": [{"text": "One.", "cites": [1]}, {"text": "Two.", "cites": [2]}],
                      "sources": [{"n": 1, "kind": "passage", "index": 0, "title": "A bulletin", "quotes": ["made-up"]},
                                  {"n": 2, "kind": "web", "title": "A page", "quotes": ["page"], "text": "A made-up page."}]}}
    monkeypatch.setattr(chat_arm, "_load", lambda label: [row])
    out = tmp_path / "local-data" / "judge"
    answer_judge.prepare(type("Args", (), {"dir": str(out), "label": "x", "references": None})())
    given = json.loads((out / "inputs" / "more-1.json").read_text())
    assert given["question"] == "A made-up question?" and given["reference"] is None
    assert [s["text"] for s in given["sources"]] == ["A made-up passage.", "A made-up page."]
