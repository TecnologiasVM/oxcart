# The stack and the repository map

What the repository holds, what its code uses, and where each part is. The short version is in the
[README](../README.md#code-documents-licence-credits).

## What runs today

What runs today is retrieval and, on top of it, a written answer whose every sentence quotes its source. The hosted service is the
question page and the page on how it works; the explorer app for the 1863 First Issue runs locally and writes
no answer.

- **A domain graph in Neo4j** built from the Mena 2018 catalogue: issues, stamps, varieties, proofs, plates, and
  equivalences to Scott numbers.
- **A literature index in Weaviate**: 192,680 text chunks from 1,424 documents (journals, monographs, bulletins,
  catalogues). The documents were published from 1952 to 2025 and cover stamps from 1863 to 2025. See
  [docs/PHILATELIC_LITERATURE.md](PHILATELIC_LITERATURE.md).
- **A First Issue evidence graph**: 653 passages from 296 documents linked to the 1863 First Issue and to its
  individual stamps by a rule-based linker, with no language model.
- **An explorer app** (`backend/`, `frontend/`): a FastAPI backend and a Next.js frontend with four views:
  Overview, Explore (the graph), Query (ask and read the evidence), and the Mena Catalogue by year. How it
  indexes, links and ranks, and how it was checked: [docs/EXPLORER.md](EXPLORER.md).
- **A question page and the path behind it** (the site root, `POST /api/ask`): ask about any Costa Rican issue
  in Spanish or English and read the evidence, the catalogue issue and the passages of the literature. The
  conversation stays in the browser; there are no accounts. This is the page the hosted service serves.
- **A test set and a retrieval evaluation** (`eval/`, [EVALUATION.md](../EVALUATION.md)): 151 questions in Spanish
  and English, and a measured choice of a 41,126-passage subset of the literature index that answers more of them
  than the full index does. The gold for the literature questions is judged by a model, not yet by a person.
- **A catalogue lookup for any issue** (`oxcart/catalogue_lookup.py`): finds the issue a question
  is about, in Spanish or English, with no language model. The question path calls it for every question.
- **A written answer with checked quotes, the web inside it and a deep mode:** [backend/README.md](../backend/README.md);
  the page that shows them, its pictures and the marks on an answer: [frontend/README.md](../frontend/README.md).

The corpus, the databases and the page images are **not in this repository**
([README](../README.md#run-it-and-test-it)).

## Stack

| Layer | What the code uses | Where |
|---|---|---|
| Graph | Neo4j, queried with Cypher | `neo4j_utils/`, `pipeline/first_issue_graph/`, `oxcart/` |
| Search | Weaviate 1.32.4 locally (docker-compose), 1.40.5 hosted. The question page: vector search (`near_vector`) with OpenAI `text-embedding-3-large` vectors (3,072 dimensions) made by the backend, the literature once with the question and once with its text in the other language; the backend keeps the question's five passages, adds up to two of the other list and orders them by reciprocal rank fusion; keyword search (BM25) when no embedding can be made. The explorer: keyword search (BM25) by default, with a `hybrid` pass when an OpenAI key is set | `backend/app/ask_service.py`, `oxcart/retrieve.py`, `docker-compose.yml` |
| API | FastAPI, Pydantic v2 | `backend/requirements.txt` |
| Written answer | Two writers in order, each reply held to the same JSON schema: an OpenAI model through OpenAI's Responses API (`PREMIUM_MODEL`, with its own key), then Claude Haiku 5.5 through Anthropic's API, which writes alone when the first is not set; the quotes checked by a program, then each sentence read beside its quotes by Claude Haiku 5.5; the steps as a LangGraph graph | `backend/app/answer_format.py`, `backend/app/answer_model.py`, `backend/app/openai_api.py`, `backend/app/answer_graph.py` |
| Web search (on with a search key) | Perplexity's Search API first: one request a question, with a query in each language. Tavily's search API when Perplexity cannot answer: one search, advanced with the first key and basic with the second. Up to five pages kept are sources of the answer; a deep question asks both services | `backend/app/web_search.py`, `backend/app/deep.py` |
| UI | Next.js, React, TypeScript, Cytoscape | `frontend/package.json` |
| Tests | Playwright for the page (the backend mocked) and for the explorer (against the stores); pytest for the question path, the eval, the catalogue lookup and the linker | `frontend/tests-e2e/`, `frontend/tests/`, `backend/tests/`, `eval/tests/`, `oxcart/tests/`, `pipeline/first_issue_graph/tests/`, `tests/` |
| Parsing | Dolphin | `third_party/dolphin/` |
| Earlier prototype and catalogue parsing | LangChain, Gradio | `pipeline/mena_stamp_agent.py`, `notebooks/`, `neo4j_utils/neo4j_gradio_VIS.py` |

## Repository map

| Path | What it holds |
|---|---|
| `backend/` | The API (FastAPI): the question path and the explorer's routes, its tests and its Dockerfile. See its [README](../backend/README.md). |
| `frontend/` | The page (Next.js): the question page and the explorer under `/research`. See its [README](../frontend/README.md). |
| `oxcart/` | The modules the backend and the eval share, as a Python package: settings, the catalogue lookup, retrieval. Installed with `python -m pip install -e .`. |
| `eval/` | The evaluations: retrieval (measures, search arms, the catalogue question generator, pooling, page judging, scoring) and the written answers (`chat_arm.py`, `answer_judge.py`; `deep_table.py` for the deep mode). Results and method in [EVALUATION.md](../EVALUATION.md). |
| `scripts/` | `with-key.sh`: runs one command with keys taken from the machine's secret store, without writing them to a file. `load_cluster.py`: rebuilds the literature collection on a Weaviate Cloud cluster from an export. `load_figures.py`: adds to that collection, or takes out of it, one object for each figure, for the pictures found by description. `servers.py`: starts, checks and stops the backend and the frontend on this machine. |
| `neo4j_utils/` | Loading the Mena catalogue into Neo4j, indexes, search, and a Cypher cookbook. |
| `pipeline/` | Parsing, chunking, enrichment and indexing of the literature; catalogue parsing. `pipeline/first_issue_graph/` holds the First Issue graph build and linker; start with its [README](../pipeline/first_issue_graph/README.md); the audit of the First Issue evidence graph is its [EVALUATION.md](../pipeline/first_issue_graph/EVALUATION.md). |
| `notebooks/` | Research notebooks, without outputs, including the earlier Gradio question-answering prototype. |
| `third_party/dolphin/` | The Dolphin document parser (ByteDance, MIT). |
| `docs/` | The explorer ([EXPLORER.md](EXPLORER.md)), how the hosted service is run ([OPERATIONS.md](OPERATIONS.md)), the literature catalogue and working notes. |
| `tests/` | Tests for the pipeline modules. |
