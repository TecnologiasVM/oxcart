"""Pictures found by description: off by default, apart from the passages, and nothing of it for the writer.

Every digest, document and passage here is made up. The first part runs with fakes: no network, no
database, no key. The last test needs a Weaviate on this machine and is skipped without one: it builds a
small collection of its own holding passages and figure objects, with the repository's loader, and shows
that neither passage search can return a figure object, with the passages' vector named and with no name
set (a collection of two named vectors refuses a vector search that names none: the service finds the
passages' vector by itself, also when the second vector is added under a process that is running). Run it with

    OXCART_TEST_WEAVIATE=127.0.0.1:8085:50056 [WEAVIATE_API_KEY=...] python -m pytest backend/tests/test_figure_search.py

(host, HTTP port, gRPC port). It deletes its collection when it ends and touches no other.
"""

import importlib.util
import json
import os
import re
import types
import uuid
from pathlib import Path

import pytest

from app import answer_graph, ask_service, figures, settings

from eval import stores as eval_stores
from oxcart import config

BASE = "https://figures.example"
ROOT = Path(__file__).resolve().parents[2]
D = [f"{n:020x}" for n in range(1, 40)]          # made-up digests
NAMED = "Made Up Journal 12_page_004_figure_001.png"
PASSAGE = f"An invented paragraph about a made-up cover.\n![Figure](figures/{NAMED})\nMore invented words."


