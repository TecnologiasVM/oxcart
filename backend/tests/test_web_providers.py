"""Perplexity's Search API in the web inside the answer, and the rules both search services now share: the
request and what each of its statuses means, the queries ("Costa Rica" in each, the rewriting step's keywords,
the rule when there are none), the gate's Costa Rica and its words of stamps, the pages kept (read as plain
text, once each, two a site, the trusted sites first), which service is asked first and when the other one is,
and a deep question with both. Fake transports and fake services: no network, no key. Every text, every site and
every key here is made up."""

import json
import os
import subprocess
import sys
from pathlib import Path

import httpx
import pytest

from app import answer_model, deep, settings, web_search
from app.web_search import PerplexityClient, WebSearch, address_key, flatten, keep, queries_for, with_costa_rica, words_that_matter

from test_ask import Fakes, fakes, make_client, session_of  # noqa: F401  (fakes and make_client are fixtures)
from test_chat import all_lines_of, ask, claude, lines_of, response, text_block
from test_deep import (PLAN, QUERIES, ask_deep, deep_client, deep_on, deep_service, page)  # noqa: F401  (fixtures)
from test_deep import QUESTION as DEEP_QUESTION
from test_web_search import (NONE_DROPPED, PAGE_TEXT, PAID, PERPLEXITY, QUESTION, SECOND, SITES, Clock,  # noqa: F401
                             logged, rewritten, searching, served, service, web_client, web_on)

QUESTION_ES = "¿Cuál fue la tarifa inventada de una carta en 1934?"
TEXT = "The postal rate of a letter in Costa Rica in 1934, as a made-up society lists it."
P_TEXT = "Made-up snippet: a list of the postal rates of Costa Rica, with the rate of a letter in 1934."
P_RESULTS = [   # as PerplexityClient gives them: the first of a listing site, then the specialist page Tavily also returns
    {"title": "A made-up list of rates", "url": "https://lists.example/rates-1934", "content": P_TEXT},
    {"title": "The made-up rates", "url": "https://society.example/rates/", "content": PAGE_TEXT},
]
SNIPPETS = [{"title": r["title"], "url": r["url"], "snippet": r["content"], "date": "2025-01-01"} for r in P_RESULTS]
LEFT_OUT = ["ebay.com", "video.example"]
WORDS = words_that_matter(QUESTION)


class FakePerplexity:
    """Stands where web_search.PerplexityClient does: what a request gives, and what was asked."""

    def __init__(self):
        self.give = ("ok", P_RESULTS, 1)
        self.calls = []

    def search(self, key, queries, max_results, tokens_per_page, leave_out, timeout):
        self.calls.append({"key": key, "queries": list(queries), "max_results": max_results, "tokens": tokens_per_page,
                           "leave_out": list(leave_out), "timeout": timeout})
        return self.give


@pytest.fixture
def perplexity_on(monkeypatch):
    monkeypatch.setattr(settings, "PERPLEXITY_API_KEY", PERPLEXITY)


@pytest.fixture
def perplexity():
    return FakePerplexity()


def both(service, perplexity, clock=None):
    return WebSearch(client=service, now=clock or Clock(), sites=SITES, perplexity=perplexity)


def perplexity_served(status=200, body=None, seen=None, error=None):
    def handler(request):
        if seen is not None:
            seen.append(request)
        if error is not None:
            raise error("made up", request=request)
        return httpx.Response(status, json=body if body is not None else {"id": "made-up", "results": SNIPPETS})
    return PerplexityClient(transport=httpx.MockTransport(handler))


# ---------------------------------------------------------------- the settings
BACKEND = Path(__file__).resolve().parents[1]
SET_HERE = ("PERPLEXITY_API_KEY", "TAVILY_PAID_API_KEY", "TAVILY_API_KEY", "ASK_WEB", "WEB_BOX", "WEB_QUICK_FIRST",
            "WEB_QUERY_SUFFIX", "ASK_LIMIT_GLOBAL_PER_DAY", "PERPLEXITY_REQUESTS_PER_DAY", "WEB_MAX_RESULTS",
            "WEB_TAVILY_PREFER_SITES", "OXCART_ENV_FILE")


def settings_with(tmp_path, **env):
    """The web's settings as a new process reads them from this environment (a setting is read once, at import)."""
    empty = tmp_path / "no-env-file"
    empty.write_text("", encoding="utf-8")
    run_env = {k: v for k, v in os.environ.items() if k not in SET_HERE}
    run_env.update(env, OXCART_ENV_FILE=str(empty), PYTHONPATH=os.pathsep.join([str(BACKEND), str(BACKEND.parent)]))
    code = ("import json; from app import settings as s; print(json.dumps([s.ASK_WEB, s.WEB_IN_ANSWER, s.WEB_QUICK_FIRST, "
            "s.PERPLEXITY_REQUESTS_PER_DAY, s.WEB_QUERY_SUFFIX_SET, s.WEB_MAX_RESULTS, s.WEB_TAVILY_PREFER_SITES]))")
    done = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=run_env, capture_output=True, text=True, timeout=120)
    assert done.returncode == 0, done.stderr[-2000:]
    return json.loads(done.stdout.strip().splitlines()[-1])


