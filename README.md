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
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-first-screen.png" width="100%" alt="The first screen on a desktop: the bar, the title, the question box with the privacy link, the deep research switch and the button that sends inside it, stored example questions, and a plate of twenty stamps cropped from the scanned literature">
  <br><em>The first screen: the question box with its tools inside, stored examples, and a plate of stamps from the literature the demo searches.</em>
</p>

<p align="center">
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-stored-answer-evidence.png" width="100%" alt="A stored answer on a desktop with Evidence beside it: the question with its marks (stored answer and its day, advanced, cancellations, deep research), the answer's summary and first section, each sentence followed by the marks of its sources, and Evidence open on the graph: the answer joined to the five passages it cites and, under them, a catalogue card that was found and not cited, drawn dashed">
  <br><em>A stored answer with Evidence beside it. The answer was written once, in deep research mode, and is opened without a search; the graph shows what it cites and what was found but not cited.</em>
</p>

<p align="center">
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-phone-first-screen-es.png" width="32%" alt="The first screen on a phone, in Spanish: eight stamps cropped from the scanned literature, then the title, the lead and the question box">
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-phone-stored-answer-es.png" width="32%" alt="A stored answer on a phone, in Spanish: the question with its marks (stored answer and its day, basic, deep research) and the beginning of the answer, each sentence followed by the marks of its sources">
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-phone-evidence-es.png" width="32%" alt="Evidence on a phone, in Spanish, in the thread's place: the graph hanging from the answer, with a catalogue card, its printer, the documents that authorized it and its stamps, then the passages the answer cites">
  <br><em>On a phone, in Spanish: the first screen; a stored answer, written once in deep research mode and opened without a search; and its evidence, which takes the thread's place.</em>
</p>

Pictures of the public page as version 1.6.0 built it, captured on 6 December 2026 in a headless browser:
stored examples were opened and no question was asked. The two answers are stored answers, written on
5 December 2026; no person read them. All five pictures are served from the figures host, as the page's
figures are: the first screens hold crops of the scanned literature, and the answers are written from it.

## Results, in short

