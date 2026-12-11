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

Ask about Costa Rican stamps, in Spanish or English, and get an answer in which every sentence cites the
catalogue card or the page of scanned literature it rests on, shown beside it.

**Try it: [oxcart.chat](https://oxcart.chat).** The service runs on free hosting tiers and sleeps when nobody
uses it; waking it takes about half a minute. How it works and how it was measured:
[oxcart.chat/how-it-works](https://oxcart.chat/how-it-works).

**In print.** The January 2027 issue of *The Oxcart*, the journal of the Society for Costa Rica
Collectors ([SOCORICO](https://socorico.org)), Vol. 67, No. 1, announces oxcart.chat on its cover as "Ask The
Oxcart", and its page 3 calls it "now in production and open to all of our members"
([Mentioned in](#mentioned-in)).

**One measured finding.** In one run of the test questions, a page graded as answering is among the passages
shown for 40 of 41 literature questions (98%), and the written answer agrees in full with its reference for
16 of those 41 (39%). The grades are a model's and no person has checked them; the run's writer is not the
service's ([Results](#results)).

<p align="center">
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-stored-answer-evidence.png" width="100%" alt="A stored answer on a desktop with Evidence beside it: each sentence followed by the marks of its sources, and the graph of what the answer cites">
  <br><em>A stored answer, opened without a search, and its Evidence: what it cites, and what was found but not cited.</em>
</p>

<p align="center">
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-first-screen.png" width="100%" alt="The first screen on a desktop: the question box, stored example questions, and a plate of stamps cropped from the scanned literature">
  <br><em>The first screen: the question box, stored examples, and stamps from the literature the service searches.</em>
</p>

<p align="center">
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-phone-first-screen-es.png" width="32%" alt="The first screen on a phone, in Spanish">
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-phone-stored-answer-es.png" width="32%" alt="A stored answer on a phone, in Spanish">
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-phone-evidence-es.png" width="32%" alt="Evidence on a phone, in Spanish, in the thread's place">
  <br><em>On a phone, in Spanish: the first screen, a stored answer opened without a search, and its evidence.</em>
  <br><a href="frontend/README.md#pictures-of-the-page">How the pictures were captured.</a>
</p>

<a name="a-question-step-by-step"></a>
## How a question becomes an answer

Two sources: the Mena catalogue, a graph in Neo4j (819 issues, 2,764 stamps), and 41,126 passages of scanned
philatelic literature with their vectors (OpenAI `text-embedding-3-large`) in Weaviate, a subset chosen by
measurement of 192,680 chunks from 1,424 documents.

The literature is in Spanish and English, and a question's vector brings back passages of its own language
almost only. So one model call, the query rewriting, gives every question in the other language too, and the
literature is searched once with each text (multi-query retrieval): the question's own five passages are kept,
up to two of the other language's are added, and the list is ordered by reciprocal rank fusion (RRF). 120 of
the 121 catalogue and literature questions then get passages in both languages among those shown, against 38
before.

A model writes the answer as one reply held to a JSON schema, told to use only that evidence, and types with
every sentence the words of the card or passage it rests on. Two checks follow. A program looks for each quote
in the source it names. Then Claude Haiku 5.5 reads every sentence beside its quotes and removes one they do
not state in full: a model's judgment, not a proof. When that check fails or is late, the answer is shown with
the first check alone and the page says so. When no writer can write, the page shows the evidence alone.

With a search key, a web search (Perplexity, else Tavily) runs beside the stores; a switch asks for deep
research, a longer answer from more searches. Every step: [backend/README.md](backend/README.md).

```mermaid
flowchart TB
    subgraph find[" "]
        direction LR
        Q(["<b>Question</b><br/>in Spanish<br/>or English"]) --> R["<b>Query rewriting</b><br/>by Claude<br/>Haiku 5.5"]
        R --> C["<b>Catalogue</b><br/>graph in Neo4j"] --> E(["<b>Evidence</b><br/>cards and<br/>passages,<br/>shown first"])
        R --> L["<b>Literature</b><br/>in Weaviate,<br/>both languages,<br/>ordered by RRF"] --> E
    end
    subgraph write[" "]
        direction LR
        X["<b>Web search</b><br/>by Perplexity,<br/>else Tavily"] -.-> W["<b>Written<br/>with quotes</b><br/>OpenAI model,<br/>else Haiku 5.5"]
        W --> K1["<b>First check</b><br/>by a program:<br/>is each quote<br/>in its source?"] --> K2["<b>Second check</b><br/>by Haiku 5.5:<br/>do quotes state<br/>the sentence?"] --> A(["<b>Answer</b>"])
    end
    find --> write
    style X stroke-dasharray: 5 5
```

Rounded: what is on the page. Square: a step in the backend. Dashed: a step for some questions only.

<a name="results-in-short"></a>
## Results

One run of the 151 test questions (80 on the catalogue, 41 on the literature, 30 out of scope) and ten
follow-ups, on 4 December 2026, on a development machine against the hosted stores. `gpt-6.1-terra` wrote
every answer. The first row is the catalogue lookup alone. The method and every limit:
[EVALUATION.md](EVALUATION.md).

| Measure | Result | Writer | Graded by |
|---|---|---|---|
| Retrieval: the catalogue issue first / in the first three | 29 of 32 (91%) / 32 of 32 (100%): questions kept aside while the lookup was built, then reused when its short vector was chosen | none | no grader: the gold is the graph's |
| Retrieval: a page graded as answering (grade 2) among the passages shown, seven at most | 40 of 41 literature questions (98%); 40 of all 49 drafts (82%) | none | a model graded the pages |
| Catalogue answers that state the catalogue's value | 80 of 80 (100%) | `gpt-6.1-terra` | a model |
| Literature answers that agree in full with their reference | 16 of 41 (39%); 24 in part, 1 not written | `gpt-6.1-terra` | a model, against a model's reference |
| Shown sentences stated by the sources they cite | 662 of 675 (98.1%); 13 in part | `gpt-6.1-terra` | a model |
| Out-of-scope questions with no written answer | 30 of 30 (100%) | `gpt-6.1-terra` | counted, not graded |
| Cost and wait of a question | median 0.00878 USD of model calls; the checked answer after 16.62 s at the median of 151 questions, 42.96 s at the 95th percentile | `gpt-6.1-terra` | counted from each call's tokens; timed on a development machine |

- **One run.** It cannot tell a difference of one or two questions from the spread between runs.
- **The grades are a model's,** and so are the reference answers. No person has checked them.
- **The hosted demo's first writer is another model,** `gpt-6.2-sol` at reasoning effort `low`, chosen by
  reading and not measured on the 151 questions.
- **The sets are small:** one question is about 2.4 points of 41.

## Decisions

- **Quotes checked by a program, then by a model.** A program can test each quote against the source it
  names, whichever model wrote: none of the run's 1,248 quotes failed, follow-ups counted. A quote can be there
  and not state its sentence, so a model reads each sentence beside its quotes: it removed 18 of 732
  ([EVALUATION.md](EVALUATION.md#the-second-check-does-a-quote-state-its-sentence)).
- **Two writers in order.** An OpenAI model writes first, and Claude Haiku 5.5 writes the same answer when the
  first cannot. Beside the run in which Claude Haiku 5.5 wrote, the first writer's literature answers agreed
  in full for 16 of 41 questions against 11, at 5.3 times the cost of a question
  ([EVALUATION.md](EVALUATION.md#two-writers-an-openai-model-first)).
- **A step that graded the evidence and searched again: tried, not kept.** No setting that could be served
  showed a reliable improvement; this one came nearest, about three more literature answers in full, for 60%
  more cost and a later first line on the page
  ([EVALUATION.md](EVALUATION.md#what-was-tried-to-raise-the-literature-answers)).
- **A rule fixed before the run.** The lines a run had to pass were written before it: for the two writers,
  at least 14 of 41 literature answers in full and at least 74 of 80 catalogue answers correct, among five.
  One run passed its rule and was not served: its answers were a few sentences long
  ([EVALUATION.md](EVALUATION.md#the-second-run-the-first-writer-told-what-to-give)).

<a name="run-it-locally"></a><a name="data"></a>
## Run it and test it

**The data is not distributed.** This repository holds code and documentation, not the scanned literature,
its extracted text, the page images, the Weaviate collection or the Neo4j database. Without them the app
starts and reports the stores as unreachable.

What the workflow runs on every pull request needs no store and no key:

```bash
python -m pip install -r backend/requirements.txt pytest
python -m pip install -e .
python -m pytest eval/tests oxcart/tests pipeline/first_issue_graph/tests backend/tests
cd frontend && npm ci && npx playwright install chromium
npx playwright test          # the backend is mocked
```

The whole app against your own stores, and the tests that need them:
[backend/README.md](backend/README.md#run-it) and [frontend/README.md](frontend/README.md).

<a name="future-work"></a>
## Limits and next work

Not built. No order and no date.

- **A person's review of the grades,** which are a model's.
- **The hosted demo's writer, measured:** how its answers would score on the 151 questions is not known.
- **A small redistributable fixture,** to run the whole path end to end from this repository.

The pictures found by description, which the service shows under an answer, were not measured. The whole list:
[EVALUATION.md](EVALUATION.md#future-work).

<a name="what-works-today"></a><a name="stack"></a><a name="repository-map"></a>
## Code, documents, licence, credits

| Where | What |
|---|---|
| [backend/README.md](backend/README.md) | The API (FastAPI, Python): an answer's steps as a LangGraph graph, the settings |
| [frontend/README.md](frontend/README.md) | The page (Next.js, React, TypeScript): the screen, the pictures, marks on an answer |
| [EVALUATION.md](EVALUATION.md) | The test set (`eval/`), the runs, how far the numbers can be trusted |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | The hosted service: limits, spend, which provider receives what |
| [docs/EXPLORER.md](docs/EXPLORER.md) | The First Issue explorer, a local app that writes no answer |
| [docs/REPOSITORY.md](docs/REPOSITORY.md) | The stack and every folder |

<a name="license"></a>MIT, copyright [Tecnologías VM](https://tecnologiasvm.com): [LICENSE](LICENSE). It
includes code from [Dolphin](https://github.com/bytedance/Dolphin) (MIT, Copyright 2025 ByteDance Ltd. and/or
its affiliates): [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<a name="acknowledgments"></a>Thanks to Dolphin for PDF structure extraction, to [Neo4j](https://neo4j.com/)
and [Weaviate](https://weaviate.io/), and to the authors and editors of the philatelic literature this work
indexes. *Built for stamp history, scholarship, and collectors.*

### Mentioned in

*The Oxcart*, Vol. 67, No. 1, serial number 261, January 2027, the journal of the Society for Costa Rica Collectors
([SOCORICO](https://socorico.org)), ISSN 0737-0945: the cover (p. 1), "Editor Remarks" (p. 3) and a second
announcement (p. 4).

<p align="center">
  <a href="https://figures.oxcart.chat/readme/the-oxcart-261-cover.png"><img src="https://figures.oxcart.chat/readme/the-oxcart-261-cover.png" width="49%" alt="The cover of The Oxcart, Vol. 67, No. 1, January 2027: the contents of the issue, and a box that announces oxcart.chat as Ask The Oxcart, open to all members"></a>
  <a href="https://figures.oxcart.chat/readme/the-oxcart-261-page-3.png"><img src="https://figures.oxcart.chat/readme/the-oxcart-261-page-3.png" width="49%" alt="Page 3 of the same issue, Editor Remarks: oxcart.chat is in production and open to all members, with a picture of an answer and its Evidence"></a>
  <br><em>The Oxcart, Vol. 67, No. 1 (January 2027): the cover and page 3, as printed.</em>
</p>