def test_perplexitys_key_alone_turns_the_web_on_and_the_settings_are_read_from_the_environment(tmp_path):
    assert settings_with(tmp_path)[:2] == [False, False]
    assert settings_with(tmp_path, PERPLEXITY_API_KEY="made-up-perplexity-key") == [True, True, "perplexity", 2000, False, 5, True]
    assert settings_with(tmp_path, TAVILY_API_KEY="made-up-second-key", WEB_QUICK_FIRST="Tavily", WEB_QUERY_SUFFIX="",
                         WEB_MAX_RESULTS="8", WEB_TAVILY_PREFER_SITES="off", ASK_LIMIT_GLOBAL_PER_DAY="300") == [
        True, True, "tavily", 300, True, 8, False]
    assert settings_with(tmp_path, PERPLEXITY_API_KEY="made-up-perplexity-key", PERPLEXITY_REQUESTS_PER_DAY="50")[3] == 50


def test_the_defaults_of_the_web_search():
    assert settings.PERPLEXITY_API_KEY == "" and settings.PERPLEXITY_SEARCH_URL == "https://api.perplexity.ai/search"
    assert settings.WEB_QUICK_FIRST == "perplexity"
    assert (settings.PERPLEXITY_TIMEOUT_SECONDS, settings.PERPLEXITY_TOKENS_PER_PAGE, settings.PERPLEXITY_DEEP_TOKENS_PER_PAGE) == (4, 650, 2000)
    assert (settings.PERPLEXITY_FETCH_RESULTS, settings.TAVILY_FETCH_RESULTS) == (20, 10)
    assert (settings.WEB_PER_SITE, settings.WEB_FALLBACK_MIN_SECONDS, settings.WEB_MAX_RESULTS, settings.WEB_QUERY_CHARS) == (2, 3, 5, 160)
    assert (settings.WEB_QUERY_SUFFIX_ES, settings.WEB_QUERY_SUFFIX_EN) == ("Costa Rica filatelia sellos", "Costa Rica stamps philately")
    assert settings.WEB_TAVILY_PREFER_SITES and not settings.WEB_QUERY_SUFFIX_SET
    # the day's guard of Perplexity's requests is the service's own cap of questions a day: a question makes one
    # request at most, so it holds only when requests outrun questions
    assert settings.PERPLEXITY_REQUESTS_PER_DAY == settings.ASK_LIMIT_GLOBAL_PER_DAY
    # the template names the new key, empty
    template = (BACKEND.parent / ".env.example").read_text(encoding="utf-8").splitlines()
    assert "PERPLEXITY_API_KEY=" in template


# ---------------------------------------------------------------- the request to Perplexity
def test_a_quick_question_is_one_request_of_two_queries_its_own_language_first_and_nothing_of_a_visitor(web_on, perplexity_on, service):
    seen = []
    web = WebSearch(client=service, now=Clock(), sites=SITES, perplexity=perplexity_served(seen=seen))
    found = web.find(QUESTION_ES, QUESTION, lang="es")
    assert len(seen) == 1 and seen[0].method == "POST" and str(seen[0].url) == "https://api.perplexity.ai/search"
    assert seen[0].headers["authorization"] == f"Bearer {PERPLEXITY}"
    assert json.loads(seen[0].content) == {
        "query": [f"{QUESTION_ES} Costa Rica filatelia sellos", f"{QUESTION} Costa Rica stamps philately"],
        "max_results": 20, "max_tokens_per_page": 650, "search_type": "web",
        "search_domain_filter": ["-ebay.com", "-video.example"]}          # sites to leave out only: no country, no language
    assert set(seen[0].headers) <= {"host", "accept", "accept-encoding", "connection", "user-agent", "authorization",
                                    "content-length", "content-type"}
    assert service.calls == []                                          # Tavily is not asked when Perplexity answered
    assert [p["host"] for p in found["results"]] == ["society.example", "lists.example"]     # the specialist site first


def test_a_deep_questions_request_has_up_to_five_queries_and_the_longer_pages_marked_opened(web_on, perplexity_on, service, monkeypatch):
    monkeypatch.setattr(settings, "WEB_READ_CHARS", 60)
    monkeypatch.setattr(settings, "DEEP_PAGE_CHARS", 300)
    long = {"title": "Rates", "url": "https://society.example/long", "snippet": TEXT + " More of the made-up page." * 20}
    seen = []
    web = WebSearch(client=service, now=Clock(), sites=SITES, perplexity=perplexity_served(body={"results": [long]}, seen=seen))
    queries = [f"made-up query {n} Costa Rica" for n in range(7)]
    got = web.search_perplexity_deep(queries, WORDS, 8.0)
    body = json.loads(seen[0].content)
    assert body["query"] == queries[:5] and (body["max_results"], body["max_tokens_per_page"]) == (20, 2000)
    assert body["search_type"] == "web" and body["search_domain_filter"] == ["-ebay.com", "-video.example"]
    assert 60 < len(got["results"][0]["text"]) <= 300 and got["results"][0]["opened"]      # the size of a page opened whole
    assert (got["note"]["provider"], got["note"]["search"], got["note"]["requests"], got["note"]["credits"]) == ("perplexity", "perplexity", 1, 0)
    # a quick question keeps what it keeps of any page, and opens nothing
    quick = web.find(QUESTION)["results"][0]
    assert len(quick["text"]) <= 60 and "opened" not in quick


def test_the_sites_to_leave_out_are_two_hundred_at_most_and_none_is_sent_without_them():
    seen = []
    perplexity_served(seen=seen).search(PERPLEXITY, ["q"], 20, 650, [f"s{n}.example" for n in range(250)], 4.0)
    sent = json.loads(seen[0].content)["search_domain_filter"]
    assert len(sent) == 200 and all(entry.startswith("-") for entry in sent)
    perplexity_served(seen=seen).search(PERPLEXITY, ["q"], 20, 650, [], 4.0)
    assert "search_domain_filter" not in json.loads(seen[1].content)