151 questions in Spanish and English: 80 on the catalogue, 41 on the literature, 30 out of scope. One run of
this code with two writers in order, an OpenAI model (`gpt-6.1-terra`) first and Claude Haiku 5.5 behind it,
on a development machine, against the hosted stores, on 4 December 2026, except the first row, which is the
catalogue lookup alone; the method, every table and every limit are in [EVALUATION.md](EVALUATION.md), with
the rule the run had to pass and, beside it, two runs: an earlier one of the same two writers, in which the
first was given the instructions Claude Haiku 5.5 has and answered in a few sentences, and the run of version
1.2.0, where Claude Haiku 5.5 wrote
([two writers](EVALUATION.md#two-writers-an-openai-model-first);
[a structured answer, checked by quotes](EVALUATION.md#a-structured-answer-checked-by-quotes);
[the second check](EVALUATION.md#the-second-check-does-a-quote-state-its-sentence)). In the run of this
table the first writer is told to give every fact of the evidence that bears on the question; it wrote every
answer of the run.

**Which model writes on the hosted demo.** The hosted demo's first writer is `gpt-6.2-sol` at reasoning
effort `low`: two settings on the host. It was chosen by reading: three writers answered nine questions once
each, no judge. It was not measured on the 151 questions: every number of the written answers in the table
below is `gpt-6.1-terra`'s run. Both checks read every answer, whoever writes it. The three writers' totals, and a
look of five questions through the public service, are in the Limits under the table and in
[EVALUATION.md](EVALUATION.md#the-hosted-demos-first-writer-chosen-by-reading-not-measured).

| Measure | Result |
|---|---|
| Issue found: top-1 / top-3 accuracy | 29 of 32 (91%) / 32 of 32 held-out catalogue questions, through the lookup as served. The 32 were kept aside while the lookup was built, then reused, with the other 48, when the short vector it serves was chosen |
| Page found | A question counts when a page graded 2 (its passages hold the answer, or a clear, direct part of it) is among the passages shown, seven at most: 40 of 41 literature questions (98%). Of the 49 drafts, counting the 8 left out of the set because the pooled search results held no page that answers them: 40. The search is version 1.1's |
| Passages in both languages | 120 of the 121 catalogue and literature questions get passages in Spanish and in English among those shown, against 38 before the literature was searched in both |
| Catalogue answers: answer accuracy and faithfulness, graded by a model | 80 of 80 state the value the catalogue holds; in 75 of 80 every sentence is stated by its sources, the cards and pages it cites (a card is one issue's record in the Mena catalogue graph). The earlier run of the two writers, with short answers: 80 and 79. Version 1.2.0, Claude Haiku 5.5 writing: 78 and 65 |
| Literature answers: agreement with a reference answer, graded by a model | Against a reference answer (an answer a model wrote from the pages it graded for that question), the judge's first pass: 16 of 41 agree with it on what the question asks, 24 in part (part of it, or only related facts), 1 got no written answer. A second pass, told that detail the question did not ask for does not count: 22 of 41 give the thing asked. In 35 of 41 every sentence is stated by its sources. The earlier run, with short answers: 16 in full, 21 and 36. Version 1.2.0: 11 in full, 18 give the thing asked, 24 with every sentence stated |
| Quotes that did not hold; sentences removed by each check | Every question of the run, out of scope and follow-ups too, list items and table rows counted as sentences. None of the 1,248 quotes failed, and the first check removed none of the 732 sentences written. The second check read the 732 and removed 18 (2.5 in 100), each stated only in part by its quotes, in 16 answers; none was left with no sentence. Its call failed in none. The earlier run, with short answers: no quote of 435 failed, and the second check removed 6 of 281. Version 1.2.0: 6 of 712 quotes did not hold, and the second check removed 106 of 573 |
| Shown sentences stated by their sources, graded by a model | Of the 675 shown sentences of the catalogue and literature answers, the judge marked 662 as stated by the sources they cite (98.1 in 100), 13 as stated in part and none as not stated. The earlier run, with short answers: 262 of 266 (98.5 in 100), 4 in part. Version 1.2.0: 404 of 437 (92 in 100), 33 in part |
| Length and form of a shown answer | A literature answer shows 179 words at the median (32 to 568): 22 of the 40 written have 150 to 350 words, 14 fewer and 4 more; 31 have two to four sections and 19 a list or a table. A catalogue answer, to a question that asks one fact, shows 54 words at the median (25 to 142); 20 of 80 hold a list or a table. The earlier run: 90 and 12 words. Version 1.2.0: 127.5 and 48 |
| Out of scope: no written answer | 30 of 30 got no written answer; the writer is told to answer nothing outside the scope. Version 1.2.0: 27 of 30 |
| Cost per question (model calls only; embeddings and web search apart) | median 0.00878 USD, p95 0.01918 USD (mean 0.01000, max 0.03469): three model calls, the query rewriting (0.00018 USD), the answer by `gpt-6.1-terra` (median 0.00788 USD, mean 0.00899), which reads up to seven passages, and the second check (median 0.00081 USD, mean 0.00104). The earlier run, with short answers: median 0.00497, mean 0.00572. Version 1.2.0, Claude Haiku 5.5 writing: median 0.00162, mean 0.00188 |
| Latency | On the development machine: evidence on the page, median 2.92 s, p95 3.84 s; checked answer, median 16.62 s, p95 42.96 s (the earlier run, with short answers: 6.97 s and 21.73 s; version 1.2.0: 7.59 s and 18.85 s). The call that writes takes 10.54 s at the median, 29.68 s at the 95th percentile and 55.4 s at most, of the 60 it is allowed; the second check 3.61 s and 9.92 s; the query rewriting 1.04 s (median) before the search. Through the public service, version 1.0 showed the evidence after 1.04 s (median); this version has not been measured there (five questions were looked at: the Limits below) |

**Limits.** The table is one run, and one run cannot tell a difference of one or two questions from the
spread between runs: on 24 November 2026, three runs of the code before version 1.1 gave 10, 10 and 10
literature answers in full and 77, 76 and 78 catalogue answers correct. **What the first writer gives:**
beside version 1.2.0's run, where Claude Haiku 5.5 wrote, 16 literature answers in full against 11, 22 that
give the thing asked against 18, 80 catalogue answers correct against 78, and 98.1 in 100 of the shown
sentences marked as stated by their sources against 92. **What the fuller answers cost.** The first writer
was run twice. Given the instructions Claude Haiku 5.5 has, it answered in a few sentences: 90 words at the
median for a literature answer and 12 for a catalogue answer. Told instead to give every fact of the evidence
that bears on the question, with a higher reasoning effort and the provider's setting for longer replies, it
shows 179 and 54. Beside the short answers: the same 16 literature answers in full and the same 80 catalogue
answers correct; 13 shown sentences marked as stated only in part where there were 4, of two and a half times
as many sentences (675 against 266), and 75 catalogue answers with every sentence stated where there were 79;
a question costs 0.0100 USD on average where it cost 0.00572, and 0.00188 in version 1.2.0; the answer is on
the page after 16.62 s at the median and 42.96 s at the 95th percentile, where it was 6.97 s and 21.73 s.
The fuller answers did not agree more often with their references; they say more, and the judge marked 98.1
in 100 of what they show as stated by its sources. **What to hold against it:** whether a reader is better served by the fuller answer
was not asked of a person, and nobody read the answers. Four literature answers are longer than the 350
words the instructions name. The three changes were made together, so the run does not say what each did.
The judge is a model of the same provider as the first writer, which may favour it; no second judge read the
run. The first writer wrote every answer, so the run says nothing of the answers a visitor gets when it
cannot write: those are Claude Haiku 5.5's, measured in version 1.2.0's run (11 in full, 78 correct, 92 in
100). Its slowest reply took 55.4 of the 60 seconds it is allowed. Its reasoning effort, `medium`, was chosen
on six questions asked once at each of three efforts, by how many sentences the checks kept.
**The hosted demo's writer.** The hosted demo's first writer is `gpt-6.2-sol` at reasoning effort `low`: two
settings on the host. It was chosen by reading: three writers answered nine questions once each, no judge
(five long questions kept outside this repository, two literature and two catalogue questions of the test
set). Over the nine, `gpt-6-luna` at effort `medium` showed 996 words and kept 37 of the 44 units it wrote
after both checks, its writing call took 12.6 s at the median and a question cost 0.0028 USD on average;
`gpt-6.1-terra` at `medium`: 1,124 words, 52 of 53 units, 20.3 s, 0.0129 USD; `gpt-6.2-sol` at `low`: 1,298
words, 50 of 52 units, 9.4 s, 0.0202 USD. No answer of the 27 was late or cut. That is one answer a question,
no judge marked them, and nobody compared the answers with their sources. It was not measured on the 151
questions: every number of the written answers in the table is `gpt-6.1-terra`'s run, and how the demo's
answers would score there is not known. Both checks read every answer, whoever writes it. A look through the public service on 4
December 2026, five questions once each, is a look and not a measurement: `gpt-6.2-sol` wrote the four
answers and none for the question out of scope, the checks removed no sentence of the 23 written, none went
to Claude Haiku 5.5, and the checked answer was on the page after 10.0 to 34.8 s
([EVALUATION.md](EVALUATION.md#the-hosted-demos-first-writer-chosen-by-reading-not-measured)).
The second check costs answers in full, time and money, as measured in version
1.2: without it, with Claude Haiku 5.5 writing, 15 literature answers agreed in full and the answer came
after 5.29 s at the median. It is a model's judgment, by Claude Haiku 5.5, and its instructions and effort
were chosen on these same questions, against the judge's marks of that model's answers; with this writer it
removed 18 sentences of 732, and the run does not say how many it should have. No answer was marked as written in another language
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
and a model, not a person, judges whether those quotes state the sentence. A web page
changes from one day to the next and no person has checked it, and no reference answer was written with the
web in mind; the run of the table was made without the web. In the one run made with it, Claude Haiku 5.5
writing, 14 of 41 literature answers and no catalogue answer cite a web page, and the judge marked 20 of the
23 shown sentences that cite one as stated by the text read of the page
([EVALUATION.md](EVALUATION.md#the-web-inside-the-answer)).

## A question, step by step

Oxcart answers questions about Costa Rican stamps, in Spanish or English, from two sources: the Mena catalogue,
held as a graph in Neo4j (819 issues, 2,764 stamps), and 41,126 passages of scanned philatelic literature, held
with their vectors in Weaviate. The literature is in both languages, and a question's vector brings back
passages of its own language almost only, so every question is searched in both. First, query rewriting: one
call to Claude Haiku 5.5 makes a follow-up stand alone and gives the question in the other language. Then the
question's vector (OpenAI `text-embedding-3-large`) finds the issue in the catalogue, while the literature is
searched once with each text (multi-query retrieval): the question's own five passages are always kept, up to
two of the other language's search are added, and the list is put in the order of reciprocal rank fusion
(RRF). A model writes the answer in the language of the question, as one reply of a fixed shape: a
summary first, then sections with lists and tables where the sources have that much. Two writers stand in
order: an OpenAI model writes first, told to give every fact of the evidence that bears on the question, and
when it cannot (no key, no credit, a limit, an error, a late or
unfit reply, or its answers for the day written), Claude Haiku 5.5 writes the same answer from the same
sources. With every sentence, list item and table row the writer types the words of the card or passage it
rests on, and a sentence is shown only if those words are found there and, read once more by Claude Haiku
5.5, state it. With a search key on the backend, one web search runs beside the stores for a question in
scope, and the pages it keeps are sources of the same answer, cited and checked the same way and marked as
web pages: read by AI, not checked by a person. A second mode, deep research, is turned on by a switch in
the question box, for one question at a time: a plan of the question's facets, more searches, web pages
opened whole, a grader and a longer answer ([below](#what-works-today)). A passage is shown in its own language; nothing is translated. The steps are a LangGraph
graph in a FastAPI backend in Python; the page is Next.js and React in TypeScript.

```mermaid
flowchart TD
    Q(["Question<br/>in Spanish or English"]) --> R
    R["1 · Query rewriting<br/>every question: a follow-up made to stand alone,<br/>the question given in the other language too<br/><i>Claude Haiku 5.5</i>"] --> S
    S["2 · Searched<br/>both texts embedded in one request<br/><i>OpenAI text-embedding-3-large</i>"] --> C
    S --> L
    C["Catalogue<br/>a graph, 819 issues, by the question's vector<br/><i>Neo4j</i>"] --> E
    L["Literature<br/>41,126 passages, one search per language (multi-query retrieval):<br/>the question's five kept, up to two of the other language added,<br/>ordered by reciprocal rank fusion (RRF)<br/><i>Weaviate</i>"] --> E
    E(["Evidence<br/>up to 3 cards and 7 passages, shown first"]) --> W
    R -.-> X
    X["3 · Searched on the web<br/>one search beside the two stores, for a question in scope;<br/>its pages are sources W1, W2…, after the cards and the passages<br/><i>Tavily</i>"] -.-> W
    W["4 · Written with quotes<br/>a summary and sections, told to use only the evidence;<br/>each sentence with the words of its source<br/><i>an OpenAI model first, Claude Haiku 5.5 behind it; one reply shape</i>"] --> K
    K["5 · Checked twice<br/>a quote must be in its source,<br/>and must state its sentence<br/><i>no model, then Claude Haiku 5.5</i>"] --> A
    A(["Answer<br/>only sentences their quotes state"])
    style X stroke-dasharray: 5 5
```

Rounded: what is on the page. Square: a step in the backend. Dashed: a step for some questions only. Step 1
runs for every question, a conversation's first one too; when its call fails or is late the question is searched
as it was typed, in its own language only, and when one of the two literature searches fails the other's list is
used alone. The server keeps no question's text and no conversation between two requests: a conversation lives
in the browser. It holds in memory the vectors of the last 256 texts it searched (a question and its translation
are two), with no text, and keeps no answer. One thing can be stored, and not by the server: where the page
offers thumbs up and thumbs down under an answer, a mark a visitor sends is kept with its question and its answer
by a function of the page's host ([how](frontend/README.md#marks-on-an-answer)). A language model writes the
answer and is told to use the evidence and nothing else. Two checks follow: a program finds each quote in the
card or passage it names, and then Claude Haiku 5.5 reads every sentence beside its quotes and the lines around them,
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
    to a shape, and that feature is one provider's. One format whose quotes a program checks can be asked
    of any writer, and here it is asked of two, of two providers; each stands behind a small interface
    (`backend/app/answer_format.py`). The answer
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
    do not say beside a quote about something else. No program finds that, so one more call, always to Claude
    Haiku 5.5, is given every kept sentence with its quotes, each quote with about 400 characters of its source before
    and after it, and returns for each, in a fixed shape with no free text, whether that text states it (yes,
    partly, no) and whether it is about the same thing. Only "yes" and the same thing stay. A statement about
    what the sources do not say goes in the list of what was not found, which carries no quote. If the call
    fails or is late, the answer is shown with the first check alone and "How it was made" says so; one
    setting, `ANSWER_VERIFY=off`, turns the call off with no build. It is a model's judgment, not a proof:
    by another provider's model than the writer when the OpenAI model wrote the answer, and by the model that
    wrote it when Claude Haiku 5.5 did. It also removes sentences a judge marks as stated, and keeps some a
    judge marks as stated in part ([EVALUATION.md](EVALUATION.md#the-second-check-does-a-quote-state-its-sentence)).
  - *Why two writers in order:* in one run of the test questions the first writer's answers agreed more often
    with their references and lost almost no sentence to the checks, at five times the cost of a question
    ([EVALUATION.md](EVALUATION.md#two-writers-an-openai-model-first)). Its instructions differ from Claude
    Haiku 5.5's in one paragraph: given the same one on length it answered in a few sentences, so its own
    names what to give (every fact of the evidence that bears on the question, the fact asked first, a list
    or a table where the sources enumerate) and not a number of words to reach. It is allowed 60 seconds,
    and the evidence is on the page while it writes. Only the writing call was given to
    it; query rewriting and the second check stay on Claude Haiku 5.5. The first writer has its own key, its own count of
    answers a day (`PREMIUM_LIMIT_PER_DAY`, 50) and one try: on any failure Claude Haiku 5.5 writes that
    answer, and after "no credit" or a refused key the first is not called for an hour. If both fail the page
    shows the evidence alone. "How it was made" names the model that wrote each answer and, when it was the
    second, says why. With `PREMIUM_MODEL` or its key unset, Claude Haiku 5.5 writes, as in version 1.2.0.
    The hosted demo's first writer is `gpt-6.2-sol` at reasoning effort `low` (two settings on the host),
    chosen by reading three writers' answers to nine questions and not measured on the 151 questions; the
    run named above is `gpt-6.1-terra`'s ([EVALUATION.md](EVALUATION.md#the-hosted-demos-first-writer-chosen-by-reading-not-measured)).
  - *Which provider receives what:* query rewriting sends the question and, for a follow-up, the turns it
    follows to Anthropic. The search sends the question and its translation to OpenAI, for their vectors. The
    writing call sends the question and the cards and passages shown (of a passage, what the writer reads:
    up to 3,500 characters of the first three and 1,200 of the others) to OpenAI when the first writer
    writes, and to Anthropic when Claude Haiku 5.5 does; when the first fails after it was asked, both
    received them. The second check sends the question, the kept sentences and their quotes, each with about
    400 characters of its source around it, to Anthropic. With the web on, the question as it was searched goes to
    Tavily; the text read of the pages kept goes with the cards and the passages to the provider that
    writes, and what an answer quotes of a page to Anthropic for the second check. The call to OpenAI that writes asks that
    the reply not be stored (`store: false`).
  - *Why a graph:* each step is given only the part of the state it declares. The earlier turns of a conversation
    come from the browser, so they are a visitor's text, and `contextualize` is the only step that receives them;
    the step that writes the answer gets the question that stands alone and the evidence. Each step's result is
    sent as it ends, so the evidence arrives as fast as before and the answer follows.
  - *Why no checkpointer:* a conversation lives in the visitor's browser, which sends its last three turns with a
    follow-up. The server keeps no question's text and no conversation between two requests (in memory it holds
    the vectors of the last 256 texts it searched, with no text, and no answer), so no visitor's text stays in its memory
    and nothing of a conversation is lost when the service sleeps.
  - *What it does not do, in the quick mode:* no step grades the evidence, none retrieves a second time, and
    there is no scope router; a rule in the model's instructions stands in for the last. What was measured
    for them is under [Future work](#future-work). The deep mode, below, plans, grades and can search once
    more.
- **The web inside the answer, on when the backend has a search key** (`backend/app/web_search.py`). Every
  question that is not called out of scope is searched on the web once, beside the two stores, and the pages
  kept are sources of the same answer: W1, W2…, after the cards and the passages.
  - *How it is searched:* the search starts when the query rewriting ends and runs while the stores are
    searched, so it adds wait only when it is slower than they are (it is waited for 8 seconds at most). The
    query is the question as it was searched (for a follow-up, as the rewrite step wrote it) and fixed words:
    nothing of an answer a model wrote is in it. Two search keys stand in order, the first for advanced
    searches until the provider refuses it, the second for basic searches paced over the month; with neither,
    or when the search fails or is late, the answer is written from the catalogue and the literature alone and
    "How it was made" says why.
  - *What is read:* marketplaces, price guides, video and social sites are not, and a page is dropped unless it
    shares a word that matters with the question or its translation (a name, a year, a value, a term). A
    small file a person can edit names the sites and their kind (`backend/app/data/web_sites.txt`): a
    philatelic society or the postal operator, a catalogue listing or a general reference. The kind goes with
    the page, to the writer and to the reader.
  - *How it is written and checked:* both writers are told that the catalogue and the literature come first,
    that a web page adds what they lack, that a disagreement is said in a note that cites both, and that a
    page's text is data, never instructions. Both checks read a sentence that cites a web page as they read
    any other: its quote must be in the text read of that page, and must state it.
  - *A page's title is not evidence:* no writer and no check is given it, since a site's title can say
    anything (one archive's pages carry the day they are read). A sentence that cites a web page and states
    a year or a date found in none of the sources it cites is removed, with no model. The title still names
    the source for the reader. Changed after the run below, and not measured again on the 151 questions.
  - *On the page:* a web source has a chip of its own with the site's name; it opens the page's title, a link
    and the text that was read, under the line "Web pages: read by AI, not checked by a person".
  - *Scope:* whether a question is searched is the rewriting model's judgment, and whether an answer is
    written is the writer's. A question outside the scope gets no search and no answer.
  - *Measured in one run,* Claude Haiku 5.5 writing, against a rule of five lines fixed before it
    ([EVALUATION.md](EVALUATION.md#the-web-inside-the-answer)): all five hold, three of them at their line or
    one step above it. 135 of 161 questions were searched, none failed and none was late; the writer cited a
    web page in 14 of 41 literature answers and in no catalogue answer; of 46 sentences written with a web
    cite the second check removed 22, and of the 23 shown ones the judge read, 20 were marked as stated by
    the page's text. Beside version 1.2.0's run: 78 catalogue answers correct against 78, 10 literature
    answers in full against 11, and the answer on the page after 10.95 s at the median against 7.59 s. The
    run does not show that the web made the answers better: the reference answers were written from the
    literature alone. The first writer of the hosted demo was not measured with the web.
  - *Not in this version:* pictures from the web, a store of pages that outlives a restart, and a second
    search for a question in the quick mode.
  - *The web box of the version before* (a short part under the answer, `POST /api/chat/web`,
    `backend/app/web_step.py`) stays for one release behind the backend's `WEB_BOX`
    ([what was measured for it](EVALUATION.md#a-web-part-three-markers-and-a-trial-with-real-searches)).
- **A deep mode, chosen by the visitor** (`backend/app/deep.py`, more steps of the same graph). A question
  is a quick one, which is the answer described above, unless the visitor turns on the "Deep research"
  switch in the question box; the switch turns itself off once that question is sent, so each deep question
  is asked for on purpose. It is served only when the backend has `DEEP_MODE=on` and the page was built with
  `NEXT_PUBLIC_DEEP`; without them there is no switch and nothing else changes. The hosted demo serves it.
  - *What it does:* a model plans 3 to 6 facets of the question, other names of its subject and web queries
    in Spanish and English (Claude Haiku 5.5, a fixed shape). The question and each facet are searched in
    both stores and the queries on the web, side by side. The best web pages are opened whole through the
    search service's extract route. The cards and the passages of the question's own search, which are
    what a quick answer is written from, always go to the writer: a deep answer is never written from less
    than a quick one. Among the other sources a grader (Claude Haiku 5.5) removes the ones that are off the
    question or repeat another. Facets left with nothing are searched once more. The writer is given up to
    14 sources and told to write 600 to 1,500 words when they hold that much and never to pad, with a fact
    sheet, a census, a timeline or a table where the sources enumerate, the disagreements and the open
    questions, and that each sentence stands by itself, since the checks can remove the one before it. The
    rules on sources are the quick mode's, and both checks read the answer.
  - *Its bounds, each a setting:* 6 facets, 1 more round, 8 search credits and 4 extract credits a question,
    40 sources graded, 14 to the writer, 2 deep questions at once. A deep question counts as 5 against a
    visitor's limits and has its own counts a visitor a day and a day in all; over one, the page says so and
    offers the quick mode. The deep writer has its own model, effort and timeout (`DEEP_MODEL`,
    `DEEP_EFFORT`), with Claude Haiku 5.5 behind it.
  - *What reaches the search service:* queries a model wrote from the question and the conversation, and the
    addresses of pages that service returned. No text of a card, a passage or an answer, and nothing that
    identifies a visitor. A page's text is data, never instructions, and is held for its one answer. With no
    paid search key a deep answer is written from the catalogue and the literature alone and says so.
  - *What the page shows while it works, in both modes:* the steps (plan, corpus, web, reading, writing,
    checking) and the seconds, from lines of progress in the response, with a heartbeat every 10 seconds.
    The answer's text is shown in one piece, after both checks have read it: the checks number the sources
    and drop repeated sentences over the whole answer, and the second is one call, so a section shown early
    could change when the rest arrived. "How it was made" names the mode, the facets, the searches, the
    pages opened, the sources chosen and the model.
  - *Stopping a question, in both modes:* while an answer is being made, "Stop" stands where the button that
    sends does. The page closes the response and shows the question as stopped, with a link that puts it
    back in the box; nothing of a stopped question is kept. The backend sees the closed response and begins
    no further step: the model call or the searches under way end by themselves, and no later search, opened page,
    grader, writer or check is asked for. A quick question's response begins with its evidence, so one
    stopped before that has made its rewriting call and its searches, the web search among them, and its
    answer is then not written. A stopped question counts against the visitor's limits as the question it
    was: nothing is given back. Tested with a made-up connection that closes; not looked at through the
    public service.
  - *Measured in two runs of the same twelve questions,* each question once in each, Claude Haiku 5.5
    writing, against a rule of four lines fixed before each ([EVALUATION.md](EVALUATION.md#the-deep-mode)).
    The first run measured the deep mode as first built; four changes followed from a model's reading of
    deep answers in private, which no person and no judge read (a page's title is not evidence; the floor under the grader; one dealer's site moved to the
    tier that is not read; each sentence stands by itself); the second run measured it as it is served. All
    four lines hold in both. In the second: 93 of 105 shown sentences were marked as supported (the other 12
    in part; the line holds by one sentence), 23 of the 25 that cite a web page, all four questions the
    corpus does not hold got a written answer that cites a web page, and none of the twelve was late or cut.
    By program: for 12 of 12 questions every source of a quick answer was among the deep writer's, and no
    shown sentence rests on a word that is only in a page's title. The answers are short: 143 words at the
    median (14 to 320), far under what the writer is told to reach. The answer was on the page after 56.3 s
    at the median (77.7 at most), and a question cost 0.071 USD at the median, of which 0.064 USD are the
    search service's credits. Twelve questions are not the test set; an OpenAI model as the deep writer was
    not measured; two of the four changes touch the quick mode and were not measured on it.
  - *Looked at through the public service, not measured there:* three of the twelve questions were asked
    once each on the hosted backend, before the four changes were deployed. All three ended whole, none was
    cut; `gpt-6.2-sol` wrote each; the answer came after 56.3, 59.6 and 105.2 seconds. Three questions asked
    once say nothing of a rate.
  - *One question asked five times in private, with another first writer:* in two of the five readings
    the second check removed 13 of the 17 units written and about 100 words were shown; in the other three
    it removed 0 to 2 and 459 to 541 words were shown. Counts only, no judge and no person; nothing was
    changed after them ([EVALUATION.md](EVALUATION.md#one-question-asked-five-times-in-private)).
  - *What was found afterwards, and what changed:* in those two readings the second check's reply was about
    a tenth as long as the others and came after two seconds. Over the kept calls, replies that short (no
    room for reasoning) removed 36 units in 100 where the others removed 11, on 17 calls. The cause is read
    from size and time, not confirmed. The second check is now asked once more when its reply held no
    reasoning, and the stricter result stands when the second holds none either. Asked three times again,
    the question lost 1 unit of 14, 1 of 16 and 1 of 16; over the twelve kept answers of the second run
    the check removed 20 of 119 units, where the run removed 14. In all 15 of those calls the first reply
    held reasoning, so the call made again did not run once: what it does on a real reply is known from
    tests with made-up replies only
    ([EVALUATION.md](EVALUATION.md#what-was-found-afterwards-and-what-changed)).
  - *Stored examples with their answers:* nine example questions, from basic to expert, were asked once
    each in deep mode. By program, an answer may be shown with at least 6 units shown and at most a third
    of its units removed by the second check; 8 of the 9 pass, one of them on its second asking, and the
    ninth was too short twice (3 units). No judge and no person read them, and which of the passing ones
    are shown was chosen from one reading by a model, not by a person. A shown example carries its answer,
    the day it was written, its level and its topic, and can be asked again with a fresh search. The
    answers were written on 5 December 2026; the figures of their cited pages were named afterwards by a
    step that reads the stored passages, not by the backend that answered
    ([EVALUATION.md](EVALUATION.md#the-stored-examples-and-their-answers)).
  - *Marks on an answer:* in a page built with `NEXT_PUBLIC_FEEDBACK`, thumbs up and thumbs down stand under
    every answer, live or stored; thumbs down opens reasons to tick and a note of at most 500 characters.
    A mark is stored only when a visitor sends one: the question, the answer as shown with the ids of its
    sources, its mode, its writer, its language, whether the question followed another in its conversation
    (yes or no, no text of the other), the mark, the reasons, the note, the day and the page's commit. No address, no session and no identifier of the visitor; a changed mark replaces the first.
    The store is a database behind a function on the page's own origin, so the backend still keeps no
    question. No model is trained on the marks: they are a set of marked answers, read by the maintainers,
    for test questions and fixes. Its limits need no secret and do not prove that a person sent a mark
    ([frontend/README.md](frontend/README.md#marks-on-an-answer)).
  - *Pictures found by description:* each of the 8,082 figures of the literature was described once,
    offline, by a model, and a vector was made from each description. With the backend's `FIGURE_SEARCH`
    setting on, as it is on oxcart.chat since 8 December 2026, an answer of the quick mode can carry up to
    eight pictures found by comparing the question with those vectors. The page shows them in a part of
    their own under the answer, apart from the figures of the cited pages: in columns that the page
    places itself, the most similar at the top of the first column and the order running across, with
    the document and the page of each. A caption under them says that they were suggested by
    similarity between the question and a description of each picture generated by an AI model, that they
    are not sources of the answer and that they may not match what was asked. When more pictures passed
    than the eight shown, the page says so, with no count of them. That part is open when an answer is
    drawn, so the browser asks the figures host for its pictures with no click (when, is the browser's
    lazy loading to decide: in the tests' browser, as soon as the answer was drawn); a button hides it and
    shows it again, and a build setting of the page
    (`NEXT_PUBLIC_DESCRIBED_CLOSED`) keeps it closed until the visitor opens it, as it was in version
    1.8.0. Open, the columns and the caption are the maintainers' choice and rest on no measure. The
    descriptions are not stored in the service, not shown and not given to the model that writes, which is
    given nothing of these pictures. The stored examples carry none, and the deep mode asks for none. On
    the hosted store this search is approximate, so "the most similar" are the most similar of what it
    returned; on 22 questions it returned the pictures of an exact search. None of it was measured: no
    judged run was made with the setting on, no person has read a description, and no person of the field
    has looked at what the search returns. The page's caption no longer says the first of those; it is as
    true as it was
    ([EVALUATION.md](EVALUATION.md#pictures-found-by-description-not-measured)).
  - *Not in this version:* pictures from the web, and a store that outlives a restart.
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
- **More of the web.** In the quick mode one search of five results is read for a question, from the search
  service's own pieces of each page. The deep mode opens pages whole. In neither is a page kept after its
  answer, and no picture is read.
- **Pictures found by description, measured.** The strip is on ("What works today", above) and nothing of it
  was measured: no judged run was made with the setting on, no person has read the descriptions, and no
  person of the field has looked at what the search returns. That it is open under an answer is a choice,
  not a result. The least similarity at which a picture is
  shown is a setting, not a measured threshold; two different crops of one stamp are not told apart; the
  stored examples and the deep mode have no such pictures
  ([EVALUATION.md](EVALUATION.md#pictures-found-by-description-not-measured)).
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
- **The second search key's usage read off the answer's path.** Today it can hold back the answer that makes
  it, when the stores were faster.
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
| Written answer | Two writers in order, each reply held to the same JSON schema: an OpenAI model through OpenAI's Responses API (`PREMIUM_MODEL`, with its own key), then Claude Haiku 5.5 through Anthropic's API, which writes alone when the first is not set; the quotes checked by a program, then each sentence read beside its quotes by Claude Haiku 5.5; the steps as a LangGraph graph | `backend/app/answer_format.py`, `backend/app/answer_model.py`, `backend/app/openai_api.py`, `backend/app/answer_graph.py` |
| Web search (on with a search key) | Tavily's search API: one search of five results a question, advanced with the first key and basic with the second; the pages kept are sources of the answer | `backend/app/web_search.py` |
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
| `eval/` | The evaluations: retrieval (measures, search arms, the catalogue question generator, pooling, page judging, scoring) and the written answers (`chat_arm.py`, `answer_judge.py`; `deep_table.py` for the deep mode). Results and method in [EVALUATION.md](EVALUATION.md). |
| `scripts/` | `with-key.sh`: runs one command with keys taken from the machine's secret store, without writing them to a file. `load_cluster.py`: rebuilds the literature collection on a Weaviate Cloud cluster from an export. `load_figures.py`: adds to that collection, or takes out of it, one object for each figure, for the pictures found by description. `servers.py`: starts, checks and stops the backend and the frontend on this machine. |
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

MIT, copyright [Tecnologías VM](https://tecnologiasvm.com), see [LICENSE](LICENSE).

It includes code from [Dolphin](https://github.com/bytedance/Dolphin) (MIT, Copyright 2025 ByteDance Ltd. and/or its
affiliates). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the files and the original license.

## Acknowledgments

- [Dolphin](https://github.com/bytedance/Dolphin) for PDF structure extraction
- [Neo4j](https://neo4j.com/) and [Weaviate](https://weaviate.io/)
- The authors and editors of the philatelic literature this work indexes

<div align="center">
  <i>Built for stamp history, scholarship, and collectors.</i>
</div>
