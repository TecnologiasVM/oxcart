"""The stored examples' tool (eval/stored_examples.py): the pass rule, what is written, and that a question
is never asked a third time; and the figures of the shown passages, named afterwards from the literature's
export. Every text, document and figure name is made up; no call is made."""
import gzip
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


# --------------------------------------------------------------------------- the figures, named afterwards
NAMES = [f"Made Up Journal 12_page_004_figure_00{i}.png" for i in (1, 2, 3)]
DOC, PAGE = "Made Up Journal 12", 4
# a stored passage as the store holds one: line breaks written out, references to the page's crops, a caption
# far from its start, and a line the chunking step appended
WHOLE = (f"An invented paragraph about a made-up cover.\\n![Figure](figures/{NAMES[0]})\\n"
         + "Invented words about a made-up postmark. " * 30
         + f"\\nFig. 3. A made-up cover with an invented oval postmark.\\n![Figure](figures/{NAMES[1]})\\n"
         + "More invented words about an invented rate. " * 12 + "\nFechas: 1901")
SHORT = f"A short invented passage.\\n![Figure](figures/{NAMES[2]})"


def export(tmp_path, objects, loaded="K"):
    """A made-up export in the shape scripts/load_cluster.py reads."""
    folder = tmp_path / "export"
    folder.mkdir()
    (folder / "manifest.json").write_text(json.dumps({"loaded_in_the_cluster": loaded}))
    with gzip.open(folder / "objects.jsonl.gz", "wt", encoding="utf-8") as fh:
        for o in objects:
            fh.write(json.dumps({"doc_id": DOC, "page_number": PAGE, "_candidates": "IJK", "text_original": None, **o}) + "\n")
    return folder


@pytest.fixture
def backend(monkeypatch):
    """The backend's figures module with a made-up list and the figures host set, as a service has it."""
    figures, _ = stored_examples._backend()
    monkeypatch.setattr(figures.settings, "FIGURES_BASE", "https://figures.invalid")
    monkeypatch.setattr(figures.settings, "FIGURES_REMOVED", "")
    monkeypatch.setattr(figures, "shipped", lambda: {figures.digest(n): (300 + i, 200 + i, "AB"[i % 2]) for i, n in enumerate(NAMES)})
    return figures


def shown(whole, question="an invented paragraph", limit=700):
    """What a reply shows of a stored passage, cut by the backend's own code."""
    from app import ask_service
    text, clipped = ask_service.cut(ask_service.tidy(whole), question, limit)
    return {"doc_id": DOC, "page": PAGE, "chunk_type": "text", "text": text, "clipped": clipped, "score": 0.5}


def test_an_excerpt_the_backend_cut_is_found_again_and_its_figures_are_the_whole_passages(tmp_path, backend):
    texts = stored_examples.whole_texts(export(tmp_path, [{"text": WHOLE}, {"text": SHORT}]), {(DOC, PAGE)})
    cut = shown(WHOLE)
    assert cut["clipped"] and "\n…\n" in cut["text"] and len(stored_examples.stretches(cut["text"])) == 2   # the caption kept
    assert NAMES[0] not in cut["text"] and "Fechas" not in cut["text"]                # the shown text names no crop
    named, how = stored_examples.figures_of(cut, texts)
    assert how == "found" and named == backend.of_passage(WHOLE)
    assert [f["id"] for f in named] == [backend.digest(NAMES[0]), backend.digest(NAMES[1])]     # also the crop outside the excerpt
    assert set(named[0]) == {"id", "width", "height", "class"} and "Made Up" not in json.dumps(named)
    whole = shown(SHORT)
    assert not whole["clipped"]
    assert stored_examples.figures_of(whole, texts) == ([{"id": backend.digest(NAMES[2]), "width": 302, "height": 202, "class": "A"}], "found")


def test_a_passage_is_looked_for_on_its_own_page_among_the_passages_loaded_in_the_cluster(tmp_path, backend):
    folder = export(tmp_path, [{"text": SHORT, "page_number": PAGE + 1}, {"text": SHORT, "doc_id": "Another Made Up Journal"},
                               {"text": SHORT, "_candidates": "IJ"}, {"text": WHOLE}])
    texts = stored_examples.whole_texts(folder, {(DOC, PAGE)})
    assert texts == {(DOC, PAGE): [WHOLE]}
    assert stored_examples.figures_of(shown(SHORT), texts) == ([], "not found")
    assert stored_examples.figures_of({**shown(WHOLE), "text": ""}, texts) == ([], "not found")       # nothing to look for