@pytest.mark.parametrize("status,state", [(401, "refused"), (402, "refused"), (403, "refused"), (429, "rate_limited"),
                                          (500, "failed"), (503, "failed"), (400, "failed")])
def test_what_perplexity_refuses_and_what_fails_none_of_it_billed(status, state):
    body = {"error": {"message": "a message that names made-up-perplexity-key"}}
    assert perplexity_served(status, body).search(PERPLEXITY, ["q"], 20, 650, [], 4.0) == (state, [], 0)


def test_a_late_request_may_have_been_billed_and_one_that_never_left_was_not():
    assert perplexity_served(error=httpx.ReadTimeout).search(PERPLEXITY, ["q"], 20, 650, [], 4.0) == ("timeout", [], 1)
    assert perplexity_served(error=httpx.ConnectError).search(PERPLEXITY, ["q"], 20, 650, [], 4.0) == ("failed", [], 0)
    assert perplexity_served(body={"answer": "no list"}).search(PERPLEXITY, ["q"], 20, 650, [], 4.0) == ("failed", [], 1)
    assert perplexity_served(body={"results": []}).search(PERPLEXITY, ["q"], 20, 650, [], 4.0) == ("ok", [], 1)


def test_a_result_takes_the_shape_of_a_tavily_result_and_one_without_an_address_or_a_text_is_unusable():
    body = {"results": [{"title": "T", "url": "https://society.example/a", "snippet": "S", "date": "2025-01-01", "last_updated": "2025-02-01"},
                        {"title": "No address", "snippet": TEXT}, {"title": "No text", "url": "https://society.example/b"},
                        "not a result"]}
    state, results, requests = perplexity_served(body=body).search(PERPLEXITY, ["q"], 20, 650, [], 4.0)
    assert (state, requests) == ("ok", 1)
    assert results[:3] == [{"url": "https://society.example/a", "title": "T", "content": "S"},
                           {"url": None, "title": "No address", "content": TEXT},
                           {"url": "https://society.example/b", "title": "No text", "content": None}]
    assert keep(results, WORDS, SITES) == ([], {**NONE_DROPPED, "unusable": 3, "gate": 1})


# ---------------------------------------------------------------- the queries
@pytest.mark.parametrize("query", ["sellos tiburones Costa Rica", "COSTA RICA sellos", "costa rica sellos", "Cósta Ríca sellos",
                                   "CostaRica sellos", "costa-rica sellos", "Costa-Rica sellos", "Costa  Rica sellos",
                                   "Costa Rican stamps"])
def test_a_query_that_names_costa_rica_in_any_of_its_forms_is_sent_as_written(query):
    assert with_costa_rica(query) == " ".join(query.split())


def test_costa_rica_is_added_to_a_query_without_it_and_a_query_is_cut_to_its_length():
    assert with_costa_rica("sellos tiburones Isla del Coco") == "sellos tiburones Isla del Coco Costa Rica"
    assert with_costa_rica("sellos costarricenses 1936") == "sellos costarricenses 1936 Costa Rica"   # the adjective is not the name
    assert with_costa_rica("  a   query\nwith  spaces ") == "a query with spaces Costa Rica"
    sent = with_costa_rica("stamps " * 40)
    assert len(sent) <= 160 and sent.endswith(" Costa Rica") and sent.count("Costa Rica") == 1
    assert with_costa_rica("x" * 155 + " Costa Rica") == "x" * 149 + " Costa Rica"       # the name past the cut is added again
    assert with_costa_rica("Costa Rica " + "x" * 200) == ("Costa Rica " + "x" * 200)[:160]
    assert with_costa_rica("") == "" and with_costa_rica(None) == ""


def test_the_queries_are_the_rewriting_steps_keywords_in_the_questions_language_first():
    written = {"es": "tarifa carta 1934 sellos Costa Rica", "en": "letter rate 1934 stamps"}
    assert queries_for(QUESTION, "en", QUESTION_ES, written) == [
        {"query": "letter rate 1934 stamps Costa Rica", "language": "en"},
        {"query": "tarifa carta 1934 sellos Costa Rica", "language": "es"}]
    assert [q["language"] for q in queries_for(QUESTION_ES, "es", QUESTION, written)] == ["es", "en"]
    # two queries that are the same are one
    assert queries_for(QUESTION, "en", None, {"es": "Costa Rica 1934", "en": "costa rica 1934"}) == [
        {"query": "costa rica 1934", "language": "en"}]


def test_without_keywords_the_queries_are_built_by_rule_with_the_fixed_words_of_their_language(monkeypatch):
    by_rule = [{"query": f"{QUESTION} Costa Rica stamps philately", "language": "en"},
               {"query": f"{QUESTION_ES} Costa Rica filatelia sellos", "language": "es"}]
    assert queries_for(QUESTION, "en", QUESTION_ES) == by_rule
    assert queries_for(QUESTION_ES, "es", QUESTION) == by_rule[::-1]
    # a language without keywords has its query by rule; what is not a text is no keyword
    assert queries_for(QUESTION, "en", QUESTION_ES, {"es": "", "en": "letter rate 1934"}) == [
        {"query": "letter rate 1934 Costa Rica", "language": "en"}, by_rule[1]]
    assert queries_for(QUESTION, "en", QUESTION_ES, {"es": 5, "en": None}) == by_rule
    assert queries_for(QUESTION, "en", QUESTION_ES, "keywords") == by_rule
    # without the question's other-language text: one query
    assert queries_for(QUESTION, "en") == by_rule[:1]
    # a long question is cut so that the fixed words stay
    sent = queries_for("rate " * 60, "en")[0]["query"]
    assert len(sent) <= 160 and sent.endswith(" Costa Rica stamps philately")
    # WEB_QUERY_SUFFIX, when it is set, stands for the words of both languages (the setting of before)
    monkeypatch.setattr(settings, "WEB_QUERY_SUFFIX_SET", True)
    monkeypatch.setattr(settings, "WEB_QUERY_SUFFIX", "philately")
    assert queries_for(QUESTION, "en", QUESTION_ES) == [{"query": f"{QUESTION} philately Costa Rica", "language": "en"},
                                                        {"query": f"{QUESTION_ES} philately Costa Rica", "language": "es"}]


