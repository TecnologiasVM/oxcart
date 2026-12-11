"""The written answer, as a graph (LangGraph).

    START ──> contextualize ──> retrieve ──> web_pages ──> write ──> check ──> verify ──> END
                                    │                                  └──(nothing to read again)──> END
                                    └──(no store answered)──> END

    contextualize   query rewriting, for every question: a follow-up ("and its perforation?")      one model call
                    becomes a question that stands alone (one that already does is searched in
                    the visitor's own words), and the question is given in the other of the two
                    languages, Spanish and English.
    retrieve        the question path: embedding, catalogue lookup, and the literature searched    no model
                    once per language: the question's own passages kept, a few of the other
                    language added, the list ordered by reciprocal rank fusion.
    web_pages       only with the web inside the answer (app/web_search.py): waits for the web      no model
                    search that ``retrieve`` started beside the stores, and keeps its pages.
                    Without it, nothing.
    write           the answer from the shown evidence, with citations. With a first writer of     one model call,
                    another provider set (answer_model.WritersInOrder), that one writes, and the   two when the
                    usual model writes when it cannot.                                             first failed
    check           keeps what is cited, drops what is not, names why there is no answer.          no model
    verify          a structured answer only: reads each kept sentence beside its quotes and        one model call
                    drops one that its quotes do not state, or that is about another thing.

**The deep mode** (settings.DEEP; a question asked with ``"mode": "deep"``; app/deep.py). After
``contextualize`` such a question takes other nodes to its evidence, and then the same three:

    contextualize ──> plan ──> deep_search ──> deep_grade ──> deep_select ──> write ──> check ──> verify
                                   ▲                │
                                   └──(a facet with nothing, once)

    plan          three to six facets of the question, other names of its subject, web queries         one model call
    deep_search   the question and every facet searched in both stores, the web queries on the web,    no model
                  side by side; the best pages opened whole
    deep_grade    drops the sources that are off the question and the ones that repeat another,        one model call
                  among those the facets and the web added: never one of the question's own search
    deep_select   the sources that go to the writer, as the evidence the page shows: the question's    no model
                  own cards and passages (what a quick answer is written from), then the kept others

A quick question never enters them, and with the setting off no question does.

**Two formats of answer** (settings.ANSWER_FORMAT). "structured": the writer replies with one JSON object
(a summary, sections with paragraphs, lists, tables and callouts, what was not found) in which every
sentence, item and row quotes the words of the source it rests on; ``check`` hands it to
``answer_format.check``, which looks for every quote in its source and whose note says what is kept; then
``verify`` asks the model, once for the answer, whether each kept unit is stated by its quotes (the same
note; settings.ANSWER_VERIFY). When that call cannot be made, fails or is late, the answer of ``check`` is
shown and says that it was not read again (``stated_check``). "flat":
plain sentences cited with the API's own citations, the answer served until v1.1; the rule for it is below.

When the first step cannot run (no key, the day's allowance spent) or its call fails or is late, the
question is searched as it was typed, in its own language only, as before that step ran for every question.

**Why a graph.** Each step is a node that is given only the part of the state it declares.
The earlier turns of a conversation come from the browser, so they are a visitor's text:
``contextualize`` is the only node that receives them. ``write`` receives the question
that stands alone and the evidence, and nothing a visitor typed in earlier turns. The
route sends each node's result as it ends, so the evidence reaches the page when
``retrieve`` ends, as fast as before, and the answer follows.

**No checkpointer.** A conversation lives in the visitor's browser, which sends its last
turns with a follow-up. The graph starts from that every time and the server keeps
nothing between two requests: no visitor's text stays in this process's memory, and
nothing is lost when the service sleeps.

**What is not here.** No step grades the evidence and none retrieves a second time; there
is no scope router. The model has no tools. A sentence that ``verify`` drops is not written again.

**The rule for text without a citation (the flat format).** The answer is cut into sentences. A sentence is
shown only if a citation that holds is attached to it. A citation holds when it names a
shown card or passage and the text it cites is in that card or passage. It is attached to
the sentence its piece of the answer lies in. One case apart: a piece that is nothing but
the cited text itself, standing between two sentences, is a quote and not a sentence; it
is attached to the sentence before it and is not printed in the answer (the page shows
the cited text with the source). A sentence with no citation is not shown, and an answer
with no sentence left is not shown at all. The part of a kept sentence that lies outside
its cited text is NOT removed; whether such a sentence says more than its sources is what
the evaluation's "supported" grade measures.
"""

from __future__ import annotations

import operator
import re
import threading
import time
import unicodedata
from dataclasses import dataclass, field
from typing import Annotated, Any, Callable, Literal, Optional

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from typing_extensions import TypedDict

from app import answer_format, settings
from app.answer_model import NOT_COVERED, OUT_OF_SCOPE, PART_ONLY, UNCHANGED, Reply
from app.graph_link import Unavailable

STAMPS_ON_A_CARD = 24          # as many as the page prints
VERIFY_AGAIN_LEAST_SECONDS = 5.0    # the second check is asked once more only with this much of its time left
VARIETIES_OF_A_STAMP = 12
QUOTES_PER_SOURCE = 5


# --------------------------------------------------------------------------- state
class ChatState(TypedDict, total=False):
    question: str               # as the visitor wrote it
    thread: list                # the earlier turns, from the browser: [{"question": .., "answer": ..}]
    search_question: str        # the question that stands alone: what is searched and what is answered
    rewritten: bool
    also: dict                  # the searched question in the other language: {"question": .., "lang": "es" | "en"}
    in_scope: bool              # with the web inside the answer: what the rewriting step said of the scope, when it said
    web_queries: dict           # with the web inside the answer: the rewriting step's web keywords, {"es": .., "en": ..}
    web: dict                   # the web search's outcome: {"results": the pages kept, "note": what ran}: its text in no log
    evidence: dict              # what POST /api/ask returns for search_question
    read: list                  # what the model is given of each shown passage, in their order: in no response
    error: str                  # set when no store answered
    left: bool                  # set when a deep question's searches were not made: nobody waited for them any more
    draft: dict                 # the model's reply, before the check
    answer: dict                # what the page gets
    quoted: list                # a structured answer's quotes, a list for each shown unit: in no response
    calls: Annotated[list, operator.add]     # one entry per model call: what for, its state, tokens, seconds
    # The deep mode only (app/deep.py):
    mode: str                   # "deep" for a question asked in the deep mode; absent for a quick one
    plan: dict                  # the facets, the other names, the web queries, and "state": "ok" or why there is no plan
    round: int                  # how many rounds of searches were made
    found: list                 # the candidates the grader was or will be given, with their text: in no response
    main: dict                  # the evidence of the question's own search
    web_notes: list             # the note of every web search made
    deep: dict                  # what the deep steps did, in counts


