"""The stored examples' tool (eval/stored_examples.py): the pass rule, what is written, and that a question
is never asked a third time. Every text is made up; no call is made."""
import json

import pytest

from eval import chat_arm, stored_examples


def reply(id_="ex-1", shown=7, written=8, removed=1, state="ok", **more):
    """A made-up kept reply: ``shown`` sentences of ``written`` units, ``removed`` of them by the second check."""
    return {"id": id_, "asked": "2026-01-02", "rewritten": False,
            "evidence": {"question": "A made-up question?", "mode": {"embedding": "ok"}, "timings": {}, "left_out": 1,
                         "issues": [{"issue_id": "i-1", "title": "A made-up issue", "card": {}, "private": 1}],
                         "passages": [{"doc_id": "d-1", "page": 2, "text": "Made-up words.", "figures": [], "private": 1}]},
            "answer": {"state": state, "mode": "deep", "stated_check": "ok", "draft": {"made": "up"}, "removed": [1],
                       "sentences": [{"text": f"Made-up sentence {n}.", "cites": [1]} for n in range(shown)],
                       "sources": [{"n": 1, "kind": "passage", "id": "L1"}],
                       "counts": {"sentences": written, "units_not_stated": removed}},
            "calls": [{"purpose": "verify", "state": "ok", "seconds": 1.0, "input_tokens": 1, "output_tokens": 1}], **more}


def test_the_nine_questions_have_a_level_a_language_and_a_known_topic():
    listed = stored_examples.questions()
    assert len(listed) == 9 and [q["id"] for q in listed] == [f"ex-{n}" for n in range(1, 10)]
    assert {q["level"] for q in listed} == set(stored_examples.LEVELS)
    assert sum(q["lang"] == "es" for q in listed) == 3 and sum(q["topic"] is None for q in listed) == 3


@pytest.mark.parametrize("given, ok", [
    (reply(), True),
    (reply(shown=6, written=9, removed=3), True),               # a third removed is the most
    (reply(shown=6, written=10, removed=4), False),             # more than a third
    (reply(shown=5, written=5, removed=0), False),              # fewer than six shown
    (reply(state="unstated"), False),
    (reply(error="timeout"), False),
])
def test_an_answer_passes_with_six_units_shown_and_at_most_a_third_removed_by_the_second_check(given, ok):
    assert stored_examples.passes(given)[0] is ok


def test_what_is_written_of_an_example_is_what_the_page_reads_and_nothing_else():
    question = stored_examples.questions()[4]
    got = stored_examples.stored(question, reply(question["id"]))
    assert (got["level"], got["topic"], got["lang"], got["asked"]) == ("intermediate", "airmail", "en", "2026-01-02")
    assert got["question"] == question["question"] and got["written"]["mode"] == "deep"
    assert "draft" not in got["written"] and "removed" not in got["written"]
    assert "left_out" not in got["answer"] and "private" not in json.dumps(got)


def test_a_question_is_asked_once_again_only_when_named_and_never_a_third_time(tmp_path, monkeypatch, capsys):
    asked = []
    monkeypatch.setattr(chat_arm, "chat", lambda question, **how: asked.append((question, how)) or
                        {k: v for k, v in reply(shown=2).items() if k not in ("id", "asked")})
    assert stored_examples.ask(tmp_path, []) == 9 and len(asked) == 9          # none passes: two units shown
    assert all(how == {"attempts": 1, "mode": "deep"} for _, how in asked)
    assert stored_examples.ask(tmp_path, []) == 0 and len(asked) == 9          # what is kept is not asked again
    stored_examples.ask(tmp_path, ["ex-3"])
    stored_examples.ask(tmp_path, ["ex-3"])
    assert len(asked) == 10 and "already asked 2 times" in capsys.readouterr().out
    assert "Made-up" not in capsys.readouterr().out
    # the kept replies' numbers can be read again with no call, and a writer with no known price stops nothing
    monkeypatch.setattr(stored_examples.deep_table, "question_numbers", lambda row: {}["a-made-up-model"])
    assert stored_examples.read(tmp_path) == 10 and len(asked) == 10
    assert capsys.readouterr().out.count("no_price_for") == 10


def test_the_file_holds_the_chosen_examples_and_only_ones_whose_last_reply_passes(tmp_path):
    with (tmp_path / "replies.jsonl").open("w") as kept:
        for row in (reply("ex-1", shown=2), reply("ex-1"), reply("ex-2"), reply("ex-4", shown=3)):
            kept.write(json.dumps(row) + "\n")
    out = tmp_path / "stored-answers.json"
    stored_examples.make(tmp_path, ["ex-2", "ex-1"], out)
    made = json.loads(out.read_text())
    assert made["version"] == 2 and made["generated"] == "2026-01-02" and [e["id"] for e in made["examples"]] == ["ex-2", "ex-1"]
    assert len(made["examples"][1]["written"]["sentences"]) == 7              # the last kept reply of ex-1
    with pytest.raises(SystemExit):
        stored_examples.make(tmp_path, ["ex-4"], out)
    with pytest.raises(SystemExit):
        stored_examples.make(tmp_path, ["ex-9"], out)


def test_a_web_page_is_written_without_its_text_and_an_address_is_replaced_and_counted(tmp_path, capsys):
    web = {"n": 2, "kind": "web", "id": "W1", "index": 0, "title": "A made-up page", "url": "https://pages.invalid/a",
           "host": "pages.invalid", "tier": "specialist", "quotes": ["made-up words of the page"],
           "text": "The whole made-up page, with made-up words of the page and more.", "private": 1}
    given = reply("ex-1")
    given["answer"]["sources"].append(web)
    given["answer"]["sources"][0]["quotes"] = ["Write to someone@made-up.invalid"]
    given["answer"]["sentences"][0]["text"] = "Made-up sentence (a.writer+tag@post.made-up.invalid)."
    given["evidence"]["passages"][0]["text"] = "Write to someone@made-up.invalid, or to other_one@made-up.invalid."
    with (tmp_path / "replies.jsonl").open("w") as kept:
        kept.write(json.dumps(given) + "\n")
    out = tmp_path / "stored-answers.json"
    stored_examples.make(tmp_path, ["ex-1"], out)
    text = out.read_text()
    made = json.loads(text)["examples"][0]
    passage, page = made["written"]["sources"]
    assert page == {k: v for k, v in web.items() if k not in ("text", "private")}        # named and quoted, not copied
    assert "The whole made-up page" not in text
    assert "@" not in text and "made-up.invalid" not in text
    mark = stored_examples.ADDRESS_MARK
    assert made["answer"]["passages"][0]["text"] == f"Write to {mark}, or to {mark}."
    assert passage["quotes"] == [f"Write to {mark}"] and made["written"]["sentences"][0]["text"] == f"Made-up sentence ({mark})."
    said = capsys.readouterr().out
    assert "written without their text: 1; e-mail addresses replaced: 4" in said and "invalid" not in said


def test_text_with_no_address_is_written_as_it_is():
    counted: list = []
    kept = {"a": ["Issued 1 @ 5 centimos", {"b": "a line with an @ and no address"}], "n": 3, "none": None}
    assert stored_examples.without_addresses(kept, counted) == kept and counted == []