def test_the_plans_web_queries_have_costa_rica_in_each_too():
    data = {**PLAN, "web_queries": [{"query": "made-up issue 1934 sharks", "language": "en"},
                                    {"query": "emisión inventada 1934 CostaRica", "language": "es"}]}
    assert deep.read_plan(data)["web_queries"] == [{"query": "made-up issue 1934 sharks Costa Rica", "language": "en"},
                                                   {"query": "emisión inventada 1934 CostaRica", "language": "es"}]


# ---------------------------------------------------------------- the gate
def gate(text, title=""):
    pages, _ = keep([{"title": title, "url": "https://a.example/p", "content": text}], WORDS, SITES)
    return bool(pages)


@pytest.mark.parametrize("text", ["The postal rate of 1934 in Costa Rica.", "The postal rate of 1934 in COSTA RICA.",
                                  "La tarifa postal de 1934 en Cósta Ríca.", "The postal rate of 1934 in CostaRica.",
                                  "The postal rate of 1934 in Costa-Rica.", "The postal rate of 1934 in costa-rica.",
                                  "La tarifa postal costarricense de 1934.", "Los sellos COSTARRICENSES de 1934.",
                                  "Costa Rican stamps of 1934."])
def test_a_page_passes_the_gates_costa_rica_in_each_of_its_forms(text):
    assert gate(text)


@pytest.mark.parametrize("text", ["The postal rate of 1934 in Puerto Rico.",                       # another country
                                  "Stamps of the Cocos (Keeling) Islands, 1934.",                  # the other Cocos islands
                                  "The sharks of Cocos Island, Costa Rica, seen in 1934.",         # no word of stamps
                                  "Costa Rica, 1934: write to us by correo electrónico.",          # "correo" is not one
                                  "A rich coast: the postal rates of 1934."])                      # no name of the country
def test_a_page_without_costa_rica_or_without_a_word_of_stamps_is_dropped_by_the_gate(text):
    assert keep([{"title": "", "url": "https://a.example/p", "content": text}], WORDS, SITES) == ([], {**NONE_DROPPED, "gate": 1})


def test_the_pages_own_title_counts_for_the_gate_and_its_host_does_not():
    assert gate("A list of the rates of 1934.", title="StampData: Costa Rica")
    assert gate("Costa Rica, the rates of 1934, from StampData.")               # "StampData" is a word of stamps
    pages, dropped = keep([{"title": "", "url": "https://costa-rica-stamps.example/p", "content": "The rates of 1934."}], WORDS, SITES)
    assert pages == [] and dropped["gate"] == 1


# ---------------------------------------------------------------- the pages kept
def test_a_text_with_markup_is_read_as_plain_text_before_anything_is_done_with_it():
    assert flatten("<table><tr><th>Year</th><th>Rate</th></tr><tr><td>1934</td><td>5 c</td></tr></table>") == "Year | Rate |\n1934 | 5 c |"
    assert flatten("Sellos &amp; matasellos de Costa&nbsp;Rica<br>1934 <!-- a note --> <b>postal</b>") == \
        "Sellos & matasellos de Costa Rica\n1934 postal"
    assert flatten("  plain   text\n\n\n  again ") == "plain text\nagain" and flatten(None) == ""
    # the stored text is the plain one: the writer quotes it and both checks compare with it
    raw = [{"title": "<b>Rates</b> &amp; more", "url": "https://society.example/t",
            "content": "<p>The postal rate of 1934 in Costa Rica.</p><p>5 c</p>"}]
    pages, _ = keep(raw, WORDS, SITES)
    assert pages[0]["text"] == "The postal rate of 1934 in Costa Rica.\n5 c" and pages[0]["title"] == "Rates & more"


def test_the_same_page_under_another_form_of_its_address_is_kept_once_the_first_one():
    assert address_key("https://WWW.Society.example/rates/#top") == address_key("https://society.example/rates") == "society.example/rates"
    assert address_key("https://society.example/rates?page=2") != address_key("https://society.example/rates")
    raw = [{"title": title, "url": url, "content": TEXT} for title, url in (
        ("First", "https://society.example/rates"), ("Second", "https://www.society.example/rates/"),
        ("Third", "https://SOCIETY.example/rates#top"), ("Plain", "http://plain.example/rates"),
        ("Another page", "https://society.example/rates?page=2"))]
    pages, dropped = keep(raw, WORDS, SITES)
    assert [p["title"] for p in pages] == ["First", "Another page"]
    assert dropped == {**NONE_DROPPED, "repeated": 2, "unusable": 1}           # an http address is not rewritten


