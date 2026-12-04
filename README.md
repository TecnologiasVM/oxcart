<p align="center">
  <img src="docs/brand/oxcart-logo-c-stamp.svg" width="422" alt="Oxcart">
</p>

<div align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-lightgray" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Python-3.10%2B-blue" alt="Python 3.10+">
  <img src="https://img.shields.io/badge/Graph-Neo4j-008CC1" alt="Neo4j">
  <img src="https://img.shields.io/badge/Search-Weaviate-00cc66" alt="Weaviate">
  <img src="https://img.shields.io/badge/API-FastAPI-009688" alt="FastAPI">
  <img src="https://img.shields.io/badge/UI-Next.js-000000" alt="Next.js">
</div>

# Oxcart — a knowledge graph and retrieval system for Costa Rican philately

Ask about Costa Rican stamps; get an answer in which every sentence cites its catalogue card or page.

**Try it: [oxcart.chat](https://oxcart.chat).** How it works and how it was measured, on one page:
[oxcart.chat/how-it-works](https://oxcart.chat/how-it-works). The demo runs on free hosting tiers and sleeps when
nobody uses it; waking it takes about half a minute ([how it is run](docs/OPERATIONS.md)).

<p align="center">
  <img src="https://figures.oxcart.chat/readme/oxcart-first-screen.png" width="100%" alt="The first screen: the title, the question box, six stored example questions, and a plate of twenty stamps cropped from the scanned literature">
  <br><em>The first screen: the question box, stored examples, and a plate of stamps from the literature the demo searches.</em>
</p>

<p align="center">
  <img src="docs/pictures/oxcart-catalogue-answer.png" width="100%" alt="A catalogue question answered in two sentences, each with the mark of its source, and under it the two sources: a catalogue card and a page of a publication">
  <br><em>A catalogue question: a short answer, each sentence with the card or page it cites.</em>
</p>

<p align="center">
  <img src="docs/pictures/oxcart-evidence-graph.png" width="100%" alt="The same answer with Evidence open on the graph: the answer joined to the catalogue card it cites, with the card's printer, authorizing decree and stamps, and to the page it cites; under them the cards that were found and not cited, drawn dashed">
  <br><em>Evidence on the graph: what the answer cites, and what was found but not cited.</em>
</p>

<p align="center">
  <img src="https://figures.oxcart.chat/readme/oxcart-literature-answer-es.png" width="100%" alt="A literature question in Spanish, the page in Spanish: an answer of four sentences with three sources, and under it the figure of a cited page, a pair of stamps">
  <br><em>A literature question in Spanish: the answer, its sources, and the figure of a cited page.</em>
</p>

Pictures of the page as version 1.1 built it, running against the hosted stores: its answers were a few
sentences in one paragraph, with numbered marks. Since version 1.2 an answer is a summary and sections, with
lists and tables, and a mark says its source's id (`C1` a card, `L3` a passage); no picture of that has been
taken yet. The first and the last hold crops of the scanned literature and are served, as the page's figures
are, from the figures host.

## Results, in short

151 questions in Spanish and English: 80 on the catalogue, 41 on the literature, 30 out of scope. One run of
this version's code as it is served, on a development machine, against the hosted stores, on 4 December 2026,
except the first row, which is the catalogue lookup alone; the method, every table and every limit are in
[EVALUATION.md](EVALUATION.md), with the rule the run had to pass, the run of the day before without the
second check, and version 1.1's numbers beside them
([a structured answer, checked by quotes](EVALUATION.md#a-structured-answer-checked-by-quotes);
[the second check](EVALUATION.md#the-second-check-does-a-quote-state-its-sentence)).

| Measure | Result |
|---|---|
| Issue found: top-1 / top-3 accuracy | 29 of 32 (91%) / 32 of 32 held-out catalogue questions, through the lookup as served. The 32 were kept aside while the lookup was built, then reused, with the other 48, when the short vector it serves was chosen |
| Page found | A question counts when a page graded 2 (its passages hold the answer, or a clear, direct part of it) is among the passages shown, seven at most: 40 of 41 literature questions (98%). Of the 49 drafts, counting the 8 left out of the set because the pooled search results held no page that answers them: 40. The search is version 1.1's |
| Passages in both languages | 119 of the 121 catalogue and literature questions get passages in Spanish and in English among those shown, against 38 before the literature was searched in both |
| Catalogue answers: answer accuracy and faithfulness, graded by a model | 78 of 80 state the value the catalogue holds; in 65 of 80 every sentence is stated by its sources, the cards and pages it cites (a card is one issue's record in the Mena catalogue graph). Without the second check, the day before: 76 and 54. Version 1.1's shorter answers: 76 and 64 |
| Literature answers: agreement with a reference answer, graded by a model | Against a reference answer (an answer a model wrote from the pages it graded for that question), the judge's first pass: 11 of 41 agree with it on what the question asks, 26 in part (part of it, or only related facts). A second pass, told that detail the question did not ask for does not count: 18 of 41 give the thing asked. Without the second check, the day before: 15 and 23. Version 1.1: 10 and 20. In 24 of 41 every sentence is stated by its sources (10 without the second check; 24 in version 1.1) |
| Quotes that did not hold; sentences removed by each check | Every question of the run, out of scope and follow-ups too, list items and table rows counted as sentences. 6 of 712 quotes did not hold (four shorter than a quote may be, two not found in their source); their 6 sentences were removed, and 1 that repeated an earlier one, of 580 written. The second check read the 573 left and removed 106 (18.5 in 100): 82 that their quotes state only in part and 24 they do not state; 9 of the 106 were about another thing than their quotes. 56 of 131 answers lost a sentence to it; none was left with no sentence, and its call failed in none |
| Shown sentences stated by their sources, graded by a model | Of the 437 shown sentences of the catalogue, literature and out-of-scope answers, the judge marked 404 as stated by the sources they cite (92 in 100), 33 as stated in part and none as not stated. Without the second check: 430 of 525 (82 in 100), 92 in part, 3 not. Version 1.1: 283 of 320 (88 in 100), 37 in part |
| Out of scope: no written answer | 27 of 30 (90%) got no written answer; the writer is told to answer nothing outside the scope. The other 3 got an answer marked as part: `oos-009-en` (outside the scope), and `una-001-en` and `una-008-es` (about Costa Rican stamps, with no answer in the sources) |
| Cost per question (answer model only; embeddings and web search apart) | median 0.00162 USD, p95 0.00345 USD (mean 0.00188, max 0.00528): three model calls, the query rewriting (0.00018 USD), the answer (median 0.00092 USD), which reads up to seven passages, and the second check (median 0.00065 USD, mean 0.00082). Without the second check: median 0.00111, mean 0.00122 |
| Latency | On the development machine: evidence on the page, median 2.83 s, p95 3.38 s; checked answer, median 7.59 s, p95 18.85 s (without the second check: 5.29 s and 9.91 s). The call that writes takes 2.41 s at the median and 7.07 s at the 95th percentile; the second check 3.14 s and 10.82 s; the query rewriting 1.19 s (median) before the search. Through the public service, version 1.0 showed the evidence after 1.04 s (median); this version has not been measured there |

**Limits.** This version was measured in two runs of the same questions, one a day: the answer with the check
of the quotes alone (3 December 2026), and the answer as it is served, with the second check (4 December; the
table). One run cannot tell a difference of one or two questions from the spread between runs: on 24 November
2026, three runs of the code before version 1.1 gave 10, 10 and 10 literature answers in full and 77, 76 and
78 catalogue answers correct, and version 1.1's one run 10 and 76. **The second check costs answers in full,
time and money.** Without it 15 literature answers agreed in full with their reference and 23 gave the thing
asked; with it, 11 and 18. It removes sentences, some of them sentences a judge would mark as stated, and a
removed sentence is not written again. The checked answer is on the page after 7.59 s at the median where it
was 5.29 s, and after 18.85 s at the 95th percentile where it was 9.91 s; a question costs 0.00188 USD on
average where it cost 0.00122. **What it gives:** of the shown sentences, the judge marked 92 in 100 as stated
by the sources they cite, where it marked 82 in 100 without it and 88 in 100 in version 1.1's run; and every
sentence is stated by its sources in 65 of 80 catalogue answers and 24 of 41 literature answers, where the
first run had 54 and 10 and version 1.1 had 64 and 24. The second check is a model's judgment, by the model
that wrote the answer, and its instructions and effort were chosen on these same questions, against the
judge's marks of the first run's answers: the 92 in 100 is not a first look at it, and 33 shown sentences were
still marked as stated only in part. The two runs differ by the second check and by a new writing of every
answer; they do not separate the two. No answer was marked as written in another language
than its question (3 in version 1.1's run). The page found is counted among
seven passages where version 1.0 counted it among five. On 50 questions never used while the system was changed (the sealed set, made on 21 November 2026),
asked on 22 November 2026 once with the code of 21 November (commit `d27e269`) and once with the code of 22
November (commit `5dae0c1`, the short vector on), no literature answer agreed with its reference on what the
question asks (0 of 20 in both runs); 2 of 20 with `d27e269` and 4 of 20 with `5dae0c1` gave the thing asked; 17
and 18 of 20 catalogue answers were correct. Both runs are of code older than this version; the sealed set was
not run again, with version 1.1 or with this one. The grades,
and the literature gold (the pages that answer each question), are a model's and no person has checked them; a
second model gave the same grade to 39 of 45 pages of a blind sample. The catalogue questions were generated from
the same graph the answers read, so they test finding the issue, not the catalogue. The sets are small: one
question is 1.25 points of 80, about 2.4 of 41, about 3.1 of 32, about 3.3 of 30 and 5 of 20. The writer is told
to use only the evidence; a program tests that every quote of a sentence is in the card or passage it names,
and a model, not a person, judges whether those quotes state the sentence. A web part
changes from one asking to the next and has no reference answer to be graded against; the run of the table asks
for none, and in a trial of 26 real searches 28 of 35 shown web sentences were supported by the page they cite.

## A question, step by step

Oxcart answers questions about Costa Rican stamps, in Spanish or English, from two sources: the Mena catalogue,
held as a graph in Neo4j (819 issues, 2,764 stamps), and 41,126 passages of scanned philatelic literature, held
with their vectors in Weaviate. The literature is in both languages, and a question's vector brings back
passages of its own language almost only, so every question is searched in both. First, query rewriting: one
call to Claude Haiku 5.5 makes a follow-up stand alone and gives the question in the other language. Then the
question's vector (OpenAI `text-embedding-3-large`) finds the issue in the catalogue, while the literature is
searched once with each text (multi-query retrieval): the question's own five passages are always kept, up to
two of the other language's search are added, and the list is put in the order of reciprocal rank fusion
(RRF). Claude Haiku 5.5 writes the answer in the language of the question, as one reply of a fixed shape: a
summary first, then sections with lists and tables where the sources have that much. With every sentence,
list item and table row it types the words of the card or passage it rests on, and a sentence is shown only
if those words are found there. A passage is shown in its own language; nothing is translated. The steps are
a LangGraph graph in a FastAPI backend in Python; the page is Next.js and React in TypeScript.

```mermaid
flowchart TD
    Q(["Question<br/>in Spanish or English"]) --> R
    R["1 · Query rewriting<br/>every question: a follow-up made to stand alone,<br/>the question given in the other language too<br/><i>Claude Haiku 5.5</i>"] --> S
    S["2 · Searched<br/>both texts embedded in one request<br/><i>OpenAI text-embedding-3-large</i>"] --> C
    S --> L
    C["Catalogue<br/>a graph, 819 issues, by the question's vector<br/><i>Neo4j</i>"] --> E
    L["Literature<br/>41,126 passages, one search per language (multi-query retrieval):<br/>the question's five kept, up to two of the other language added,<br/>ordered by reciprocal rank fusion (RRF)<br/><i>Weaviate</i>"] --> E
    E(["Evidence<br/>up to 3 cards and 7 passages, shown first"]) --> W
    W["3 · Written with quotes<br/>a summary and sections, told to use only the evidence;<br/>each sentence with the words of its source<br/><i>Claude Haiku 5.5, a fixed reply shape</i>"] --> K
    K["4 · Checked twice<br/>a quote must be in its source,<br/>and must state its sentence<br/><i>no model, then Claude Haiku 5.5</i>"] --> A
    A(["Answer<br/>only sentences their quotes state"]) -.-> X
    X["5 · Searched on the web<br/>only when the sources cover part of a question, or none of it<br/><i>Tavily, then the same writer</i>"] -.-> B
    B(["From the web<br/>a block of its own, not from the catalogue or the literature"])
    style X stroke-dasharray: 5 5
```

Rounded: what is on the page. Square: a step in the backend. Dashed: a step for some questions only. Step 1
runs for every question, a conversation's first one too; when its call fails or is late the question is searched
as it was typed, in its own language only, and when one of the two literature searches fails the other's list is
used alone. The server keeps no question's text and no conversation between two requests: a conversation lives
in the browser. It holds in memory the vectors of the last 256 texts it searched (a question and its translation
are two), with no text, and keeps no answer. A language model writes the
answer and is told to use the evidence and nothing else. Two checks follow: a program finds each quote in the
card or passage it names, and then the model reads every sentence beside its quotes and the lines around them,
and a sentence they do not state in full is removed. The second is a model's judgment, not a proof; when its
call fails or is late the answer is shown with the first check alone, and the page says so. The writer reads more of a passage than the page
shows: up to 3,500 characters of the first three passages and 1,200 of the others, where the page shows 700 of
each. When the model says the evidence does not cover the question, the page says so and shows the evidence.

## Run it locally

You need Python 3.10+, Node.js 20+, a Neo4j database holding the graph, and a Weaviate instance holding the `Oxcart`
collection (Weaviate 1.32.4 locally, which `docker-compose.yml` starts; 1.40.5 hosted). The data itself is not
distributed; see [Data](#data).

```bash
git clone https://github.com/TecnologiasVM/oxcart.git
cd oxcart

# 1. configuration: copy the template and fill in the Neo4j and Weaviate settings
cp .env.example .env

# 2. backend dependencies, in a virtual environment
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
python -m pip install -r backend/requirements.txt
python -m pip install -e .           # the shared modules, as the oxcart package

# 3. frontend dependencies
cd frontend && npm ci && cd ..

# 4. start both servers, check them, stop them
python scripts/servers.py start
python scripts/servers.py status
python scripts/servers.py stop
```

Open <http://localhost:3000> for the question page, and <http://localhost:3000/research> for the First Issue
explorer. `GET /api/health` reports whether Neo4j and Weaviate are reachable.

Tests:

```bash
# what the workflow runs on every pull request: no database and no key needed
python -m pip install pytest
python -m pytest eval/tests oxcart/tests pipeline/first_issue_graph/tests backend/tests
cd frontend && npx playwright install chromium
npx playwright test                                                # the browser tests; the backend is mocked

# these need the stores
npx playwright test --config=playwright.shadow.config.ts           # the explorer's suite, needs both servers running
cd ../backend && python test_mena_backend.py                       # needs Neo4j (and Weaviate for evidence)
```

The two that need the stores last ran on 2026-11-18, on a clean Linux machine against the stores, and passed; they
have not run since. `servers.py` was tested on Linux. It is written to work on Windows and macOS and has not been
run there yet.

## What works today

What runs today is retrieval and, on top of it, a written answer whose every sentence quotes its source. The hosted demo is the
question page and the page on how it works; the explorer app for the 1863 First Issue runs locally and writes
no answer.

- **A domain graph in Neo4j** built from the Mena 2018 catalogue: issues, stamps, varieties, proofs, plates, and
  equivalences to Scott numbers.
- **A literature index in Weaviate**: 192,680 text chunks from 1,424 documents (journals, monographs, bulletins,
  catalogues). The documents were published from 1952 to 2025 and cover stamps from 1863 to 2025. See
  [docs/PHILATELIC_LITERATURE.md](docs/PHILATELIC_LITERATURE.md).
- **A First Issue evidence graph**: 653 passages from 296 documents linked to the 1863 First Issue and to its
  individual stamps by a rule-based linker, with no language model.
- **An explorer app** (`backend/`, `frontend/`): a FastAPI backend and a Next.js frontend with four views:
  Overview, Explore (the graph), Query (ask and read the evidence), and the Mena Catalogue by year. How it
  indexes, links and ranks, and how it was checked: [docs/EXPLORER.md](docs/EXPLORER.md).
- **A question page and the path behind it** (the site root, `POST /api/ask`): ask about any Costa Rican issue
  in Spanish or English and read the evidence, the catalogue issue and the passages of the literature. The
  conversation stays in the browser; there are no accounts. This is the page the hosted demo serves.
- **A written answer with checked quotes, as a graph** (`POST /api/chat`, `backend/app/answer_graph.py`, LangGraph).
  Five steps: `contextualize` is query rewriting, for every question (a follow-up becomes a question that
  stands alone, and the question is given in the other of Spanish and English), `retrieve` is the question path
  with the literature searched once per language (the question's own five passages kept, up to two of the other
  language added, the list ordered by reciprocal rank fusion), `write` asks the model for the answer as one
  JSON object (a summary, sections of paragraphs, lists, tables and notes, and what was not found), each
  sentence, item and row with the words of the source it rests on, `check` keeps those whose every quote
  is found in its source and drops the rest, and `verify` gives what is left to the model once more, each
  sentence beside its quotes, and drops those the quotes do not state in full.
  - *Why quotes typed by the model:* Anthropic's API refuses its citations feature together with a reply held
    to a shape, and another provider has no such feature. One format whose quotes a program checks can be asked
    of any writer; the writer stands behind a small interface (`backend/app/answer_format.py`). The answer
    served until version 1.1, a few sentences with the API's citations, is the other value of one setting
    (`ANSWER_FORMAT=flat`), with no build.
  - *What the check holds and does not:* a quote must be in the source it names, compared without case,
    accents, spaces and punctuation, with every number whole; it needs at least 12 letters or digits and two
    words; a quote of 24 characters or more also holds when 90 in 100 of its characters are found in one place,
    because the sources were read from scans. A sentence in another language than the question's, and one that
    says an earlier one again, are removed too. Headings, column names and the list of what was not found carry
    no quote. This check finds a quote; it does not tell whether the quote states the sentence
    ([backend/README.md](backend/README.md#the-written-answer-post-apichat)).
  - *Why a second check, by a model:* a quote can be in its source and not say what its sentence says. The
    sentence may say more than the quote, join two quotes into a claim neither makes, or say what the sources
    do not say beside a quote about something else. No program finds that, so one more call to the same model
    is given every kept sentence with its quotes, each quote with about 400 characters of its source before
    and after it, and returns for each, in a fixed shape with no free text, whether that text states it (yes,
    partly, no) and whether it is about the same thing. Only "yes" and the same thing stay. A statement about
    what the sources do not say goes in the list of what was not found, which carries no quote. If the call
    fails or is late, the answer is shown with the first check alone and "How it was made" says so; one
    setting, `ANSWER_VERIFY=off`, turns the call off with no build. It is a model's judgment, by the model
    that wrote the answer: it also removes sentences a judge marks as stated, and keeps some a judge marks
    as stated in part ([EVALUATION.md](EVALUATION.md#the-second-check-does-a-quote-state-its-sentence)).
  - *Why a graph:* each step is given only the part of the state it declares. The earlier turns of a conversation
    come from the browser, so they are a visitor's text, and `contextualize` is the only step that receives them;
    the step that writes the answer gets the question that stands alone and the evidence. Each step's result is
    sent as it ends, so the evidence arrives as fast as before and the answer follows.
  - *Why no checkpointer:* a conversation lives in the visitor's browser, which sends its last three turns with a
    follow-up. The server keeps no question's text and no conversation between two requests (in memory it holds
    the vectors of the last 256 texts it searched, with no text, and no answer), so no visitor's text stays in its memory
    and nothing of a conversation is lost when the service sleeps.
  - *What it does not do:* no step grades the evidence, none retrieves a second time, and there is no scope
    router; a rule in the model's instructions stands in for the last. What was measured for them is under
    [Future work](#future-work).
- **A web part, on at the hosted demo and off by default in the code** (`POST /api/chat/web`,
  `backend/app/web_step.py`). When the catalogue and the literature do not cover an in-scope question, or answer
  part of it, the page can add a short part written from one web search, in a marked block of its own under the
  answer, with the pages it cites.
  - *How it is asked:* the write call says which of three things happened (outside the scope, not covered,
    part only). The answer from our sources comes first; the page then asks for the web part in a request of
    its own, with a ticket the backend signed. Making that ticket can hold the answer back by one read of the
    search service's usage (its timeout is 4 s), at most once in five minutes, and only for an answer that
    asks for the web.
  - *Scope, and what a search holds:* the writer is told to mark a question outside the scope, which then gets
    no answer and no ticket. The mark is the model's judgment: in the published run one question outside the
    scope got a part answer, and with it a ticket ([EVALUATION.md](EVALUATION.md#as-served-two-runs-of-the-whole-set-with-the-web-setting-on)).
    The search query is the question as it was searched (for a follow-up, as the rewrite step wrote it) and
    fixed words: nothing of an answer a model wrote is in it, and nothing a model writes becomes a link.
  - *Two settings turn it on:* `ASK_WEB` on the backend (with a search key) and `NEXT_PUBLIC_WEB` in the page's
    build. A page built without the second ignores the ticket and makes no request, so a search can only start
    from a page whose privacy details name the search service.
  - *Measured before it was turned on,* on the development questions
    ([EVALUATION.md](EVALUATION.md#a-web-part-three-markers-and-a-trial-with-real-searches)): a web sentence can
    be checked against the page it cites, not for being right.
- **A test set and a retrieval evaluation** (`eval/`, [EVALUATION.md](EVALUATION.md)): 151 questions in Spanish
  and English, and a measured choice of a 41,126-passage subset of the literature index that answers more of them
  than the full index does. The gold for the literature questions is judged by a model, not yet by a person.
- **A catalogue lookup for any issue** (`oxcart/catalogue_lookup.py`): finds the issue a question
  is about, in Spanish or English, with no language model. The question path calls it for every question.

The corpus, the databases and the page images are **not in this repository**; see [Data](#data).

More:

- [EVALUATION.md](EVALUATION.md): what was measured, on which questions, and how far the numbers can be trusted.
- [docs/EXPLORER.md](docs/EXPLORER.md): the First Issue explorer, its linker, its graph and its checks.
- [docs/OPERATIONS.md](docs/OPERATIONS.md): the hosted demo's hosts, limits, web search and spend.
- [backend/README.md](backend/README.md): the API, its settings, its tests and its image.
- [frontend/README.md](frontend/README.md): the page.

## Future work

Not built. No order and no date.

- **The literature answers.** What was measured ([EVALUATION.md](EVALUATION.md#what-was-tried-to-raise-the-literature-answers)):
  - *The right pages and more of their text, together, move them.* Given passages of pages known to answer, at up
    to 4,000 characters each, the writer gives what is asked for 21 to 27 of 41 questions, against 14 to 19 as
    served. No search can know those pages; the figure says what better evidence would be worth.
  - *Either one alone does not.* More text of the passages the search finds (2,000 or 4,000 characters) changes
    nothing, and the right pages at 700 characters give about three more answers in full.
  - *A stronger writer* on the same evidence agrees in full more often (15 or 16 of 41 against 10 to 12) at about
    fifteen times the cost of a question, and gives what is asked about as often.
  - *A step that grades the evidence and may search once more* came nearest among what could be served (about
    three more answers in full) for 60% more cost and a later first line on the page. It was not kept.
  - *Showing more of a passage than 700 characters* on the page is a decision about the publications, not a
    technical one. Since version 1.2 the writer reads up to 3,500 characters of the first three passages and
    1,200 of the others; the page still shows 700 of each, so a quote can come from a part of a passage that
    the page does not show. The quote itself is shown, and the passage says how much of it was read.
- **A review of the grades by a person.** The gold of the literature questions and the grades of the written
  answers are a model's.
- **The web to complete more answers.** Today one search adds a short part under an answer that the sources
  cover in part or not at all.
- **A photo of a stamp as the question.**
- **Reading the source PDFs again.** Not measured: the literature's text was extracted once.
- **A picture of the stamp on a catalogue answer.** No catalogue card has one today.
- **Spanish answers that keep English words.** A Spanish answer at times keeps a date or a name in the English of
  the passage it cites, and a few catalogue acts keep an English body's name inside their number.
- **The explorer beyond the First Issue.** The question page takes any Costa Rican stamp question; the explorer's
  graph views cover the 1863 First Issue only.
- **Timeouts inside the store clients, and a bound on concurrent chats.** A question's deadline stops waiting for
  a store, not a call already under way: the vector store's client has its own timeouts, the graph's driver has
  none set, and the catalogue has four threads and the literature eight.
- **The web usage read off the answer's path.** Today it can hold back the answer that makes it (above).
- **Judging the exact evidence the writer received, and the excerpts shown.** The answer judge reads a card's
  whole record, where the writer reads selected lines; a page's grade counts for any passage of that page, where
  the page shows 700 characters of it.
- **A run manifest, with retries, for every published run:** the commit, the settings, the collection, and each
  question's attempts and failures.
- **A small redistributable fixture** to run the whole path end to end from this repository.
- **A set of questions written by collectors.**

## Stack

| Layer | What the code uses | Where |
|---|---|---|
| Graph | Neo4j, queried with Cypher | `neo4j_utils/`, `pipeline/first_issue_graph/`, `oxcart/` |
| Search | Weaviate 1.32.4 locally (docker-compose), 1.40.5 hosted. The question page: vector search (`near_vector`) with OpenAI `text-embedding-3-large` vectors (3,072 dimensions) made by the backend, the literature once with the question and once with its text in the other language; the backend keeps the question's five passages, adds up to two of the other list and orders them by reciprocal rank fusion; keyword search (BM25) when no embedding can be made. The explorer: keyword search (BM25) by default, with a `hybrid` pass when an OpenAI key is set | `backend/app/ask_service.py`, `oxcart/retrieve.py`, `docker-compose.yml` |
| API | FastAPI, Pydantic v2 | `backend/requirements.txt` |
| Written answer | Claude Haiku 5.5 through Anthropic's API, its reply held to a JSON schema; the quotes checked by a program, then each sentence read beside its quotes by the model; the steps as a LangGraph graph | `backend/app/answer_format.py`, `backend/app/answer_model.py`, `backend/app/answer_graph.py` |
| Web part (off by default; on at the hosted demo) | Tavily's search API: one basic search of five results; the part written by the same model, with citations | `backend/app/web_step.py` |
| UI | Next.js, React, TypeScript, Cytoscape | `frontend/package.json` |
| Tests | Playwright for the page (the backend mocked) and for the explorer (against the stores); pytest for the question path, the eval, the catalogue lookup and the linker | `frontend/tests-e2e/`, `frontend/tests/`, `backend/tests/`, `eval/tests/`, `oxcart/tests/`, `pipeline/first_issue_graph/tests/`, `tests/` |
| Parsing | Dolphin | `third_party/dolphin/` |
| Earlier prototype and catalogue parsing | LangChain, Gradio | `pipeline/mena_stamp_agent.py`, `notebooks/`, `neo4j_utils/neo4j_gradio_VIS.py` |

## Repository map

| Path | What it holds |
|---|---|
| `backend/` | The API (FastAPI): the question path and the explorer's routes, its tests and its Dockerfile. See its [README](backend/README.md). |
| `frontend/` | The page (Next.js): the question page and the explorer under `/research`. See its [README](frontend/README.md). |
| `oxcart/` | The modules the backend and the eval share, as a Python package: settings, the catalogue lookup, retrieval. Installed with `python -m pip install -e .`. |
| `eval/` | The evaluations: retrieval (measures, search arms, the catalogue question generator, pooling, page judging, scoring) and the written answers (`chat_arm.py`, `answer_judge.py`). Results and method in [EVALUATION.md](EVALUATION.md). |
| `scripts/` | `with-key.sh`: runs one command with keys taken from the machine's secret store, without writing them to a file. `load_cluster.py`: rebuilds the literature collection on a Weaviate Cloud cluster from an export. `servers.py`: starts, checks and stops the backend and the frontend on this machine. |
| `neo4j_utils/` | Loading the Mena catalogue into Neo4j, indexes, search, and a Cypher cookbook. |
| `pipeline/` | Parsing, chunking, enrichment and indexing of the literature; catalogue parsing. `pipeline/first_issue_graph/` holds the First Issue graph build and linker; start with its [README](pipeline/first_issue_graph/README.md); the audit of the First Issue evidence graph is its [EVALUATION.md](pipeline/first_issue_graph/EVALUATION.md). |
| `notebooks/` | Research notebooks, without outputs, including the earlier Gradio question-answering prototype. |
| `third_party/dolphin/` | The Dolphin document parser (ByteDance, MIT). |
| `docs/` | The explorer ([EXPLORER.md](docs/EXPLORER.md)), how the hosted demo is run ([OPERATIONS.md](docs/OPERATIONS.md)), the literature catalogue and working notes. |
| `tests/` | Tests for the pipeline modules. |

## Data

This repository holds code and documentation. It does not hold the scanned literature, its extracted text, the page
images, the Weaviate collection or the Neo4j database. Without them the app starts and reports the stores as
unreachable.

Two facts about the literature index that anything built on it must respect:

- Every stored vector is the `text-embedding-3-large` embedding of the word `Oxcart`, a space, and the passage
  text: the collection name was prepended when the collection was first vectorized. Questions are embedded as they
  are, without that prefix, and the evaluation was measured that way.
- Many passages are stored several times as growing prefixes of one another. Collapsing them (keep the longest
  copy per document) takes the index from 192,680 to 94,116 passages and improves keyword search; see
  [EVALUATION.md](EVALUATION.md).

## License

MIT, see [LICENSE](LICENSE).

It includes code from [Dolphin](https://github.com/bytedance/Dolphin) (MIT, Copyright 2025 ByteDance Ltd. and/or its
affiliates). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the files and the original license.

## Acknowledgments

- [Dolphin](https://github.com/bytedance/Dolphin) for PDF structure extraction
- [Neo4j](https://neo4j.com/) and [Weaviate](https://weaviate.io/)
- The authors and editors of the philatelic literature this work indexes

<div align="center">
  <i>Built for stamp history, scholarship, and collectors.</i>
</div>