def loader():
    spec = importlib.util.spec_from_file_location("load_figures", ROOT / "scripts" / "load_figures.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Fake:
    """The three steps, and a figure search that records how it was asked."""

    def __init__(self, hits=None, error=None):
        self.hits, self.error, self.asked = hits or [], error, []

    def pictures(self, vector, limit):
        self.asked.append((vector, limit))
        if self.error:
            raise self.error
        return list(self.hits)

    def deps(self, with_pictures=True, vector=(0.1, 0.2)):
        return ask_service.AskDeps(
            embed=lambda q: list(vector) if vector else None,
            lookup=lambda q, v: [],
            search=lambda q, v, limit=None: [{"doc_id": "Made Up Journal 12", "page": 4, "chunk_type": "text", "text": PASSAGE, "score": 0.5}],
            verify_human=lambda token: "ok",
            pictures=self.pictures if with_pictures else None)


@pytest.fixture
def listed(monkeypatch):
    """A made-up list: the passage's own figure and the first thirty made-up digests; two pairs of same pictures."""
    known = {figures.digest(NAMED): (310, 180, "B"), **{d: (100 + n, 80 + n, "A" if n % 2 else "B") for n, d in enumerate(D[:30])}}
    monkeypatch.setattr(figures, "shipped", lambda: known)
    monkeypatch.setattr(figures, "same", lambda: {D[3]: D[2], D[2]: D[2], D[5]: figures.digest(NAMED), figures.digest(NAMED): figures.digest(NAMED)})
    monkeypatch.setattr(config, "OPENAI_API_KEY", "set-for-the-mode-label")
    monkeypatch.setattr(settings, "FIGURES_REMOVED", "")
    monkeypatch.setattr(settings, "FIGURES_BASE", BASE)
    monkeypatch.setattr(settings, "FIGURE_SEARCH", True)
    monkeypatch.setattr(settings, "FIGURE_SEARCH_PICTURES", 8)
    return known


def hit(d, score=0.6, doc="An Invented Catalogue", page=7):
    return {"id": d, "doc_id": doc, "page": page, "score": score}


def shape(response):
    """A response without its clock: the timings' names, not their milliseconds."""
    return json.dumps({**response, "timings": sorted(response["timings"])})


def today(monkeypatch):
    """What the question path answers with no figure search at all."""
    monkeypatch.setattr(settings, "FIGURE_SEARCH", False)
    response = ask_service.answer("A made-up question?", Fake().deps(with_pictures=False))
    monkeypatch.setattr(settings, "FIGURE_SEARCH", True)
    return response


# --------------------------------------------------------------------------- off, or nothing to show: today's response
def test_the_setting_is_off_by_default_and_then_the_search_is_never_asked(monkeypatch, listed):
    assert settings._flag("FIGURE_SEARCH") is False or os.getenv("FIGURE_SEARCH")       # unset in the tests' environment
    expected = shape(today(monkeypatch))
    monkeypatch.setattr(settings, "FIGURE_SEARCH", False)
    fake = Fake(hits=[hit(D[0])])
    response = ask_service.answer("A made-up question?", fake.deps())
    assert fake.asked == [] and "pictures_by_description" not in response
    assert shape(response) == expected


def test_on_and_nothing_comes_back_the_response_is_todays(monkeypatch, listed):
    expected = shape(today(monkeypatch))
    for fake in (Fake(hits=[]),                                              # no figure object in the store
                 Fake(error=ask_service.Unavailable("WeaviateQueryError")),   # the store has no such vector or property
                 Fake(error=RuntimeError("anything else")),
                 Fake(hits=[hit("f" * 20), hit("not-a-digest"), hit(figures.digest(NAMED))])):   # nothing that may be shown
        response = ask_service.answer("A made-up question?", fake.deps())
        assert len(fake.asked) == 1
        assert shape(response) == expected


def test_a_slow_figure_search_does_not_hold_the_response(monkeypatch, listed):
    import threading
    import time

    expected = shape(today(monkeypatch))
    monkeypatch.setattr(ask_service, "PICTURES_WAIT_SECONDS", 0.05)
    release = threading.Event()
    fake = Fake(hits=[hit(D[0])])
    slow = fake.deps()
    slow.pictures = lambda vector, limit: (release.wait(5), [hit(D[0])])[1]
    began = time.monotonic()
    try:
        response = ask_service.answer("A made-up question?", slow)
        waited = time.monotonic() - began
    finally:
        release.set()
    # the cards and the passages, as without the search; and the response says that the search was late
    assert waited < 2 and response["mode"].pop("pictures") == "late" and shape(response) == expected
    assert "pictures_by_description" not in response and "pictures_ms" not in response["timings"]


def test_a_search_that_answers_in_time_with_nothing_is_not_called_late(monkeypatch, listed):
    for fake in (Fake(hits=[]), Fake(error=ask_service.Unavailable("a made-up failure")), Fake(hits=[hit(D[0])])):
        assert "pictures" not in ask_service.answer("A made-up question?", fake.deps())["mode"]
    monkeypatch.setattr(settings, "FIGURE_SEARCH", False)
    assert "pictures" not in ask_service.answer("A made-up question?", Fake().deps())["mode"]


def test_without_figures_or_without_a_vector_the_search_is_not_asked(monkeypatch, listed):
    expected = shape(today(monkeypatch))
    fake = Fake(hits=[hit(D[0])])
    monkeypatch.setattr(settings, "FIGURES_BASE", "")                        # figures off: no host to show a picture from
    response = ask_service.answer("A made-up question?", fake.deps())
    assert fake.asked == [] and "pictures_by_description" not in response and "figures" not in response["passages"][0]
    monkeypatch.setattr(settings, "FIGURES_BASE", BASE)
    response = ask_service.answer("A made-up question?", fake.deps(vector=None))     # the question has no vector
    assert fake.asked == [] and "pictures_by_description" not in response
    response = ask_service.answer("A made-up question?", fake.deps(with_pictures=False))
    assert shape(response) == expected


# --------------------------------------------------------------------------- on, with pictures
def test_the_pictures_of_a_response(monkeypatch, listed):
    hits = [hit(D[0], 0.71), hit(D[0], 0.70),                    # the same digest twice
            hit(D[2], 0.69), hit(D[3], 0.68),                    # two crops with the very same pixels: one picture
            hit(figures.digest(NAMED), 0.67),                    # a picture the shown passage names already
            hit(D[5], 0.66),                                     # ... and a crop with the same pixels as that one
            hit("e" * 20, 0.65),                                 # not in the list
            hit(D[7].upper(), 0.64, doc="Otro Boletín Inventado", page=None),
            hit(D[8], 0.63)]
    monkeypatch.setattr(settings, "FIGURES_REMOVED", D[8])
    fake = Fake(hits=hits)
    response = ask_service.answer("A made-up question?", fake.deps())
    assert fake.asked == [([0.1, 0.2], 8 * ask_service.PICTURES_ASKED)]      # the question's own vector, the one already made
    assert response["pictures_by_description"] == [
        {"id": D[0], "width": 100, "height": 80, "class": "B", "doc_id": "An Invented Catalogue", "page": 7, "score": 0.71},
        {"id": D[2], "width": 102, "height": 82, "class": "B", "doc_id": "An Invented Catalogue", "page": 7, "score": 0.69},
        {"id": D[7], "width": 107, "height": 87, "class": "A", "doc_id": "Otro Boletín Inventado", "page": None, "score": 0.64},
    ]
    # the passages are what they are without the search, and the pictures' time is said
    assert json.dumps(response["passages"]) == json.dumps(today(monkeypatch)["passages"])
    assert "pictures_ms" in response["timings"]
    # a picture is the digest and the list's facts: no file name, no word of a description
    assert set().union(*map(set, response["pictures_by_description"])) == {"id", "width", "height", "class", "doc_id", "page", "score"}
    # three shown of nine hits, and none of the others passed: the response does not say that more were found
    assert "pictures_by_description_more" not in response


def test_never_more_than_eight(monkeypatch, listed):
    fake = Fake(hits=[hit(d) for d in D[10:30]])
    response = ask_service.answer("A made-up question?", fake.deps())
    assert len(response["pictures_by_description"]) == 8 and response["pictures_by_description_more"] is True
    monkeypatch.setattr(settings, "FIGURE_SEARCH_PICTURES", 3)
    response = ask_service.answer("A made-up question?", fake.deps())
    assert [p["id"] for p in response["pictures_by_description"]] == D[10:13]
    assert response["pictures_by_description_more"] is True
    assert fake.asked[-1][1] == 3 * ask_service.PICTURES_ASKED


def test_more_were_found_is_said_only_when_one_more_hit_passed(monkeypatch, listed):
    """The word is read from the hits the one search returned: after the eight, one more that would have been
    shown. A hit that would have been left out anyway (the same picture again, a picture a shown passage
    names, one not in the list, one removed) is not "more". No count, and never a second search."""
    def response_of(hits):
        fake = Fake(hits=hits)
        response = ask_service.answer("A made-up question?", fake.deps())
        assert len(fake.asked) == 1 and fake.asked[0][1] == 8 * ask_service.PICTURES_ASKED     # one search, of the size it had
        return response

    eight = [hit(d) for d in D[10:18]]
    exact = response_of(eight)                                   # eight hits, eight shown: nothing was left
    assert len(exact["pictures_by_description"]) == 8 and "pictures_by_description_more" not in exact
    monkeypatch.setattr(settings, "FIGURES_REMOVED", D[20])
    left_out = [hit(D[10]),                                      # the same digest again
                hit(figures.digest(NAMED)),                      # a picture the shown passage names
                hit(D[5]),                                       # a crop with the same pixels as that one
                hit("e" * 20),                                   # not in the list
                hit(D[20]),                                      # removed
                hit("not a digest")]
    none_more = response_of(eight + left_out)
    assert len(none_more["pictures_by_description"]) == 8 and "pictures_by_description_more" not in none_more
    one_more = response_of(eight + left_out + [hit(D[19])])      # ... and then one that passes
    assert [p["id"] for p in one_more["pictures_by_description"]] == D[10:18]
    assert one_more["pictures_by_description_more"] is True
    assert set(one_more) - set(exact) == {"pictures_by_description_more"}     # one word, and no count beside it
    # fewer than eight shown: no room was missing, so nothing is said, whatever was left out
    few = response_of([hit(d) for d in D[10:15]] + left_out)
    assert len(few["pictures_by_description"]) == 5 and "pictures_by_description_more" not in few
    # no picture at all: no word either
    none = response_of(left_out[1:])
    assert "pictures_by_description" not in none and "pictures_by_description_more" not in none
    # the rule itself: the pictures and the word
    kept, more = figures.described(eight + [hit(D[19])], [], 8)
    assert [p["id"] for p in kept] == D[10:18] and more is True
    assert figures.described(eight, [], 8)[1] is False and figures.described([], [], 8) == ([], False)


def test_the_settings_bounds(monkeypatch):
    def read(pictures, floor):
        monkeypatch.setenv("FIGURE_SEARCH_PICTURES", pictures)
        monkeypatch.setenv("FIGURE_SEARCH_FLOOR", floor)
        return min(8, max(1, settings._int("FIGURE_SEARCH_PICTURES", 8))), settings._similarity("FIGURE_SEARCH_FLOOR", 0.5)

    assert read("50", "0.62") == (8, 0.62)
    assert read("0", "1.5") == (1, 0.5)
    assert read("words", "words") == (8, 0.5)
    assert read("4", "-0.1") == (4, 0.5)


def test_the_writer_is_given_nothing_of_the_pictures(monkeypatch, listed):
    without, read_without = ask_service.gather("A made-up question?", Fake().deps(with_pictures=False))
    fake = Fake(hits=[hit(d) for d in D[10:20]])
    with_them, read_with = ask_service.gather("A made-up question?", fake.deps())
    assert len(with_them["pictures_by_description"]) == 8
    # what the model reads of each passage, and the sources it is given: the same with the pictures and without
    assert read_with == read_without
    assert json.dumps(answer_graph.sources_of(with_them, read_with)) == json.dumps(answer_graph.sources_of(without, read_without))
    given = json.dumps(answer_graph.sources_of(with_them, read_with))
    assert not any(d in given for d in D)


def test_the_deep_mode_asks_for_no_picture(monkeypatch, listed):
    fake = Fake(hits=[hit(d) for d in D[10:20]])
    deps = fake.deps()
    steps = ask_service.without_pictures(deps)
    assert steps.pictures is None and deps.pictures is not None          # a copy: the quick mode keeps its search
    assert (steps.embed, steps.lookup, steps.search) == (deps.embed, deps.lookup, deps.search)
    response, _ = ask_service.gather("A made-up question?", steps)
    assert fake.asked == [] and "pictures_by_description" not in response
    assert shape(response) == shape(today(monkeypatch))
    anything = object()
    assert ask_service.without_pictures(anything) is anything            # a test's stand-in is left as it is


# --------------------------------------------------------------------------- the store's two searches, with a made-up client
class Query:
    def __init__(self, objects):
        self.objects, self.calls = objects, []

    def near_vector(self, **kwargs):
        self.calls.append(("near_vector", kwargs))
        return types.SimpleNamespace(objects=self.objects)

    def bm25(self, **kwargs):
        self.calls.append(("bm25", kwargs))
        return types.SimpleNamespace(objects=self.objects)


def literature(monkeypatch, objects, vectors=("default",), unreadable=False):
    """A Literature on a made-up client whose collection has the named ``vectors``. ``query.read`` counts how
    often the collection's definition was read; ``query.clients`` how many clients were opened."""
    query = Query(objects)
    query.read = query.clients = 0

    def definition():
        query.read += 1
        if unreadable:
            raise RuntimeError("a made-up refusal")
        return types.SimpleNamespace(vector_config={name: object() for name in vectors} or None)

    def connect():
        query.clients += 1
        collection = types.SimpleNamespace(query=query, config=types.SimpleNamespace(get=definition))
        return types.SimpleNamespace(collections=types.SimpleNamespace(get=lambda name: collection), close=lambda: None)

    lit = ask_service.Literature()
    monkeypatch.setattr(lit, "_connect", connect)
    return lit, query


def stored(properties, distance=0.3, score=None):
    return types.SimpleNamespace(uuid=uuid.uuid4(), properties=properties, metadata=types.SimpleNamespace(distance=distance, score=score))


def test_the_passage_search_asks_as_before_and_leaves_out_what_is_not_a_passage(monkeypatch):
    objects = [stored({"doc_id": "Made Up Journal 12", "page_number": 4, "chunk_type": "text", "text": "Invented words."}),
               stored({"doc_id": None, "page_number": None, "chunk_type": None, "text": None, "text_original": None})]
    monkeypatch.setattr(settings, "VECTOR_NAME", "")
    lit, query = literature(monkeypatch, objects)
    for vector in ([0.1, 0.2], None):
        passages = lit.search("made-up words", vector)
        assert [p["doc_id"] for p in passages] == ["Made Up Journal 12"]
    by_vector, by_keyword = query.calls
    assert by_vector[1]["target_vector"] is None            # one vector in the collection: no name, as before
    # no filter and no property of a figure object: the query is the one it was
    assert set(by_vector[1]) == {"near_vector", "limit", "target_vector", "return_properties", "return_metadata"}
    assert set(by_keyword[1]) == {"query", "limit", "return_properties", "return_metadata"}
    assert by_vector[1]["return_properties"] == by_keyword[1]["return_properties"] == ["doc_id", "page_number", "chunk_type", "text", "text_original"]


PASSAGE_OBJECT = {"doc_id": "Made Up Journal 12", "page_number": 4, "chunk_type": "text", "text": "Invented words."}
# the collection's named vectors -> (the name the passage search gives, whether it could be told)
VECTORS = [((), None, True), (("default",), None, True), (("figure_record",), None, True),
           (("default", "figure_record"), "default", True), (("figure_record", "d3072"), "d3072", True),
           (("one", "two"), None, False), (("one", "two", "figure_record"), None, False)]


@pytest.mark.parametrize("vectors,name,told", VECTORS)
def test_with_no_name_set_the_passage_search_finds_the_passages_vector(monkeypatch, caplog, vectors, name, told):
    """The host's case on 2026-12-08: two named vectors in the collection and OXCART_VECTOR_NAME not set."""
    monkeypatch.setattr(settings, "VECTOR_NAME", "")
    monkeypatch.setattr(settings, "FIGURE_SEARCH_VECTOR", "figure_record")
    lit, query = literature(monkeypatch, [stored(PASSAGE_OBJECT)], vectors=vectors)
    with caplog.at_level("WARNING"):
        for _ in range(3):
            assert len(lit.search("made-up words", [0.1, 0.2])) == 1
    assert [kwargs["target_vector"] for _, kwargs in query.calls] == [name] * 3
    assert query.read == 1 and query.clients == 1           # the definition is read once for a client
    assert ("cannot be told" in caplog.text) is (not told)  # it says so, and guesses nothing
    # the rule is one rule: the service's and the eval's
    assert figures.passages_vector(vectors, "figure_record") == eval_stores.passages_vector(vectors) == (name, told)
    assert eval_stores.FIGURE_VECTOR == settings.FIGURE_SEARCH_VECTOR


def test_a_name_that_is_set_decides_and_nothing_is_read(monkeypatch):
    monkeypatch.setattr(settings, "VECTOR_NAME", "mine")
    lit, query = literature(monkeypatch, [stored(PASSAGE_OBJECT)], vectors=("default", "figure_record"))
    assert len(lit.search("made-up words", [0.1, 0.2])) == 1
    assert query.calls[0][1]["target_vector"] == "mine" and query.read == 0


def test_a_definition_that_cannot_be_read_names_nothing_and_fails_no_search(monkeypatch, caplog):
    monkeypatch.setattr(settings, "VECTOR_NAME", "")
    lit, query = literature(monkeypatch, [stored(PASSAGE_OBJECT)], unreadable=True)
    with caplog.at_level("WARNING"):
        assert len(lit.search("made-up words", [0.1, 0.2])) == len(lit.search("made-up words", [0.1, 0.2])) == 1
    assert [kwargs["target_vector"] for _, kwargs in query.calls] == [None, None]
    assert query.read == 1 and "could not be read (RuntimeError)" in caplog.text and "made-up refusal" not in caplog.text


def test_a_search_that_fails_reads_the_definition_again_with_its_next_client(monkeypatch):
    """A second vector added under a running process: the search that names none is refused, its client is
    retired, and the same question's second try reads the definition anew and names the passages' vector."""
    monkeypatch.setattr(settings, "VECTOR_NAME", "")
    monkeypatch.setattr(settings, "FIGURE_SEARCH_VECTOR", "figure_record")
    there = ["default"]
    lit, query = literature(monkeypatch, [stored(PASSAGE_OBJECT)], vectors=there)
    asked = query.near_vector

    def near_vector(**kwargs):                              # the store's own rule
        if len(there) > 1 and kwargs["target_vector"] is None:
            query.calls.append(("refused", kwargs))
            raise RuntimeError("several vectors and none named")
        return asked(**kwargs)

    monkeypatch.setattr(query, "near_vector", near_vector)
    assert len(lit.search("made-up words", [0.1, 0.2])) == 1
    there.append("figure_record")                           # the loader, while the service runs
    assert len(lit.search("made-up words", [0.1, 0.2])) == 1 and lit.state == "connected"
    assert [(what, kwargs["target_vector"]) for what, kwargs in query.calls] == [
        ("near_vector", None), ("refused", None), ("near_vector", "default")]
    assert query.clients == 2 and query.read == 2


def test_the_figure_search_asks_the_second_vector_with_the_floor(monkeypatch):
    monkeypatch.setattr(settings, "FIGURE_SEARCH_FLOOR", 0.5)
    monkeypatch.setattr(settings, "FIGURE_SEARCH_VECTOR", "figure_record")
    objects = [stored({"figure_id": D[0], "figure_doc": "An Invented Catalogue", "figure_page": 7}, distance=0.3),
               stored({"figure_id": None}, distance=0.31),
               stored({"figure_id": D[1], "figure_doc": "An Invented Catalogue", "figure_page": None}, distance=None)]
    lit, query = literature(monkeypatch, objects)
    assert lit.pictures([0.1, 0.2], 24) == [{"id": D[0], "doc_id": "An Invented Catalogue", "page": 7, "score": 0.7}]
    [(kind, asked)] = query.calls
    assert kind == "near_vector" and asked["target_vector"] == "figure_record" and asked["limit"] == 24
    assert asked["distance"] == 0.5 and asked["filters"] is not None
    assert asked["return_properties"] == ["figure_id", "figure_doc", "figure_page"]
    # a failure is Unavailable and retires nothing: the passages' client stays, and so does the literature's state
    state, generation = lit.state, lit._generation
    monkeypatch.setattr(query, "near_vector", lambda **kwargs: (_ for _ in ()).throw(RuntimeError("no such vector")))
    with pytest.raises(ask_service.Unavailable):
        lit.pictures([0.1, 0.2], 24)
    assert lit.state == state and lit._generation == generation and lit._client is not None


# --------------------------------------------------------------------------- the shipped list of same pictures, and the loader
def test_the_list_of_same_pictures():
    figures.shipped.cache_clear()
    figures.same.cache_clear()
    known, same = figures.shipped(), figures.same()
    lines = figures.SAME.read_text(encoding="utf-8").splitlines()
    assert len(lines) == len(same) > 0                                  # no line was skipped on reading
    groups = {}
    for d, first in same.items():
        assert d in known and first in known and first <= d
        assert same[first] == first                                     # a group's first is its own first
        assert known[d][:2] == known[first][:2]                         # the same pixels: the same size
        groups.setdefault(first, []).append(d)
    assert all(len(members) > 1 for members in groups.values())
    assert figures.picture(lines[0].split("\t")[0]) == lines[0].split("\t")[1]
    assert figures.picture("0" * 20) == "0" * 20                        # not in the list: its own picture


def test_the_loader_writes_the_names_this_service_reads():
    load = loader()
    assert (load.KIND_PROPERTY, load.KIND) == (figures.KIND_PROPERTY, figures.KIND)
    assert (load.ID_PROPERTY, load.DOC_PROPERTY, load.PAGE_PROPERTY, load.CLASS_PROPERTY) == (
        figures.ID_PROPERTY, figures.DOC_PROPERTY, figures.PAGE_PROPERTY, figures.CLASS_PROPERTY)
    assert load.VECTOR_NAME == settings.FIGURE_SEARCH_VECTOR == "figure_record"
    # no property of a figure object is a property the passage search reads
    assert not {load.KIND_PROPERTY, load.ID_PROPERTY, load.DOC_PROPERTY, load.PAGE_PROPERTY, load.CLASS_PROPERTY} & set(ask_service.PASSAGE_PROPERTIES)
    # an object's id comes from the figure's digest alone: the same on every load, another for another figure
    assert load.object_id(D[0]) == load.object_id(D[0]) != load.object_id(D[1])
    assert uuid.UUID(load.object_id(D[0])).version == 5
    # what an object holds: its kind and the picture's own facts, nothing else
    assert load.properties_of({"id": D[0], "doc": "An Invented Catalogue", "page": 7, "class": "A"}) == {
        "record_kind": "figure_record", "figure_id": D[0], "figure_doc": "An Invented Catalogue", "figure_page": 7, "figure_class": "A"}
    assert "figure_page" not in load.properties_of({"id": D[0], "doc": "An Invented Catalogue", "page": None, "class": "B"})


def test_the_loader_makes_the_index_kind_the_store_allows():
    """hfresh for the hosted cluster, whose plan allows no other; flat for a store on the machine; or the kind asked for."""
    load = loader()
    assert load.INDEX_KINDS == ("hfresh", "flat")
    assert load.index_for(None, local=False) == "hfresh" and load.index_for(None, local=True) == "flat"
    assert load.index_for("flat", local=False) == "flat" and load.index_for("hfresh", local=True) == "hfresh"

    class Definition:
        """A collection's definition that records what is added to it, in order."""
        def __init__(self):
            self.added = []

        def add_vector(self, vector_config):
            self.added.append(("vector", vector_config.name, vector_config.vectorIndexConfig.vector_index_type().value,
                               vector_config.vectorIndexConfig._to_dict()))

        def add_property(self, prop):
            self.added.append(("property", prop.name))

    for kind in load.INDEX_KINDS:
        coll = types.SimpleNamespace(config=Definition())
        load.add_to_definition(coll, ["record_kind", "figure_id"], True, kind)
        # the vector first, on the kind asked for, by cosine distance; for hfresh no compression is named: the store's own
        assert coll.config.added[0][:3] == ("vector", "figure_record", kind)
        assert coll.config.added[0][3]["distance"] == "cosine"
        assert kind != "hfresh" or not {"rq", "bq", "pq", "sq"} & set(coll.config.added[0][3])
        assert coll.config.added[1:] == [("property", "record_kind"), ("property", "figure_id")]
    coll = types.SimpleNamespace(config=Definition())
    load.add_to_definition(coll, ["figure_doc"], False, "hfresh")              # the vector is there: only what is missing
    assert coll.config.added == [("property", "figure_doc")]
    # the kind a collection's vector is on, as the collection holds it
    held = lambda kind: types.SimpleNamespace(config=types.SimpleNamespace(get=lambda: types.SimpleNamespace(vector_config={  # noqa: E731
        "default": None, "figure_record": types.SimpleNamespace(vector_index_config=types.SimpleNamespace(vector_index_type=lambda: kind))})))
    assert load.index_there(held("hfresh")) == "hfresh" and load.index_there(held("flat")) == "flat"
    assert load.index_there(types.SimpleNamespace(config=types.SimpleNamespace(get=lambda: types.SimpleNamespace(vector_config={"default": None})))) is None


def test_the_loader_refuses_a_folder_that_is_not_as_it_says(tmp_path):
    load = loader()

    def folder(lines, figures_said=None):
        (tmp_path / "figures.jsonl").write_text("\n".join(json.dumps(line) if isinstance(line, dict) else line for line in lines) + "\n", encoding="utf-8")
        (tmp_path / "vectors.f32.npy").write_bytes(b"not read here")
        files = {name: {"sha256": load.sha256(tmp_path / name)} for name in ("figures.jsonl", "vectors.f32.npy")}
        (tmp_path / "manifest.json").write_text(json.dumps({"figures": len(lines) if figures_said is None else figures_said, "files": files}))
        return load.read_figures(tmp_path, set(D[:5]))

    good = {"id": D[0], "doc": " An Invented Catalogue ", "page": 7, "class": "A"}
    rows, why = folder([good, {"id": D[1], "doc": "Another", "page": None, "class": "B"}])
    assert why == "" and rows == [{"id": D[0], "doc": "An Invented Catalogue", "page": 7, "class": "A"}, {"id": D[1], "doc": "Another", "page": None, "class": "B"}]
    for lines, said in (([good, good], None),                                        # a digest twice
                        ([{**good, "id": D[20]}], None),                             # not in the shipped list
                        ([{**good, "id": "ABC"}], None),
                        ([{**good, "class": "C"}], None),
                        ([{**good, "doc": "  "}], None),
                        ([{**good, "page": "7"}], None),
                        (["not json"], None),
                        ([good], 2)):                                                # fewer lines than the manifest says
        rows, why = folder(lines, said)
        assert rows == [] and why, lines
    folder([good])
    (tmp_path / "vectors.f32.npy").write_bytes(b"changed after the manifest was written")
    assert "sha256" in load.read_figures(tmp_path, set(D[:5]))[1]
    assert load.read_figures(tmp_path / "nowhere", set(D[:5])) == ([], "manifest.json cannot be read")


# --------------------------------------------------------------------------- on a real store holding both kinds
STORE = os.getenv("OXCART_TEST_WEAVIATE", "")


@pytest.mark.skipif(not re.fullmatch(r"[\w.-]+:\d+:\d+", STORE), reason="needs a Weaviate on this machine: OXCART_TEST_WEAVIATE=host:port:grpc")
@pytest.mark.parametrize("index", ["flat", "hfresh"])      # the figures' vector on each index kind the loader makes
def test_on_a_store_holding_both_kinds_no_passage_search_returns_a_figure(monkeypatch, index):
    import random

    import weaviate
    from weaviate.classes.init import Auth
    from weaviate.classes.query import Filter

    load = loader()
    host, port, grpc = STORE.split(":")
    key = os.getenv("WEAVIATE_API_KEY", "")
    name = f"OxcartFigureTest{uuid.uuid4().hex[:8]}"
    rng = random.Random(7)

    def vec():
        v = [rng.gauss(0, 1) for _ in range(48)]
        n = sum(x * x for x in v) ** 0.5
        return [x / n for x in v]

    client = weaviate.connect_to_local(host=host, port=int(port), grpc_port=int(grpc), auth_credentials=Auth.api_key(key) if key else None)
    try:
        # a collection as the passages' one is made (scripts/load_cluster.py): searchable text, one vector named "default"
        text = {"dataType": ["text"], "indexSearchable": True, "indexFilterable": True, "tokenization": "word"}
        definition = {"class": name,
                      "properties": [{"name": n, **text} for n in ("chunk_type", "text", "text_original", "doc_id")]
                                    + [{"name": "page_number", "dataType": ["int"], "indexFilterable": True}],
                      "invertedIndexConfig": {"bm25": {"b": 0.75, "k1": 1.2}, "stopwords": {"preset": "en"}}}
        try:        # the hosted collection's index type, where this server has it
            client.collections.create_from_dict({**definition, "vectorConfig": {"default": {"vectorizer": {"none": {}}, "vectorIndexType": "hfresh"}}})
        except Exception:
            client.collections.create_from_dict({**definition, "vectorConfig": {"default": {"vectorizer": {"none": {}}}}})
        coll = client.collections.get(name)
        passages = [vec() for _ in range(300)]
        with coll.batch.fixed_size(batch_size=100) as batch:
            for i, v in enumerate(passages):
                batch.add_object(properties={"doc_id": f"Invented Album {i % 5}", "page_number": i, "chunk_type": "text",
                                             "text": f"invented passage {i} about a volcano", "text_original": f"invented passage {i} about a volcano"},
                                 vector={"default": v})
        assert load.counts(coll) == (300, 0)

        monkeypatch.setattr(config, "OXCART_COLLECTION", name)
        monkeypatch.setattr(config, "WEAVIATE_HOST", host)
        monkeypatch.setattr(config, "WEAVIATE_HTTP_PORT", int(port))
        monkeypatch.setattr(config, "WEAVIATE_GRPC_PORT", int(grpc))
        monkeypatch.setattr(config, "WEAVIATE_API_KEY", key or None)
        monkeypatch.setattr(settings, "WEAVIATE_URL", "")
        monkeypatch.setattr(settings, "FIGURE_SEARCH_VECTOR", load.VECTOR_NAME)
        # a service that is running before the load, with no vector's name set: one vector, no name needed
        monkeypatch.setattr(settings, "VECTOR_NAME", "")
        running = ask_service.Literature()
        assert len(running.search("anything", passages[0], limit=1000)) == 300
        assert eval_stores.passages_vector(list(coll.config.get().vector_config)) == (None, True)

        # the loader's own steps: the collection is added to, not made again; then the figure objects
        names, vector = load.missing(coll)
        assert len(names) == 5 and vector
        load.add_to_definition(coll, names, vector, index)
        assert load.missing(coll) == ([], False) and load.counts(coll) == (300, 0)
        assert load.index_there(coll) == index
        rows = [{"id": f"{i:020x}", "doc": f"Invented Album {i % 5}", "page": i, "class": "A" if i % 2 else "B"} for i in range(120)]
        with coll.batch.fixed_size(batch_size=100) as batch:
            for i, row in enumerate(rows):
                # a figure's vector is a passage's own vector: were it in the passages' index, it would come back first
                batch.add_object(properties=load.properties_of(row), uuid=load.object_id(row["id"]), vector={load.VECTOR_NAME: passages[i]})
        assert not coll.batch.failed_objects and load.counts(coll) == (420, 120)        # passages = the difference: 300
        assert eval_stores.passages(coll) == 300                                        # what the eval records
        assert eval_stores.passages_vector(list(coll.config.get().vector_config)) == ("default", True)

        # the store refuses a vector search of two named vectors that names none ...
        with pytest.raises(Exception, match="(?i)target vector|multiple vectors"):
            coll.query.near_vector(near_vector=passages[0], limit=1)
        # ... so the service that was running, which named none, finds the passages' vector within one question
        try:
            found = running.search("anything", passages[7], limit=1000)
            assert len(found) == 300 and found[0]["page"] == 7 and running.state == "connected"
        finally:
            running.close()

        # a service started after the load: with no name set (the host's case on 2026-12-08), then with the name
        for named in ("", "default"):
            monkeypatch.setattr(settings, "VECTOR_NAME", named)
            started = ask_service.Literature()
            try:
                for i in (0, 119):
                    found = started.search("anything", passages[i], limit=1000)
                    assert len(found) == 300 and all(p["doc_id"] and p["text"] for p in found), named
                    assert found[0]["page"] == i and found[0]["score"] == pytest.approx(1.0, abs=1e-3)
            finally:
                started.close()

        monkeypatch.setattr(settings, "VECTOR_NAME", "")
        lit = ask_service.Literature()
        try:
            # by vector: every object the passages' vector can return, asked with vectors that figures hold too
            for i in (0, 7, 119):
                found = lit.search("anything", passages[i], limit=1000)
                assert len(found) == 300 and all(p["doc_id"] and p["text"] for p in found)
                assert found[0]["page"] == i and found[0]["score"] == pytest.approx(1.0, abs=1e-3)
            # by keyword: words of a figure's document, its kind, its class, a digest, and a word every passage has
            for words, expected in (("Invented Album", 300), ("volcano", 300), ("figure_record", 0), ("record_kind", 0),
                                    (rows[3]["id"], 0), ("A", 0), ("B", 0)):
                found = lit.search(words, None, limit=1000)
                assert len(found) == expected and all(p["doc_id"] and p["text"] for p in found), words
            # the figure search returns figures only, and holds its floor
            monkeypatch.setattr(settings, "FIGURE_SEARCH_FLOOR", 0.0)
            hits = lit.pictures(passages[5], 500)
            alike = [sum(a * b for a, b in zip(passages[5], passages[i])) for i in range(120)]
            over = sum(1 for s in alike if s >= 0)
            assert over < 120                                                  # a floor of 0 is a floor still
            # a flat index is exact: every figure over the floor. An hfresh index is approximate: none that is not
            assert len(hits) == over if index == "flat" else 0 < len(hits) <= over
            assert {h["id"] for h in hits} <= {row["id"] for row in rows} and all(h["score"] >= 0 for h in hits)
            assert hits[0] == {"id": rows[5]["id"], "doc_id": rows[5]["doc"], "page": 5, "score": pytest.approx(1.0, abs=1e-3)}
            monkeypatch.setattr(settings, "FIGURE_SEARCH_FLOOR", 0.9)
            assert [h["id"] for h in lit.pictures(passages[5], 500)] == [rows[5]["id"]]
        finally:
            lit.close()

        # undone by ids: the passages are all there again; what was added to the definition stays
        ids = [load.object_id(row["id"]) for row in rows]
        assert coll.data.delete_many(where=Filter.by_id().contains_any(ids)).successful == 120
        assert load.counts(coll) == (300, 0) and load.missing(coll) == ([], False)
    finally:
        try:
            client.collections.delete(name)
        finally:
            client.close()