def test_two_pages_of_a_site_are_kept_at_most_and_the_trusted_sites_come_first_in_the_order_returned(monkeypatch):
    monkeypatch.setattr(settings, "WEB_MAX_RESULTS", 10)
    urls = ["https://blog.example/1", "https://es.lists.example/1", "https://society.example/1", "https://www.blog.example/2",
            "https://society.example/2", "https://lists.example/2", "https://blog.example/3", "https://www.society.example/3",
            "https://lists.example/3"]
    raw = [{"title": url, "url": url, "content": TEXT} for url in urls]
    pages, dropped = keep(raw, WORDS, SITES)
    assert [p["url"] for p in pages] == ["https://society.example/1", "https://society.example/2", "https://es.lists.example/1",
                                         "https://lists.example/2", "https://blog.example/1", "https://www.blog.example/2"]
    assert dropped == {**NONE_DROPPED, "per_site": 3}
    assert (SITES.site_of("es.lists.example"), SITES.site_of("www.blog.example")) == ("lists.example", "blog.example")
    monkeypatch.setattr(settings, "WEB_MAX_RESULTS", 3)
    assert [p["url"] for p in keep(raw, WORDS, SITES)[0]] == urls[2:3] + urls[4:5] + urls[1:2]


def test_the_sites_file_names_the_two_marketplaces_and_leaves_out_perplexitys_own_site():
    sites = web_search.SITES
    assert sites.tier_of("www.todocoleccion.net") == "market" and sites.tier_of("filateliakevorkian.com") == "market"
    assert sites.tier_of("perplexity.ai") == "excluded" and "perplexity.ai" in sites.left_out()
    assert len(sites.left_out()) <= web_search.PERPLEXITY_MAX_FILTER and 0 < len(sites.preferred()) <= 300
    assert {sites.tier_of(domain) for domain in sites.preferred()} == {"specialist", "listing"}


def test_tavily_is_told_to_prefer_the_trusted_sites_without_leaving_out_the_rest_and_a_setting_turns_it_off(web_on, service, monkeypatch):
    seen = []
    served(seen=seen).search(PAID, "q", "advanced", ["ebay.com"], 6.0, ["society.example", "lists.example"])
    body = json.loads(seen[0].content)
    assert (body["include_domains"], body["include_domains_mode"], body["exclude_domains"]) == (
        ["society.example", "lists.example"], "prefer", ["ebay.com"])
    served(seen=seen).search(PAID, "q", "advanced", [], 6.0, [f"s{n}.example" for n in range(350)])
    assert len(json.loads(seen[1].content)["include_domains"]) == 300
    served(seen=seen).search(PAID, "q", "advanced", [], 6.0)
    assert "include_domains" not in json.loads(seen[2].content) and "include_domains_mode" not in json.loads(seen[2].content)
    searching(service).find(QUESTION)
    assert service.calls[-1]["prefer"] == ["society.example", "lists.example"]
    monkeypatch.setattr(settings, "WEB_TAVILY_PREFER_SITES", False)
    searching(service).find(QUESTION)
    assert service.calls[-1]["prefer"] is None


# ---------------------------------------------------------------- which service, and when the other one
def test_perplexity_is_asked_first_and_its_note_says_what_it_did(web_on, perplexity_on, service, perplexity):
    web = both(service, perplexity)
    found = web.find(QUESTION, QUESTION_ES)
    assert perplexity.calls == [{"key": PERPLEXITY, "queries": [f"{QUESTION} Costa Rica stamps philately", f"{QUESTION_ES} Costa Rica filatelia sellos"],
                                 "max_results": 20, "tokens": 650, "leave_out": LEFT_OUT, "timeout": 4.0}]
    assert service.calls == [] and web.perplexity_day.used == 1
    note = found["note"]
    assert {k: note[k] for k in ("search", "provider", "why", "returned", "read", "dropped", "credits", "requests")} == {
        "search": "perplexity", "provider": "perplexity", "why": None, "returned": 2, "read": 2, "dropped": NONE_DROPPED,
        "credits": 0, "requests": 1}
    assert "fallback_from" not in note and "fallback_why" not in note


@pytest.mark.parametrize("given,why", [(("refused", [], 0), "refused"), (("rate_limited", [], 0), "rate_limited"),
                                       (("failed", [], 0), "failed"), (("failed", [], 1), "failed"), (("timeout", [], 1), "timeout")])
def test_when_perplexity_cannot_search_tavily_searches_the_questions_own_query_and_the_note_says_why(web_on, perplexity_on, service, perplexity, given, why):
    perplexity.give = given
    web = both(service, perplexity)
    found = web.find(QUESTION, QUESTION_ES)
    assert [(c["key"], c["query"]) for c in service.calls] == [(PAID, f"{QUESTION} Costa Rica stamps philately")]
    note = found["note"]
    assert (note["provider"], note["search"], note["fallback_from"], note["fallback_why"]) == ("tavily", "advanced", "perplexity", why)
    assert (note["credits"], note["requests"]) == (2, given[2]) and [p["host"] for p in found["results"]] == ["society.example"]
    assert web.perplexity_day.used == given[2]                      # a request the service does not bill is not counted


def test_a_refused_perplexity_key_is_not_asked_for_an_hour_and_too_many_requests_is_not_paused(web_on, perplexity_on, service, perplexity):
    clock = Clock()
    web = both(service, perplexity, clock)
    perplexity.give = ("refused", [], 0)
    _, records = logged(lambda: web.find(QUESTION))
    perplexity.give = ("ok", P_RESULTS, 1)                          # the balance was topped up; the hour is not over
    clock.t += settings.WEB_REFUSED_PAUSE_SECONDS - 1
    assert web.find(QUESTION)["note"]["fallback_why"] == "refused" and len(perplexity.calls) == 1
    clock.t += 2
    assert web.find(QUESTION)["note"]["provider"] == "perplexity" and len(perplexity.calls) == 2
    perplexity.give = ("rate_limited", [], 0)
    assert web.find(QUESTION)["note"]["fallback_why"] == "rate_limited"
    perplexity.give = ("ok", P_RESULTS, 1)
    assert web.find(QUESTION)["note"]["provider"] == "perplexity"
    # the log names the key's service, and no key and no query
    assert any("the perplexity key is not asked" in record for record in records)
    assert not any(PERPLEXITY in record or "1934" in record for record in records)