def test_the_text_is_the_one_the_search_hands_on_the_passage_as_read_before_the_stored_one(tmp_path, backend):
    folder = export(tmp_path, [{"text": "Invented words the search indexes, and nothing shown.", "text_original": SHORT}])
    texts = stored_examples.whole_texts(folder, {(DOC, PAGE)})
    assert stored_examples.figures_of(shown(SHORT), texts)[1] == "found"


def test_found_more_than_once_the_figures_are_named_only_when_every_copy_names_the_same(tmp_path, backend):
    longer = SHORT + f"\\n![Figure](figures/{NAMES[0]})"          # the same shown text, one more crop
    same = stored_examples.whole_texts(export(tmp_path, [{"text": SHORT}, {"text": SHORT + "\\n"}]), {(DOC, PAGE)})
    assert stored_examples.figures_of(shown(SHORT), same) == ([{"id": backend.digest(NAMES[2]), "width": 302, "height": 202, "class": "A"}], "found")
    (tmp_path / "other").mkdir()
    other = stored_examples.whole_texts(export(tmp_path / "other", [{"text": SHORT}, {"text": longer}]), {(DOC, PAGE)})
    assert shown(SHORT)["text"] == shown(longer)["text"]
    assert stored_examples.figures_of(shown(SHORT), other) == ([], "different figures")


def test_make_names_the_figures_and_changes_nothing_else_of_the_file(tmp_path, backend, monkeypatch, capsys):
    given = reply("ex-1")
    named_before = [{"id": "0" * 20, "width": 10, "height": 10, "class": "B"}]
    given["evidence"]["passages"] = [shown(WHOLE), shown(SHORT), {**shown("An invented passage of another page."), "page": 9},
                                     {**shown(SHORT), "figures": named_before}]
    with (tmp_path / "replies.jsonl").open("w") as kept:
        kept.write(json.dumps(given) + "\n")
    plain, with_figures = tmp_path / "plain.json", tmp_path / "figures.json"
    stored_examples.make(tmp_path, ["ex-1"], plain)
    capsys.readouterr()
    monkeypatch.setattr(backend.settings, "FIGURES_REMOVED", backend.digest(NAMES[1]))
    stored_examples.make(tmp_path, ["ex-1"], with_figures, export(tmp_path, [{"text": WHOLE}, {"text": SHORT}]))
    said = capsys.readouterr().out
    row = json.loads(said.splitlines()[0])
    assert row == {"id": "ex-1", "passages": 4, "with_figures": 2, "figures": 2, "named_by_the_backend": 1,
                   "not_found": [[DOC, 9]], "different_figures": []}
    assert "nvented" not in said and "figure_00" not in said               # counts, a document and a page: no text, no crop's name
    made = json.loads(with_figures.read_text())
    passages = made["examples"][0]["answer"]["passages"]
    assert [f["id"] for f in passages[0]["figures"]] == [backend.digest(NAMES[0])]        # the removed one is not named
    assert [f["id"] for f in passages[1]["figures"]] == [backend.digest(NAMES[2])]
    assert "figures" not in passages[2] and passages[3]["figures"] == named_before         # the backend's own stay
    for passage in passages[:2]:
        del passage["figures"]
    assert made == json.loads(plain.read_text())                                           # nothing else differs
    assert "figure_00" not in with_figures.read_text()


def test_without_the_figures_host_set_no_figure_is_named_and_make_stops(tmp_path, backend, monkeypatch):
    with (tmp_path / "replies.jsonl").open("w") as kept:
        kept.write(json.dumps(reply("ex-1")) + "\n")
    monkeypatch.setattr(backend.settings, "FIGURES_BASE", "")
    with pytest.raises(SystemExit) as stopped:
        stored_examples.make(tmp_path, ["ex-1"], tmp_path / "out.json", export(tmp_path, [{"text": SHORT}]))
    assert "FIGURES_BASE" in str(stopped.value) and not (tmp_path / "out.json").exists()