class FollowUp(TypedDict, total=False):
    """All that ``contextualize`` is given. ``thread`` is empty, or absent, for a conversation's first question."""
    question: str
    thread: list


class Asked(TypedDict, total=False):
    """All that ``retrieve`` is given."""
    question: str
    search_question: str
    also: dict
    in_scope: bool
    web_queries: dict


class Found(TypedDict, total=False):
    """All that ``write`` is given: no earlier turn, and not the follow-up as it was typed."""
    search_question: str
    evidence: dict
    read: list
    web: dict
    mode: str


class Written(TypedDict, total=False):
    """All that ``check`` is given."""
    evidence: dict
    read: list
    web: dict
    draft: dict


class Checked(TypedDict, total=False):
    """All that ``verify`` is given: the answer of ``check``, its quotes, and the sources they are from."""
    search_question: str
    evidence: dict
    read: list
    web: dict
    answer: dict
    quoted: list
    mode: str


class Researched(TypedDict, total=False):
    """All that the deep nodes are given: the question that stands alone and what the deep steps hold. No
    earlier turn, and not the follow-up as it was typed."""
    question: str
    search_question: str
    also: dict
    in_scope: bool
    web_queries: dict
    plan: dict
    round: int
    found: list
    main: dict
    web_notes: list
    deep: dict


@dataclass
class Deps:
    """What a run needs from the process. Tests pass fakes."""
    # (question, also) -> ask_service.gather for this process's stores: the evidence, and beside it what the
    # model is given of each passage. A function that returns the evidence alone (ask_service.answer) is taken too:
    # the model is then given what is shown.
    retrieve: Callable[..., Any]
    model: Any                          # answer_model.ClaudeModel, or a fake with the same members
    take: Callable[[], bool]            # one model call from the day's allowance; False when it is spent
    # Set by the route when nobody waits for the answer any more (it gave up, refused, or the visitor left):
    # no step then takes a call from the allowance or calls the model.
    gone: threading.Event = field(default_factory=threading.Event)
    # Set by the route once the evidence line is sent and the visitor is still there. ``write`` waits for it (or
    # for ``gone``) before it takes a call. None: no route stands in front, nothing is waited for.
    evidence_sent: Optional[threading.Event] = None
    # Who writes a structured answer (answer_format.Writer). None: ``model`` does, as it does everything else.
    # With a first writer of another provider set, the route gives answer_model.WritersInOrder.
    writer: Any = None
    # This question's web search (web_search.Question), with the web inside the answer; None without it.
    # ``retrieve`` starts it, ``web_pages`` waits for it.
    web: Any = None
    # The deep mode: who writes a deep answer (None: ``model`` does, told to write a deep one), and the web
    # search service (web_search.WebSearch) its searches and its opened pages are asked of; None without the web.
    deep_writer: Any = None
    deep_web: Any = None
    # Told what a node is doing, as it does it: {"step": .., "state": "start" | "done", counts}. The route
    # sends it as a progress line. None: nobody is told.
    progress: Optional[Callable[[dict], None]] = None


def _tell(deps: Deps, step: str, state: str, **counts: Any) -> None:
    """A step started or ended: said to whoever listens. It carries counts and names of a fixed list, never a
    text; and a listener that fails changes nothing of the answer."""
    if deps.progress is None:
        return
    try:
        deps.progress({"step": step, "state": state, **counts})
    except Exception:
        pass


def _somebody_waits(deps: Deps) -> bool:
    """Is the answer still wanted? Waits, when the route said it would tell, until the evidence was sent or
    nobody waits any more; at most ASK_TIMEOUT_SECONDS (a route that never said either: nobody waits)."""
    if deps.evidence_sent is not None:
        deadline = time.monotonic() + settings.ASK_TIMEOUT_SECONDS
        while not deps.evidence_sent.wait(0.02):
            if deps.gone.is_set() or time.monotonic() > deadline:
                return False
    return not deps.gone.is_set()


def _call(purpose: str, reply: Reply) -> dict:
    """One model call as the response and the log carry it. A call of the first writer (answer_model's note)
    also names its model and says how many of its output tokens were reasoning: it has another price."""
    call = {"purpose": purpose, "state": reply.state, "input_tokens": reply.input_tokens,
            "output_tokens": reply.output_tokens, "seconds": reply.seconds}
    if purpose == "verify" and isinstance(getattr(reply, "reasoned", None), bool):
        call["reasoned"] = reply.reasoned       # whether the second check's reply held any reasoning
    if getattr(reply, "model", ""):
        call.update({"model": reply.model, "reasoning_tokens": reply.reasoning_tokens})
        call.update({key: value for key in ("cached_tokens", "cache_write_tokens") if (value := getattr(reply, key, 0))})
    return call


# --------------------------------------------------------------------------- the evidence as sources
_ISO_DATE = re.compile(r"(\d{4})-(\d{2})(?:-(\d{2}))?")
_WORD = re.compile(r"[^\W\d_]+")
# Words that tell a question in Spanish from one in English. A question that opens with "¿" or "¡", or has
# more words of the first kind, is Spanish; anything else is English, the language the catalogue is written in.
_SPANISH = frozenset("""el la los las de del un una unos unas y que cual cuales cuando cuanto cuantos cuantas donde
quien quienes como por para con sin sobre entre fue fueron es son se su sus al sello sellos estampilla estampillas
emision emisiones emitio emitieron imprimio correo aereo sobrecarga sobrecargado sobrecargados resello ano primera
primer primeros salio salieron tiene hay catalogo valor valores""".split())
_ENGLISH = frozenset("""the of and what when which who whom whose how was were is are did does do in on for with
stamp stamps issue issued issues printed printer overprint overprints first many much have has its""".split())

# The words of a card's lines, by language. Titles, names and values stay as the catalogue writes them.
_CARD_WORDS = {
    "en": {"issue": "Issue", "on": "on", "in": "in", "of": "of", "printed": "printed by", "perforation": "perforation",
           "section": "catalogue section", "status": "catalogue status",
           "authorized": "authorized by", "stamp": "stamp", "value": "value", "colour": "colour", "quantity": "quantity",
           "scott": "Scott catalogue number", "variety": "variety",
           "dates": {"placed_on_sale": "placed on sale", "probable_first_circulation": "probable first circulation",
                     "announced": "announced", "demonetized": "demonetized", "second_plate_sale": "second plate sale"},
           "months": ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
                      "November", "December")},
    "es": {"issue": "Emisión", "on": "el", "in": "en", "of": "del", "printed": "impresa por", "perforation": "perforación",
           "section": "sección del catálogo", "status": "estado en el catálogo",
           "authorized": "autorizada por", "stamp": "sello", "value": "valor", "colour": "color", "quantity": "cantidad",
           "scott": "número del catálogo Scott", "variety": "variedad",
           "dates": {"placed_on_sale": "puesta a la venta", "probable_first_circulation": "primera circulación probable",
                     "announced": "anunciada", "demonetized": "desmonetizada", "second_plate_sale": "venta de la segunda plancha"},
           "months": ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
                      "noviembre", "diciembre")},
}