def test_past_its_days_requests_perplexity_gives_way_and_the_next_day_it_searches_again(web_on, perplexity_on, service, perplexity, monkeypatch):
    monkeypatch.setattr(settings, "PERPLEXITY_REQUESTS_PER_DAY", 2)
    clock = Clock()
    web = both(service, perplexity, clock)
    assert [web.find(QUESTION)["note"]["provider"] for _ in range(3)] == ["perplexity", "perplexity", "tavily"]
    assert web.find(QUESTION)["note"]["fallback_why"] == "not_allowed" and len(perplexity.calls) == 2
    clock.t += 86400
    assert web.find(QUESTION)["note"]["provider"] == "perplexity"


@pytest.mark.parametrize("given", [("failed", [], 0), ("timeout", [], 1)])
def test_after_an_error_with_too_little_time_left_the_next_service_is_not_asked(web_on, perplexity_on, service, perplexity, monkeypatch, given):
    monkeypatch.setattr(settings, "WEB_FALLBACK_MIN_SECONDS", settings.WEB_ANSWER_SEARCH_TIMEOUT_SECONDS + 1)
    perplexity.give = given
    found = both(service, perplexity).find(QUESTION)
    assert service.calls == [] and (found["note"]["why"], found["note"]["provider"], found["note"]["requests"]) == (given[0], "perplexity", given[2])
    assert "fallback_from" not in found["note"]
    # a refusal is no error: nothing was billed, and the next service is asked whatever the time
    perplexity.give = ("refused", [], 0)
    assert both(service, perplexity).find(QUESTION)["note"]["provider"] == "tavily"


@pytest.mark.parametrize("given,why", [(("ok", [], 1), "no_result"),
                                       (("ok", [{"title": "x", "url": "https://kitchen.example/a", "content": "Recipes."}], 1), "none_kept")])
def test_a_search_that_answered_without_a_page_to_keep_is_not_followed_by_another(web_on, perplexity_on, service, perplexity, given, why):
    perplexity.give = given
    found = both(service, perplexity).find(QUESTION)
    assert service.calls == [] and (found["note"]["why"], found["note"]["requests"]) == (why, 1)


def test_without_perplexitys_key_tavily_searches_as_before_and_no_fallback_is_said(web_on, service, perplexity):
    found = both(service, perplexity).find(QUESTION, QUESTION_ES)
    assert perplexity.calls == [] and (found["note"]["provider"], found["note"]["requests"]) == ("tavily", 0)
    assert "fallback_from" not in found["note"]


def test_with_perplexitys_key_alone_tavily_is_never_asked(perplexity_on, service, perplexity, monkeypatch):
    monkeypatch.setattr(settings, "TAVILY_PAID_API_KEY", "")
    monkeypatch.setattr(settings, "TAVILY_API_KEY", "")
    web = both(service, perplexity)
    assert web.configured and web.find(QUESTION)["note"]["provider"] == "perplexity"
    perplexity.give = ("refused", [], 0)
    found = both(service, perplexity).find(QUESTION)
    assert service.calls == [] and found["note"]["why"] == "refused" and "fallback_from" not in found["note"]


@pytest.mark.parametrize("paid,second,why", [(("refused", [], 0), ("refused", [], 0), "refused"),
                                             (("rate_limited", [], 0), ("rate_limited", [], 0), "rate_limited"),
                                             (("timeout", [], 2), None, "timeout"), (("failed", [], 2), None, "failed")])
def test_with_tavily_first_perplexity_searches_only_when_tavily_cannot(web_on, perplexity_on, service, perplexity, monkeypatch, paid, second, why):
    monkeypatch.setattr(settings, "WEB_QUICK_FIRST", "tavily")
    assert both(service, perplexity).find(QUESTION)["note"]["provider"] == "tavily" and perplexity.calls == []
    service.calls.clear()
    service.give[PAID] = paid
    if second is not None:
        service.give[SECOND] = second
    found = both(service, perplexity).find(QUESTION, QUESTION_ES)
    assert [c["key"] for c in service.calls] == ([PAID, SECOND] if second is not None else [PAID])
    note = found["note"]
    assert (note["provider"], note["fallback_from"], note["fallback_why"]) == ("perplexity", "tavily", why)
    assert perplexity.calls[0]["queries"] == [f"{QUESTION} Costa Rica stamps philately", f"{QUESTION_ES} Costa Rica filatelia sellos"]
    assert (note["credits"], note["requests"]) == (paid[2], 1)


def test_with_tavily_first_its_days_guard_gives_way_to_perplexity(web_on, perplexity_on, service, perplexity, monkeypatch):
    monkeypatch.setattr(settings, "WEB_QUICK_FIRST", "tavily")
    monkeypatch.setattr(settings, "WEB_PAID_CREDITS_PER_DAY", 1)
    monkeypatch.setattr(settings, "TAVILY_API_KEY", "")
    found = both(service, perplexity).find(QUESTION)
    assert service.calls == [] and (found["note"]["provider"], found["note"]["fallback_why"]) == ("perplexity", "not_allowed")