def question_language(question: str) -> str:
    """"es" or "en", from the question's own words. No model."""
    text = (question or "").lower()
    if "¿" in text or "¡" in text:
        return "es"
    plain = "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))
    words = _WORD.findall(plain)
    spanish, english = sum(w in _SPANISH for w in words), sum(w in _ENGLISH for w in words)
    if spanish == english:              # a name can carry an accent in an English question: it decides only a tie
        return "es" if any(c in text for c in "ñáéíóú") else "en"
    return "es" if spanish > english else "en"


def date_in_words(value: Any, lang: str = "en") -> tuple[str, str]:
    """("on", "1 May 1940") for 1940-05-01, ("in", "May 1940") for 1940-05; in Spanish ("el", "1 de mayo de 1940")
    and ("en", "mayo de 1940"). Anything else as it is, after ":"."""
    words = _CARD_WORDS[lang]
    text = str(value).strip()
    match = _ISO_DATE.fullmatch(text)
    if not match or not 1 <= int(match.group(2)) <= 12:
        return ":", text
    month, year = words["months"][int(match.group(2)) - 1], match.group(1)
    month_year = f"{month} de {year}" if lang == "es" else f"{month} {year}"
    if match.group(3) and 1 <= int(match.group(3)) <= 31:
        day = int(match.group(3))
        return words["on"], f"{day} de {month_year}" if lang == "es" else f"{day} {month_year}"
    return words["in"], month_year


# The kinds of legal act the catalogue's data names, in Spanish. The data holds them in English ("decree",
# "resolution"), and an act's id most often names its kind too, first or after the body that passed it
# ("Decree #11", "MU Resolution #7", "Resolution #5 (session #6)"). In a Spanish line a kind is said in Spanish
# wherever it stands, and the act's own kind once; a kind that is not here, and the rest of an id, are said as stored.
_ACT_KINDS_ES = {"decree": "decreto", "resolution": "resolución", "law": "ley", "letter": "carta", "note": "nota",
                 "session": "sesión", "authorization": "autorización", "accord": "acuerdo"}
_A_WORD = re.compile(r"[^\W\d_]+")


def _act_named(act: dict, lang: str) -> list:
    """An act's kind and id as the words of a card's line: as stored in English; in Spanish the kind in Spanish."""
    kind, ident = (str(act[k]) if act.get(k) else "" for k in ("type", "id"))
    if lang == "es":
        named = set()

        def in_spanish(word: re.Match) -> str:      # a kind the id names: "Decree #11" is said "Decreto #11"
            spanish = _ACT_KINDS_ES.get(word.group(0).lower())
            if not spanish:
                return word.group(0)
            named.add(spanish)
            return spanish.capitalize() if word.group(0)[:1].isupper() else spanish

        ident = _A_WORD.sub(in_spanish, ident)
        said = _ACT_KINDS_ES.get(kind.lower())
        kind = "" if said in named else (said or kind)                  # not said twice
    return [part for part in (kind, ident) if part]


_A_NUMBER = re.compile(r"A\d", re.IGNORECASE)
SURFACE_MAIL = "Surface Mail"


def section_of(card: dict) -> str:
    """The catalogue's section of an issue, as the catalogue's data has it ("Airmail", "Postage Due"), when it
    can be said. It is left unsaid where the data disagrees with itself: the graph files 132 issues under
    "Surface Mail" whose every stamp is numbered A and a number (the numbering of nearly every issue it files
    under "Airmail"). Which of the two is right is not this code's to decide, so such a card says neither."""
    section = " ".join(str(card.get("section") or "").split())
    numbers = [str(stamp.get("catalog_no") or "") for stamp in card.get("stamps") or []]
    if section == SURFACE_MAIL and numbers and all(_A_NUMBER.match(number) for number in numbers):
        return ""
    return section


def card_lines(issue: dict, lang: str = "en") -> list:
    """A catalogue card as fact lines, one fact per line, in the language of the question.

    The model cites a line and at times sets it inside its own sentence. So a line is a phrase
    that can stand there ("placed on sale on 1 May 1940", "puesta a la venta el 1 de mayo de 1940"),
    not a label, a colon and a value; a date is in words, not in the form 1940-05-01; and the words
    are in the language the answer will be in.

    A card carries its own meaning: the catalogue's section of the issue (``section_of``) and, for each stamp,
    its perforation and its status, as the catalogue's data names them ("regular", "postal tax", "souvenir
    sheet"). No legend of the number prefixes is given: the data holds none, and the prefixes do not follow
    its sections (the note of ``section_of``), so one written here would be an invented one."""
    words = _CARD_WORDS[lang]
    card = issue.get("card") or {}
    lines = [f"{words['issue']}: {issue.get('title') or issue.get('issue_id')} ({issue.get('issue_id')})"]
    if section_of(card):
        lines.append(f"{words['section']}: {section_of(card)}")
    for key, value in (card.get("dates") or {}).items():
        if value:
            word, date = date_in_words(value, lang)
            name = words["dates"].get(str(key), str(key).replace("_", " "))
            lines.append(f"{name}: {date}" if word == ":" else f"{name} {word} {date}")
    if card.get("printers"):
        lines.append(f"{words['printed']} " + "; ".join(str(p) for p in card["printers"]))
    if card.get("perforation"):
        lines.append(f"{words['perforation']} {card['perforation']}")
    for act in card.get("acts") or []:
        parts = _act_named(act, lang)
        if act.get("date"):
            word, date = date_in_words(act["date"], lang)
            parts.append(date if word == ":" else f"{words['of']} {date}")
        if parts:
            lines.append(f"{words['authorized']} " + ", ".join(parts))
    for stamp in (card.get("stamps") or [])[:STAMPS_ON_A_CARD]:
        value = " ".join(str(stamp[k]) for k in ("value", "unit") if stamp.get(k) not in (None, ""))
        status = str(stamp.get("status") or "").replace("_", " ").strip()
        facts = [(words["value"], value), (words["colour"], stamp.get("color")), (words["quantity"], stamp.get("quantity")),
                 (words["perforation"], stamp.get("perforation")), (words["status"], status)]
        told = "; ".join(f"{name} {fact}" for name, fact in facts if fact not in (None, ""))
        number = f"{words['stamp']} {stamp.get('catalog_no')}"
        lines.append(f"{number}: {told}" if told else number)
        scott = [str(n) for n in stamp.get("scott") or [] if n]
        if scott:
            lines.append(f"{number}, {words['scott']}: {', '.join(scott)}")
        for variety in (stamp.get("varieties") or [])[:VARIETIES_OF_A_STAMP]:
            told = ": ".join(str(variety[k]) for k in ("suffix", "description") if variety.get(k))
            if told:
                lines.append(f"{number}, {words['variety']} {told}")
    return lines


def sources_of(evidence: dict, read: Optional[list] = None, web: Optional[dict] = None) -> list:
    """The shown cards and passages, in the order the model is given them, and after them the web pages kept
    for the question (``web``: the web search's outcome, when there was one). A passage with
    no text (a figure only) is not a source. A card's lines are in the language of the question the
    evidence was found for, the same in ``write`` and in ``check``. ``read`` is what the model is given of each
    passage when that is more than a response shows (ask_service.gather); without it, what is shown."""
    sources = []
    lang = question_language(evidence.get("question") or "")
    for index, issue in enumerate(evidence.get("issues") or []):
        name = issue.get("title") or issue.get("issue_id")
        sources.append({"kind": "issue", "index": index, "lines": card_lines(issue, lang), "title": f"Catalogue card: {name}",
                        # With ASK_WEB the model is told whose catalogue the card is from. A question that names
                        # it ("Mena number 188") was otherwise marked as answered in part, because no card said
                        # so. Only the model reads this title; the response's title is the one above.
                        **({"document_title": f"Card of the Mena catalogue: {name}"} if settings.ASK_WEB else {})})
    for index, passage in enumerate(evidence.get("passages") or []):
        if (passage.get("text") or "").strip():
            given = read[index] if read and index < len(read) and (read[index] or "").strip() else passage["text"]
            sources.append({"kind": "passage", "index": index, "text": given,
                            "title": f"{passage.get('doc_id')}, page {passage.get('page')}"})
    for index, page in enumerate((web or {}).get("results") or []):
        sources.append({"kind": "web", "index": index, "text": page["text"], "title": page["title"],
                        "host": page["host"], "url": page["url"], "tier": page.get("tier")})
    return sources


def _squeezed(text: str) -> str:
    return "".join((text or "").split())


def _holds(citation: dict, sources: list) -> bool:
    """Does the citation name a shown source, and is its text in that source?"""
    n = citation.get("document")
    if not isinstance(n, int) or not 0 <= n < len(sources):
        return False
    source = sources[n]
    shown = "\n".join(source["lines"]) if source["kind"] == "issue" else source["text"]
    cited = _squeezed(citation.get("cited_text", ""))
    return bool(cited) and cited in _squeezed(shown)


_ENDS_A_SENTENCE = re.compile(r"[.!?…][\"'”’»)\]]*$")
_HAS_A_WORD = re.compile(r"\w")
_SENTENCE_END = re.compile(r"(?<=[.!?…])[\"'”’»)\]]*\s+|\s*\n+\s*")
# A full stop after one of these is the abbreviation's own, not a sentence's end ("Guanacaste No. 7", "núm. 12",
# "pp. 3 and 4", "Sc. 25", "Waterlow & Co. printed it"). Compared without case and without accents.
_ABBREVIATIONS = frozenset("""
    no nos nr nro num nums n p pp pag pags pg sc fig figs vol vols ca cf ed eds cat pl ej art cap col cols
    dr dra sr sra srta sres st sta sto co cia inc ltd mr mrs ms jr prof gen gral av approx aprox vs
""".split())
_WORD_BEFORE_THE_STOP = re.compile(r"([^\W\d_]+)\.[\"'”’»)\]]*$")
# Before a lower-case letter a full stop is not a sentence's end only after one of these, a single letter
# ("5 c. on the first day") or letters with full stops between them ("the U.P.U. or another body"). After a
# longer word or a number it is: a model at times starts a sentence with a lower-case letter, and joined to the
# sentence before it, that sentence would be shown on a citation that is not its own.
_ONLY_BEFORE_LOWER_CASE = frozenset("etc cts ctvs ct".split())
_CLOSING = "\"'”’»)]"