# ---------------------------------------------------------------- the rewriting step's keywords
def test_the_rewriting_step_writes_the_keywords_and_its_other_fields_are_read_as_before(monkeypatch):
    monkeypatch.setattr(settings, "WEB_IN_ANSWER", True)
    keywords = {"es": "tarifa  carta 1934 sellos Costa Rica", "en": "letter rate 1934 stamps Costa Rica"}
    alone = {"stands_alone": False, "question": "What was the made-up rate of a letter to Limón in 1934?"}
    model = claude(response(content=[text_block(rewritten(**alone, in_scope=True, web_queries=keywords))]))
    got = model.rewrite(QUESTION, [])
    request = model._client.messages.requests[0]
    assert request["output_config"]["format"]["schema"]["properties"]["web_queries"] == {
        "type": "object", "additionalProperties": False, "required": ["es", "en"],
        "properties": {"es": {"type": "string"}, "en": {"type": "string"}}}
    scoped_room = request["max_tokens"]
    assert '"web_queries"' in request["system"] and "Costa Rica" in request["system"]
    assert got.web_queries == {"es": "tarifa carta 1934 sellos Costa Rica", "en": "letter rate 1934 stamps Costa Rica"}
    # the other fields are read as they were without the keywords
    without = claude(response(content=[text_block(rewritten(**alone, in_scope=True))])).rewrite(QUESTION, [])
    assert without.web_queries is None and got.text == "What was the made-up rate of a letter to Limón in 1934?"
    read = lambda reply: {k: v for k, v in vars(reply).items() if k not in ("web_queries", "seconds")}      # noqa: E731
    assert read(got) == read(without)
    # what cannot be read is no keyword: the queries are then built by rule
    for value, expected in (("keywords", None), ({"es": 5, "en": ""}, None), ({"es": "sellos Costa Rica"}, {"es": "sellos Costa Rica", "en": ""})):
        reply = claude(response(content=[text_block(rewritten(in_scope=True, web_queries=value))])).rewrite(QUESTION, [])
        assert reply.web_queries == expected
    # without the web inside the answer they are not asked for, nor read
    monkeypatch.setattr(settings, "WEB_IN_ANSWER", False)
    model = claude(response(content=[text_block(rewritten(web_queries=keywords))]))
    assert model.rewrite(QUESTION, []).web_queries is None
    request = model._client.messages.requests[0]
    assert scoped_room - request["max_tokens"] == settings.REWRITE_WEB_TOKENS == 100      # room for the keywords
    assert "web_queries" not in request["system"]


def test_the_rewriting_steps_keywords_are_the_queries_of_the_question_for_either_service(web_client, service, perplexity_on, perplexity):
    client = web_client()
    client.app.state.answer_model.web_queries = {"es": "tarifa carta 1934 sellos", "en": "letter rate 1934 stamps Costa Rica"}
    client.app.state.web_search = both(service, perplexity)
    _, answer = lines_of(ask(client, QUESTION))
    assert perplexity.calls[0]["queries"] == ["letter rate 1934 stamps Costa Rica", "tarifa carta 1934 sellos Costa Rica"]
    got = answer["answer"]
    assert service.calls == [] and (got["web_search"]["provider"], got["web_search"]["requests"]) == ("perplexity", 1)
    assert [s["id"] for s in got["sources"]] == ["C1", "W1"] and got["sources"][1]["host"] == "society.example"
    perplexity.give = ("refused", [], 0)
    _, answer = lines_of(ask(client, QUESTION))
    assert [c["query"] for c in service.calls] == ["letter rate 1934 stamps Costa Rica"]      # the question's own language
    assert answer["answer"]["web_search"]["fallback_why"] == "refused"


# ---------------------------------------------------------------- a deep question with both
def test_a_deep_questions_request_has_the_plans_queries_and_the_questions_own_when_the_plan_has_fewer_than_two():
    quick = queries_for(DEEP_QUESTION, "en", "¿Qué se sabe de la emisión inventada de 1934?")
    assert deep.perplexity_queries(PLAN, quick) == [q["query"] for q in QUERIES]
    assert deep.perplexity_queries({**PLAN, "web_queries": QUERIES[:1]}, quick) == [QUERIES[0]["query"], *(q["query"] for q in quick)]
    assert deep.perplexity_queries({**PLAN, "web_queries": []}, quick) == [q["query"] for q in quick]
    many = [{"query": f"made-up query {n} Costa Rica", "language": "en"} for n in range(7)]
    assert len(deep.perplexity_queries({**PLAN, "web_queries": many}, quick)) == 5


def test_a_page_both_services_returned_is_tavilys_and_a_site_has_two_pages_at_most_over_both(monkeypatch):
    tavily = {"results": [{"url": "https://society.example/rates"}], "note": {"provider": "tavily"}}
    other = {"results": [{"url": "https://www.society.example/rates/"}, {"url": "https://lists.example/a"}], "note": {"provider": "perplexity"}}
    merged = deep.tavily_first([tavily, other])
    assert merged[0] == tavily and [p["url"] for p in merged[1]["results"]] == ["https://lists.example/a"]
    have = [{"kind": "web", "page": page("society.example", n=1)}, {"kind": "passage"}]
    new = [{"kind": "web", "page": page(host, n=n)} for host, n in (("society.example", 2), ("www.society.example", 3),
                                                                     ("es.lists.example", 1), ("lists.example", 2), ("lists.example", 3))]
    assert [c["page"]["url"] for c in deep.cap_per_site(new, have, SITES.site_of)] == [
        "https://society.example/2", "https://es.lists.example/1", "https://lists.example/2"]


def test_a_page_perplexity_gave_is_not_opened_again(deep_service, web_on):
    some = [{"key": 1, "kind": "web", "title": "t", "text": "a long text", "page": {**page("a.example"), "opened": True}}]
    assert deep.open_pages(searching(deep_service), some, "q", 4) == (0, 0, "none") and deep_service.extracts == []
    some.append({"key": 2, "kind": "web", "title": "t", "text": "a piece", "page": page("b.example")})
    deep.open_pages(searching(deep_service), some, "q", 4)
    assert [e["urls"] for e in deep_service.extracts] == [["https://b.example/1"]]