def _plain_letters(word: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", word.lower()) if not unicodedata.combining(c))


def _stops_an_abbreviation(before: str) -> bool:
    """Does ``before`` end with the full stop of an abbreviation of the list, or of an initial (one capital
    letter: "Dr. Nobody M. Madeup", "the U. S. mail")?"""
    word = _WORD_BEFORE_THE_STOP.search(before)
    if not word:
        return False
    letters = word.group(1)
    return (len(letters) == 1 and letters.isupper()) or _plain_letters(letters) in _ABBREVIATIONS


def _goes_on_before_lower_case(before: str) -> bool:
    """``before`` ends with an end mark and a lower-case letter follows: does the sentence go on? After "…",
    "!" or "?" it does. After a full stop only when what stands before it reads as an abbreviation."""
    before = before.rstrip(_CLOSING)
    if not before.endswith("."):
        return True
    token = (before[:-1].split() or [""])[-1].lstrip("\"'“‘«([")
    letters = token.replace(".", "")
    if not letters.isalpha():
        return False                                   # a number, or anything that is not letters
    return len(token) == 1 or "." in token or _plain_letters(token) in _ONLY_BEFORE_LOWER_CASE


def ends_a_sentence(before: str) -> bool:
    """Does ``before`` end where a sentence ends: at an end mark that is not an abbreviation's full stop?"""
    return bool(_ENDS_A_SENTENCE.search(before)) and not _stops_an_abbreviation(before)


def sentence_spans(text: str) -> list:
    """(start, end) of each sentence of ``text``, without the space around it.

    A sentence ends at a line break, or at an end mark followed by space when what follows can start a
    sentence. It does not end at the full stop of an abbreviation of the list or of an initial, nor before a
    number, nor before a lower-case letter when what stands before the stop reads as an abbreviation: "a copy
    of Guanacaste No. 7 with double overprints" is one sentence. Two sentences can be taken for one that way
    ("... in 1889. 500 were printed.", "... by Madeup & Co. It was ...", "... of type A. The ..."); the rules
    are kept narrow because the second is then shown on the first one's citation."""
    spans, start = [], 0
    for match in _SENTENCE_END.finditer(text):
        if "\n" not in match.group(0):
            following = text[match.end():match.end() + 1]
            before = text[:match.start()]
            if (_stops_an_abbreviation(before) or following.isdigit()
                    or (following.islower() and _goes_on_before_lower_case(before))):
                continue
        spans.append((start, match.start() + len(match.group(0).rstrip())))
        start = match.end()
    spans.append((start, len(text)))
    out = []
    for a, b in spans:
        piece = text[a:b]
        a, b = a + len(piece) - len(piece.lstrip()), b - (len(piece) - len(piece.rstrip()))
        if b > a:
            out.append((a, b))
    return out


# --------------------------------------------------------------------------- nodes
def contextualize(state: FollowUp, runtime: Runtime[Deps]) -> dict:
    """Query rewriting, for every question: one model call that makes a follow-up stand alone and gives the
    question in the other language. Whatever goes wrong, the question is searched as it was typed."""
    deps = runtime.context
    question = state["question"]
    if deps.gone.is_set() or not deps.model.configured or not deps.take():
        return {"search_question": question, "rewritten": False}
    reply = deps.model.rewrite(question, state.get("thread") or [])
    calls = [_call("rewrite", reply)]
    if reply.state != "ok":
        return {"search_question": question, "rewritten": False, "calls": calls}
    rewritten = " ".join(reply.text.split())
    # The model's word for "it stands alone": the visitor's own words are searched. The word counts
    # wherever it stands in the reply: seen once with a sentence of reasons before it, and a reply
    # that holds it is never a question to search.
    stands_alone = UNCHANGED in rewritten or rewritten.strip(" .\"'`").upper() == UNCHANGED
    if not state.get("thread") or stands_alone:
        searched = question                      # a first question has nothing to point back to
    elif not 0 < len(rewritten) <= settings.ASK_MAX_QUESTION_CHARS:
        # a rewrite that cannot be used: the question as typed, and no second text (it was made for the rewrite)
        return {"search_question": question, "rewritten": False, "calls": calls}
    else:
        searched = rewritten
    out = {"search_question": searched, "rewritten": searched != question, "calls": calls}
    if isinstance(getattr(reply, "in_scope", None), bool):      # asked only with the web inside the answer
        out["in_scope"] = reply.in_scope
    if isinstance(getattr(reply, "web_queries", None), dict):  # the same: keywords for the web queries
        out["web_queries"] = reply.web_queries
    also = _second_text(getattr(reply, "also", None), searched)
    if also:
        out["also"] = also
    return out


def _second_text(also: Any, searched: str) -> Optional[dict]:
    """The reply's other-language text, when it can be searched: a text of a question's length in one of the two
    languages that is not the searched question itself."""
    if not isinstance(also, dict) or also.get("lang") not in ("es", "en"):
        return None
    text = " ".join(str(also.get("question") or "").split())
    if not 0 < len(text) <= settings.ASK_MAX_QUESTION_CHARS or text.casefold() == searched.casefold():
        return None
    return {"question": text, "lang": also["lang"]}


def retrieve(state: Asked, runtime: Runtime[Deps]) -> dict:
    question = state.get("search_question") or state["question"]
    if runtime.context.web is not None:         # the web search runs beside the stores, in a thread of its own
        runtime.context.web.start(question, (state.get("also") or {}).get("question"), state.get("in_scope"),
                                  question_language(question), state.get("web_queries"))
    _tell(runtime.context, "corpus", "start")
    try:
        found = runtime.context.retrieve(question, state.get("also"))
        evidence, read = found if isinstance(found, tuple) else (found, [])
        _tell(runtime.context, "corpus", "done", cards=len(evidence.get("issues") or []), passages=len(evidence.get("passages") or []))
        return {"search_question": question, "evidence": evidence, "read": read}
    except Unavailable:
        return {"search_question": question, "error": "stores_unavailable"}


def web_pages(state: Asked, runtime: Runtime[Deps]) -> dict:
    """The web search's outcome, waited for after the evidence was found: at most the search's own timeout
    (web_search.Question.wait). Without the web inside the answer this step does nothing."""
    deps = runtime.context
    if deps.web is None:
        return {}
    _tell(deps, "web", "start")
    found = deps.web.wait(deps.gone)
    _tell(deps, "web", "done", pages=len(found.get("results") or []))
    return {"web": found}


def write(state: Found, runtime: Runtime[Deps]) -> dict:
    deps = runtime.context
    sources = sources_of(state["evidence"], state.get("read"), state.get("web"))
    if not sources:
        return {"draft": {"state": "no_evidence"}}
    if not deps.model.configured:
        return {"draft": {"state": "no_key"}}
    if not _somebody_waits(deps):
        return {"draft": {"state": "nobody_waiting"}}
    if not deps.take():
        return {"draft": {"state": "daily_cap"}}
    question = state["search_question"]
    _tell(deps, "writing", "start")
    if settings.STRUCTURED:
        lang = question_language(state["evidence"].get("question") or question)      # the language of the cards' lines
        in_depth = state.get("mode") == "deep"
        if in_depth:                # a deep answer: its own writer, or the usual model told to write a deep one
            reply = (deps.deep_writer.write_structured(question, lang, sources) if deps.deep_writer is not None
                     else deps.model.write_structured(question, lang, sources, deep=True))
        else:
            reply = (deps.writer or deps.model).write_structured(question, lang, sources)
        wrote = getattr(reply, "writer", None)          # with two writers in order: who wrote, and why the second
        _tell(deps, "writing", "done")
        if reply.state == "ok":
            _tell(deps, "checking", "start")
        return {"draft": {"state": reply.state, "data": reply.data, "question": question, "lang": lang,
                          **({"writer": wrote} if wrote else {}), **({"deep": True} if in_depth else {})},
                "calls": [_call("write", call) for call in (*(getattr(reply, "earlier", None) or []), reply)]}
    reply = deps.model.write(question, sources)
    _tell(deps, "writing", "done")
    return {"draft": {"state": reply.state, "blocks": reply.blocks}, "calls": [_call("write", reply)]}


def check(state: Written) -> dict:
    draft = state["draft"]
    if draft["state"] != "ok":
        return {"answer": {"state": draft["state"]}}
    sources = sources_of(state["evidence"], state.get("read"), state.get("web"))
    if "data" in draft:                 # a structured answer: every quote is looked for in its source
        quoted: list = []
        answer = answer_format.check(draft["data"], sources, draft.get("question") or "", draft.get("lang") or "en", quoted,
                                     **({"bounds": answer_format.DEEP_BOUNDS} if draft.get("deep") else {}))
        if settings.ANSWER_KEEP_DRAFT:          # a developer's evaluation only (settings.py)
            answer["draft"] = draft["data"]
        if draft.get("writer"):
            answer["writer"] = draft["writer"]
        if answer["state"] == "ok" and not settings.ANSWER_VERIFY:
            answer["stated_check"] = "off"      # the second check is turned off: the answer says it was not read again
        return {"answer": answer, "quoted": quoted}
    blocks = draft.get("blocks") or []
    whole = "".join(block["text"] for block in blocks)
    if not whole.strip():
        return {"answer": {"state": "empty"}}
    covers = None                # with ASK_WEB: "all" or "part" of the question, by the model's own last line
    if settings.ASK_WEB:
        if whole.strip().startswith(OUT_OF_SCOPE):
            return {"answer": {"state": "out_of_scope"}}
        covers = "part" if PART_ONLY in whole else "all"
        # the marker's line is taken out before sentences are counted: it is not a sentence of the answer
        # A block that is only space stays: between two cited sentences the model puts the space in a block of
        # its own, and without it the two were shown joined ("... in black.Variety b ...").
        blocks = [{**block, "text": block["text"].replace(PART_ONLY, "")} for block in blocks]
        if not "".join(block["text"] for block in blocks).strip():
            return {"answer": {"state": "not_covered"}}
    if whole.strip().startswith(NOT_COVERED):
        return {"answer": {"state": "not_covered"}}

    sentences, used, counts = cited_sentences(blocks, sources, (NOT_COVERED, OUT_OF_SCOPE))
    if not sentences:
        return {"answer": {"state": "uncited", "counts": counts}}
    return {"answer": {"state": "ok", "sentences": sentences, "sources": used, "counts": counts,
                       **({"covers": covers} if covers else {})}}


def verify(state: Checked, runtime: Runtime[Deps]) -> dict:
    """The second check of a structured answer: one model call for the answer (answer_format's note). Whatever
    keeps it from giving a verdict for every unit, the answer of ``check`` is shown, with the reason in
    ``stated_check``: nothing is removed on a reply that cannot be read.

    The check does not stand on a reply made without reasoning when it can help it. The model decides for
    itself whether it reasons, and a reply that held none removed three times the share of units the others
    did, in the calls kept while this was built: read there from the size and the time of each reply, which
    is all those calls kept (EVALUATION.md). Such a reply is asked for once more, told to reason first, and
    never a third time. The second call has the time the first left of the check's own, so the two fit the
    wait the route already allows; with less than VERIFY_AGAIN_LEAST_SECONDS left it is not made. A second
    reply that reasoned takes the first one's place. When the second held no reasoning either, the one of the
    two that removes more units stands; when the second cannot be asked or read, the first stands. So a unit
    a reply removed is never shown because a call failed, and the counts say that the check stood on a reply
    without reasoning (``check_not_reasoned``)."""
    deps = runtime.context
    answer = state["answer"]

    def not_read(why: str, calls: Optional[list] = None) -> dict:
        return {"answer": {**answer, "stated_check": why}, **({"calls": calls} if calls else {})}

    if deps.gone.is_set():
        return not_read("nobody_waiting")
    if not deps.take():
        return not_read("daily_cap")
    quoted = state.get("quoted") or []
    claimed = answer_format.claims(answer, quoted, sources_of(state["evidence"], state.get("read"), state.get("web")))
    # a deep answer has more units: the same check, with more room and time
    more = {"deep": True} if state.get("mode") == "deep" else {}
    reply = deps.model.verify(state.get("search_question") or "", claimed, **more)
    calls = [_call("verify", reply)]
    if reply.state != "ok":
        return not_read(reply.state, calls)

    def applied(one: Reply) -> Optional[dict]:
        try:
            return answer_format.apply_verdicts(answer, quoted, one.data, keep_removed=settings.ANSWER_KEEP_DRAFT)
        except ValueError:
            return None

    def removed(read: dict) -> int:
        return read.get("counts", {}).get("units_not_stated", 0)

    read_again = applied(reply)
    if getattr(reply, "reasoned", None) is False:       # made without reasoning: asked once more, when it can be
        second = None
        left = (settings.DEEP_VERIFY_TIMEOUT_SECONDS if more else settings.ANSWER_VERIFY_TIMEOUT_SECONDS) - (reply.seconds or 0)
        if left >= VERIFY_AGAIN_LEAST_SECONDS and not deps.gone.is_set() and deps.take():
            second = deps.model.verify(state.get("search_question") or "", claimed, again=True, within=left, **more)
            calls.append(_call("verify", second))
        read_second = applied(second) if second is not None and second.state == "ok" else None
        if read_second is not None and getattr(second, "reasoned", None) is not False:
            read_again = read_second                    # the second reasoned: the check stands on it
        else:                                           # no reply with reasoning: the stricter of what can be read
            if read_second is not None and (read_again is None or removed(read_second) >= removed(read_again)):
                read_again = read_second
            if read_again is not None:
                read_again["counts"]["check_not_reasoned"] = 1
    if read_again is None:
        return not_read("unreadable", calls)
    if answer.get("writer"):            # who wrote it stays said, whatever the check removed
        read_again["writer"] = answer["writer"]
    _tell(deps, "checking", "done", removed=read_again.get("counts", {}).get("units_not_stated", 0))
    return {"answer": read_again, "calls": calls}


def cited_sentences(blocks: list, sources: list, markers: tuple = ()) -> tuple[list, list, dict]:
    """The rule for text without a citation (the module's note), for any list of sources: a source is a card
    (``kind`` "issue", with ``lines``) or anything else with a ``text``, and has a ``kind``, an ``index`` and a
    ``title``. Returns the sentences kept, each with the numbers of the sources it cites; the sources cited,
    numbered in the order they are first cited, each with the text it was cited for; and the counts. A
    sentence that holds one of ``markers`` is never kept.

    A kept sentence that took a citation from a quote standing after it says so: ``"quoted": "all"`` when every
    citation it has came from quotes (without that rule it would not be shown), ``"some"`` when it also has one
    of its own; without a quote it has no such field. The counts say how many shown sentences are of each kind."""
    # The text that is printed, and where each citation that holds is attached to it.
    text, pieces, quotes, given, held = "", [], [], 0, 0        # pieces: (start, end, citations); quotes: (at, citations)
    for block in blocks:
        holding = [c for c in block.get("citations") or [] if _holds(c, sources)]
        given += len(block.get("citations") or [])
        held += len(holding)
        before = text.rstrip()
        between_sentences = not before or ends_a_sentence(before)
        if holding and between_sentences and any(_squeezed(block["text"]) == _squeezed(c["cited_text"]) for c in holding):
            quotes.append((len(before), holding))               # a quote: attached to the sentence before it
            continue
        start = len(text)
        text += block["text"]
        if holding:
            pieces.append((start, len(text), holding))

    numbers: dict = {}          # (kind, index) -> the number the page prints
    used: list = []
    sentences = []
    spans = [(a, b) for a, b in sentence_spans(text) if _HAS_A_WORD.search(text[a:b])]
    for position, (a, b) in enumerate(spans):
        after = spans[position + 1][0] if position + 1 < len(spans) else len(text) + 1
        own = [c for start, end, holding in pieces if text[max(a, start):min(b, end)].strip() for c in holding]
        quoted = [c for at, holding in quotes if (a < at < after) or (at == 0 and position == 0) for c in holding]
        attached = own + quoted
        cites = []
        for citation in attached:
            source = sources[citation["document"]]
            key = (source["kind"], source["index"])
            if key not in numbers:
                numbers[key] = len(used) + 1
                used.append({"n": numbers[key], "kind": source["kind"], "index": source["index"],
                             "title": source["title"], "quotes": []})
            entry = used[numbers[key] - 1]
            quote = " ".join(citation["cited_text"].split())
            if quote not in entry["quotes"] and len(entry["quotes"]) < QUOTES_PER_SOURCE:
                entry["quotes"].append(quote)
            if numbers[key] not in cites:
                cites.append(numbers[key])
        if cites and not any(marker in text[a:b] for marker in markers):
            sentence = {"text": text[a:b], "cites": cites}
            if quoted:                  # shown thanks to the quote rule ("all"), or also with a citation of its own
                sentence["quoted"] = "some" if own else "all"
            sentences.append(sentence)

    counts = {"sentences": len(spans), "sentences_without_citation": len(spans) - len(sentences),
              "citations": given, "citations_that_do_not_hold": given - held,
              "sentences_cited_by_a_quote_only": sum(s.get("quoted") == "all" for s in sentences),
              "sentences_cited_by_a_quote_too": sum(s.get("quoted") == "some" for s in sentences)}
    cited_numbers = {n for sentence in sentences for n in sentence["cites"]}
    return sentences, [source for source in used if source["n"] in cited_numbers], counts


# --------------------------------------------------------------------------- the deep mode's nodes (app/deep.py)
# Imported here and not at the top: app.web_search reads app.web_step, which reads this module's _call and
# cited_sentences, so both must stand before the import.
from app import deep, web_search  # noqa: E402


def plan(state: Researched, runtime: Runtime[Deps]) -> dict:
    """The plan of a deep question: one model call that reads the question that stands alone. Whatever keeps
    it from giving three facets, the question is searched alone and the answer says why (``deep.plan``). A
    question the rewriting step called out of scope gets no plan and no web query: the writer still decides."""
    deps = runtime.context
    question = state.get("search_question") or state["question"]
    also, lang = state.get("also"), question_language(question)
    _tell(deps, "plan", "start")
    made, calls = None, []
    if state.get("in_scope") is False:
        why = "out_of_scope"
    elif deps.gone.is_set():
        why = "nobody_waiting"
    elif not deps.model.configured:
        why = "no_key"
    elif not deps.take():
        why = "daily_cap"
    else:
        reply = deps.model.plan(question, (also or {}).get("question"))
        calls = [_call("plan", reply)]
        made = deep.read_plan(reply.data) if reply.state == "ok" else None
        why = "ok" if made else (reply.state if reply.state != "ok" else "unreadable")
    made = made or deep.no_plan(question, also, lang, web=state.get("in_scope") is not False, written=state.get("web_queries"))
    _tell(deps, "plan", "done", facets=len(made["facets"]))
    note = {"plan": why, "facets": [facet["name"] for facet in made["facets"]], "rounds": 0, "corpus_searches": 0,
            "web_asked": 0, "opened": 0, "search_credits": 0, "extract_credits": 0, "floor": 0, "graded": 0, "grader": None,
            "kept": 0, "to_writer": 0, "web": None, "started": time.time()}
    return {"plan": {**made, "state": why}, "round": 0, "found": [], "web_notes": [], "deep": note, "calls": calls}


def deep_search(state: Researched, runtime: Runtime[Deps]) -> dict:
    """One round of a deep question's searches (``deep.search``): the stores for the question and every facet
    (a later round: for the facets left with nothing), the web queries Tavily's credits pay for, in the first
    round one Perplexity request with the plan's web queries, and the best pages of Tavily opened whole. What is
    new goes to the grader. The deep web is there when either service can be asked."""
    deps = runtime.context
    question = state.get("search_question") or state["question"]
    made, note, have = state["plan"], dict(state["deep"]), state.get("found") or []
    round_, lang, web = state.get("round", 0) + 1, question_language(question), deps.deep_web
    if deps.gone.is_set():          # the visitor stopped, or the route gave up: no store is searched, and the run ends
        return {"round": round_, "left": True}
    empty = deep.facets_without(have, len(made["facets"])) if round_ > 1 else []
    stores = deep.store_searches(made, question, state.get("also"), lang, round_, empty)
    tavily_why = "off" if web is None else web.paid_ready()
    perplexity_why = "off" if web is None else web.perplexity_ready()
    if state.get("in_scope") is False:
        tavily_why = perplexity_why = "out_of_scope"
    # why the question has no web: None when either service can be asked; else the word of the one that has a key
    why = None if tavily_why is None or perplexity_why is None else (
        tavily_why if perplexity_why in ("no_key", "off") else perplexity_why)
    note["web"] = note["web"] or why
    price = web_search.DEPTH_CREDITS["advanced"]
    queries = [] if tavily_why else deep.web_queries(made, round_, settings.DEEP_SEARCH_CREDITS - note["search_credits"],
                                                     note["web_asked"], price)
    other = (state.get("also") or {}).get("question")
    asking = [] if perplexity_why or round_ > 1 else deep.perplexity_queries(
        made, web_search.queries_for(question, lang, other, state.get("web_queries")))
    if not stores and not queries and not asking:
        return {"round": round_}                    # nothing more to search: the grader has nothing new
    _tell(deps, "corpus", "start", searches=len(stores))
    if queries or asking:
        _tell(deps, "web", "start", searches=len(queries) + (1 if asking else 0))
    words = web_search.words_that_matter(question, other, *made["other_names"])
    try:
        found, outcomes = deep.search(deps.retrieve, web if queries or asking else None, stores, queries, words, deps.gone,
                                      asking)
    except Unavailable:
        return {"round": round_, "error": "stores_unavailable"}
    outcomes = deep.tavily_first(outcomes)
    main = state.get("main") or next(evidence for n, evidence, _ in found if n == 0)
    lines_of = lambda issue: card_lines(issue, lang)        # noqa: E731
    if round_ == 1:                 # the floor: the question's own cards and passages, which the grader is not given
        have = deep.floor_of(found, lines_of)
        note["floor"] = len(have)
        if settings.ANSWER_KEEP_DRAFT:      # a developer's evaluation only: what a quick answer would be written from
            note["quick_sources"] = deep.marks_of(main)
    cards, passages, pages = deep.candidates_of(found, outcomes, round_, have, lines_of)
    pages = deep.cap_per_site(pages, have, web.sites.site_of if web is not None else (lambda host: host))
    room = settings.DEEP_GRADED - len(deep.beside_the_floor(have))
    if round_ == 1 and settings.DEEP_MORE_ROUNDS > 0:
        room -= settings.DEEP_GRADED // 5           # room kept for a later round's sources
    new = deep.to_grade(cards, passages, pages, max(0, room))
    _tell(deps, "corpus", "done", cards=sum(c["kind"] == "issue" for c in new), passages=sum(c["kind"] == "passage" for c in new))
    if queries or asking:
        _tell(deps, "web", "done", pages=sum(c["kind"] == "web" for c in new))
    _tell(deps, "reading", "start")
    opened, credits, _ = deep.open_pages(web, new, question, settings.DEEP_EXTRACT_CREDITS - note["extract_credits"], deps.gone)
    note.update({"rounds": round_, "corpus_searches": note["corpus_searches"] + len(found),
                 "web_asked": note["web_asked"] + len(queries), "opened": note["opened"] + opened,
                 "search_credits": note["search_credits"] + sum(o["note"]["credits"] for o in outcomes),
                 "extract_credits": note["extract_credits"] + credits})
    return {"found": have + new, "round": round_, "main": main, "deep": note,
            "web_notes": (state.get("web_notes") or []) + [o["note"] for o in outcomes]}


def deep_grade(state: Researched, runtime: Runtime[Deps]) -> dict:
    """The grader: one model call that reads the round's new sources, the floor excepted (``deep.floor_of``:
    it is kept already). When it cannot be asked, or its reply holds no grade, every source stays
    (``deep.not_graded``) and the answer says so. The note's "graded" and "kept" count the sources it read."""
    deps = runtime.context
    question = state.get("search_question") or state["question"]
    found, note, facets = state.get("found") or [], dict(state["deep"]), state["plan"]["facets"]
    lang = question_language(question)
    new = [candidate for candidate in found if "on" not in candidate]
    calls, why = [], "ok"
    if not new:
        why = note["grader"] or "ok"
    elif deps.gone.is_set():
        why = "nobody_waiting"
    elif not deps.model.configured:
        why = "no_key"
    elif not deps.take():
        why = "daily_cap"
    else:
        reply = deps.model.grade(question, [f"{facet['name']}: {facet[lang]}" for facet in facets], deep.graded(new, question))
        calls = [_call("grade", reply)]
        if reply.state != "ok":
            why = reply.state
        elif not deep.apply_grades(new, reply.data, len(facets)):
            why = "unreadable"
    if why != "ok":
        deep.not_graded(new)
    read = deep.beside_the_floor(found)
    note.update({"graded": len(read), "kept": len(deep.kept(read)),
                 "grader": why if note["grader"] in (None, "ok") else note["grader"]})
    _tell(deps, "reading", "done", opened=note["opened"], read=note["graded"], kept=note["kept"])
    return {"found": found, "deep": note, "calls": calls}


def deep_select(state: Researched, runtime: Runtime[Deps]) -> dict:
    """The sources that go to the writer, as the evidence the page shows (``deep.select``, ``deep.evidence_of``)."""
    found, note = state.get("found") or [], dict(state["deep"])
    chosen = deep.select(found, len(state["plan"]["facets"]))
    evidence, read, pages = deep.evidence_of(chosen, state["main"], note["started"])
    note["to_writer"] = len(chosen)
    web = {"results": pages, "note": deep.web_note(state.get("web_notes") or [], len(pages), note["opened"],
                                                    note["extract_credits"], note["web"])}
    return {"evidence": evidence, "read": read, "web": web, "deep": note}


# --------------------------------------------------------------------------- the graph
def _after_retrieve(state: ChatState) -> Literal["web_pages", "__end__"]:
    return END if state.get("error") else "web_pages"


def _after_contextualize(state: ChatState) -> Literal["plan", "retrieve"]:
    """A question asked in the deep mode, with the setting on, takes the deep nodes; any other, the quick ones."""
    return "plan" if settings.DEEP and state.get("mode") == "deep" else "retrieve"


def _after_deep_search(state: ChatState) -> Literal["deep_grade", "__end__"]:
    return END if state.get("error") or state.get("left") else "deep_grade"


def _after_deep_grade(state: ChatState) -> Literal["deep_search", "deep_select"]:
    """Once more, for the facets no kept source serves: only while a round is left and the grader has room."""
    facets = len((state.get("plan") or {}).get("facets") or [])
    found = state.get("found") or []
    again = (state.get("round", 0) <= settings.DEEP_MORE_ROUNDS and len(deep.beside_the_floor(found)) < settings.DEEP_GRADED
             and bool(deep.facets_without(found, facets)))
    return "deep_search" if again else "deep_select"


def _after_check(state: ChatState) -> Literal["verify", "__end__"]:
    """Only a structured answer that is shown is read again, and only with the setting on."""
    answer = state.get("answer") or {}
    return "verify" if settings.ANSWER_VERIFY and answer.get("format") == "structured" and answer.get("state") == "ok" else END


def build():
    graph = StateGraph(ChatState, context_schema=Deps)
    graph.add_node("contextualize", contextualize)
    graph.add_node("retrieve", retrieve)
    graph.add_node("web_pages", web_pages)
    graph.add_node("write", write)
    graph.add_node("check", check)
    graph.add_node("verify", verify)
    graph.add_node("plan", plan)
    graph.add_node("deep_search", deep_search)
    graph.add_node("deep_grade", deep_grade)
    graph.add_node("deep_select", deep_select)
    graph.add_edge(START, "contextualize")              # every question, a conversation's first one too
    graph.add_conditional_edges("contextualize", _after_contextualize)
    graph.add_edge("plan", "deep_search")
    graph.add_conditional_edges("deep_search", _after_deep_search)
    graph.add_conditional_edges("deep_grade", _after_deep_grade)
    graph.add_edge("deep_select", "write")
    graph.add_conditional_edges("retrieve", _after_retrieve)
    graph.add_edge("web_pages", "write")
    graph.add_edge("write", "check")
    graph.add_conditional_edges("check", _after_check)
    graph.add_edge("verify", END)
    return graph.compile()          # no checkpointer: see the module's note


GRAPH = build()