def test_a_deep_questions_web_note_names_both_services_and_counts_the_requests():
    blank = web_search.no_web("none")["note"]
    tavily = {**blank, "search": "advanced", "provider": "tavily", "why": None, "returned": 4, "credits": 2,
              "dropped": {**NONE_DROPPED, "gate": 1}, "seconds": 1.0}
    other = {**blank, "search": "perplexity", "provider": "perplexity", "why": None, "returned": 2, "requests": 1,
             "dropped": {**NONE_DROPPED, "per_site": 1}, "seconds": 2.0}
    note = deep.web_note([tavily, other], 3, 1, 2, None)
    assert (note["provider"], note["providers"], note["requests"], note["credits"], note["returned"], note["searches"]) == (
        "tavily", ["tavily", "perplexity"], 1, 2, 6, 2)
    assert note["dropped"] == {**NONE_DROPPED, "gate": 1, "per_site": 1} and note["seconds"] == 2.0


def deep_with_both(deep_client, deep_service, perplexity):
    client = deep_client()
    client.app.state.web_search = both(deep_service, perplexity)
    return client


def test_a_deep_question_asks_both_services_in_its_first_round_and_merges_their_pages(deep_client, deep_service, perplexity_on, perplexity):
    client = deep_with_both(deep_client, deep_service, perplexity)
    model = client.app.state.answer_model
    lines = all_lines_of(ask_deep(client))
    got = lines[-1]["answer"]
    # one Perplexity request: the plan's four queries, twenty results, the longer pages
    assert perplexity.calls == [{"key": PERPLEXITY, "queries": [q["query"] for q in QUERIES], "max_results": 20, "tokens": 2000,
                                 "leave_out": LEFT_OUT, "timeout": float(settings.WEB_ANSWER_SEARCH_TIMEOUT_SECONDS)}]
    # Tavily as before: three of the plan's queries, and its page opened whole; Perplexity's pages are not opened
    assert [c["query"] for c in deep_service.calls] == [q["query"] for q in QUERIES[:3]]
    assert deep_service.extracts == [{"key": PAID, "urls": ["https://society.example/rates"], "depth": "advanced"}]
    assert next(line for line in lines if line.get("step") == "web" and line["state"] == "start")["searches"] == 4
    # the page both returned is graded once; Perplexity's other page is graded too
    graded = [c["title"] for c in model.grades[0][2] if c["kind"] == "web page"]
    assert sorted(graded) == ["A made-up list of rates", "A made-up page about rates"]
    note = got["web_search"]
    assert (note["provider"], note["providers"], note["requests"], note["credits"], note["searches"], note["opened"]) == (
        "tavily", ["tavily", "perplexity"], 1, 6, 4, 1)
    assert got["deep"]["search_credits"] == 6 and got["deep"]["extract_credits"] == 2
    # a question the rewriting step calls out of scope asks neither
    model.in_scope = False
    lines_of(ask_deep(client))
    assert len(perplexity.calls) == 1 and len(deep_service.calls) == 3


def test_a_second_round_asks_tavily_alone(deep_client, deep_service, perplexity_on, perplexity):
    client = deep_with_both(deep_client, deep_service, perplexity)
    client.app.state.answer_model.off = {3}                 # the third facet is left with nothing: a second round
    got = all_lines_of(ask_deep(client))[-1]["answer"]
    assert got["deep"]["rounds"] == 2 and len(perplexity.calls) == 1
    assert [c["query"] for c in deep_service.calls] == [q["query"] for q in QUERIES]


def test_without_tavilys_paid_key_a_deep_question_has_perplexitys_pages_and_opens_none(deep_client, deep_service, perplexity_on, perplexity, monkeypatch):
    monkeypatch.setattr(settings, "TAVILY_PAID_API_KEY", "")
    client = deep_with_both(deep_client, deep_service, perplexity)
    lines = all_lines_of(ask_deep(client))
    got = lines[-1]["answer"]
    assert deep_service.calls == [] and deep_service.extracts == [] and len(perplexity.calls) == 1
    assert (got["web_search"]["provider"], got["web_search"]["why"], got["deep"]["search_credits"], got["deep"]["extract_credits"]) == (
        "perplexity", None, 0, 0)
    assert ("web", "start") in [(line["step"], line["state"]) for line in lines if line["type"] == "progress"]
    assert any(s["kind"] == "web" for s in client.app.state.answer_model.writes[0][2])


def test_with_neither_service_a_deep_question_runs_on_the_corpus_alone(deep_client, deep_service, perplexity, monkeypatch):
    monkeypatch.setattr(settings, "TAVILY_PAID_API_KEY", "")
    client = deep_with_both(deep_client, deep_service, perplexity)
    got = all_lines_of(ask_deep(client))[-1]["answer"]
    assert perplexity.calls == [] and deep_service.calls == [] and got["web_search"]["why"] == "no_key"


def test_when_perplexity_fails_a_deep_question_keeps_tavilys_pages(deep_client, deep_service, perplexity_on, perplexity):
    perplexity.give = ("timeout", [], 1)
    client = deep_with_both(deep_client, deep_service, perplexity)
    got = all_lines_of(ask_deep(client))[-1]["answer"]
    assert len(perplexity.calls) == 1 and got["web_search"]["why"] is None and got["web_search"]["requests"] == 1
    assert [s["id"] for s in got["sources"]][-1].startswith("W") and deep_service.extracts
