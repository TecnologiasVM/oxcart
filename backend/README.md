# Oxcart backend

The API, in FastAPI (Python 3.10+). It serves the question path that the hosted page uses (`POST /api/ask`, the
written answer `POST /api/chat`, and with its setting the web box of the version before, `POST /api/chat/web`) and, in local use, the routes of the
First Issue explorer ([docs/EXPLORER.md](../docs/EXPLORER.md)). The shared modules (settings of the stores, the
catalogue lookup, the explorer's retrieval) are the `oxcart` package at the repository root, installed with
`python -m pip install -e .`.

## Rules the code keeps

1. **One module calls a language model:** `app/answer_model.py`, for the written answer of `POST /api/chat` and
   the web box. One module calls an embedding service: `app/ask_service.py`, for the question's vector. Two
   modules call the web search service, never both in one process: `app/web_search.py` (the web inside the
   answer) and `app/web_step.py` (the web box), and only with `ASK_WEB` on. The explorer's routes call
   none and write no answer (Weaviate's own vectorizer aside: the explorer's search is BM25, which needs no key,
   with a hybrid pass added when an OpenAI key is set).
2. **Weaviate is read-only.**
3. **Neo4j is read-only.** The backend issues only read queries.
4. **No embedding or vector field is sent.** The explorer's payloads pass through `app.deps.sanitize_props` and
   the question path's through `_without_vectors` in `app/ask_service.py`; both drop any key that names an
   embedding or a vector.

## Layout

```
backend/
├── app/
│   ├── main.py            the app: middleware, error handlers, the routes of each mode
│   ├── settings.py        every setting the backend reads from the environment, and its fixed bounds
│   ├── deps.py            startup and shutdown (one Neo4j driver, the graph link, warm-up), sanitize_props
│   ├── routers/
│   │   ├── ask.py         GET /api/health (hosted mode), GET /api/ask/examples, POST /api/session, POST /api/ask
│   │   ├── chat.py        POST /api/chat (both modes, the lines of progress), and POST /api/chat/web with WEB_BOX on
│   │   ├── meta.py        the explorer: GET /api/health (local mode), GET /api/overview
│   │   ├── query.py       the explorer: GET /api/examples, POST /api/query, POST /api/query/export
│   │   ├── graph.py       the explorer: GET /api/graph, GET /api/graph/stamp/{cno}, GET /api/node
│   │   └── mena.py        the explorer: GET /api/mena/...
│   ├── ask_service.py     the question path: embedding, catalogue lookup, literature search
│   ├── answer_graph.py    the written answer's steps, as a LangGraph graph (the deep mode's are more nodes of it), and the flat answer's citation check
│   ├── answer_format.py   the structured answer: its shape, the writer's instructions, the two checks of its quotes
│   ├── answer_model.py    the models' calls (Claude Haiku 5.5; a first writer at OpenAI), the writers' order, the other instructions
│   ├── openai_api.py      how a refusal from OpenAI is read, and the one-hour stop (calls nothing)
│   ├── web_search.py      the web inside the answer: the two keys, the search, the sites, the gate; the extract route
│   ├── deep.py            the deep mode's steps that call no model: the searches of a round, the pages opened, the grades, the sources for the writer
│   ├── web_step.py        the web box of the version before: its ticket, how many searches, the results kept
│   ├── public_guard.py    the human check, the session token, the limits, the eval's way in
│   ├── body_limit.py      the size and the time of a POST's body, held before anything reads it
│   ├── graph_link.py      the process's link to the graph, with retries inside a budget
│   ├── figures.py         the figures a shown passage names, by digest
│   ├── passage_text.py    a passage's stored text as it is shown
│   ├── data/figures.tsv   the figures that may be named (8,082 lines: digest, width, height, class; no name)
│   ├── data/figures-same.tsv   the figures that are the very same picture as another (digest, the first digest of its group)
│   ├── query_service.py, graph_service.py, mena_service.py, mena_data.py    the explorer's services
│   └── schemas.py         Pydantic v2 models of the explorer's routes
├── tests/                 pytest, with fakes in place of the stores and the model
├── test_mena_backend.py   checks of the explorer's Mena routes, against Neo4j
├── Dockerfile             the hosted mode's image
└── requirements.txt       pinned
```

## Run it

### The whole app on one machine

You need Python 3.10+, Node.js 20+, a Neo4j database holding the graph, and a Weaviate instance holding the `Oxcart`
collection (Weaviate 1.32.4 locally, which `docker-compose.yml` starts; 1.40.5 hosted). The data itself is not
distributed ([README](../README.md#run-it-and-test-it)).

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

### The backend alone

With the project's virtual environment active and the `oxcart` package installed, from `backend`:

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8090   # this machine only
python -m app.main                                            # the same, host and port from API_HOST / API_PORT
```

Or both servers, backend and frontend, from the repository root: `python scripts/servers.py start` (also `status`
and `stop`). In local mode the interactive docs are at <http://localhost:8090/docs>.

## The question path: `POST /api/ask`

One question in, the evidence out, for any issue. No written answer.

1. The backend makes the question's embedding (`text-embedding-3-large`, the question as asked). The embedding
   key is used for that call only; it is never given to the vector store. With `OPENAI_ANSWER_API_KEY` set
   the call is made with that key first and, when it is refused or fails, once more with `OPENAI_API_KEY`:
   the same model, so the same vectors. After "no credit" or a refused key the first key is left out for an
   hour (in memory). When both fail the search is by keyword, as it is with no key.
2. `catalogue_lookup.lookup` (`oxcart/catalogue_lookup.py`) finds the issue in the graph: with the embedding
   through the vector index over issues, and with `ASK_SHORT_VECTOR` on through the short vector index too;
   without the embedding through the full-text index. With the short index on and missing from the graph, the
   lookup runs without it and the log says so.
3. The literature store is searched: `near_vector` with the embedding, `bm25` without it.

Steps 2 and 3 run side by side. The answer carries `issues` (three), `passages` (five, or up to seven when the
literature was searched in both languages, below; text clipped to `ASK_SHOWN_CHARS`, 700 characters), `timings`, and a `mode` block that says what produced each part: `embedding` (`ok`, `failed`,
`not configured`), `catalogue` (`vector index`, `full-text index`, `unavailable`), `literature` (`vector`,
`keyword`, `unavailable`) and, only when the search for pictures by description was late, `pictures` (`late`;
"Figures" below). A store that cannot be reached costs its own block only; the question fails (503) when
neither answers. A store that has not answered within `ASK_STORE_SECONDS` (12 s) counts as unavailable for that
question, and the other's evidence is returned: a store that hangs does not hold back the other. The searches run
on two pools of threads that live as long as the process, one per store (four for the catalogue, eight for the
literature); a late search is not waited for and what it returns is dropped.

**The literature in both languages (multi-query retrieval, reciprocal rank fusion).** The publications are in
Spanish and in English, and a question's vector brings back passages of its own language almost only
([EVALUATION.md](../EVALUATION.md#the-literature-in-both-languages)). `ask_service.answer` therefore takes an
optional second text, the question in the other language, which the written answer's first step makes (below);
this route has no model and gives none, so `POST /api/ask` searches one text. With a second text:

- both texts are embedded in one request;
- the catalogue lookup keeps the question's own text and vector;
- the literature is searched once per text, side by side;
- the question's own `ASK_PASSAGES` (5) are always kept, so no passage that one search showed before is lost to
  the other language; up to `ASK_PASSAGES_OTHER_LANGUAGE` (2) passages of the other text's list are added, its
  best ones that are not already among them, by a passage's id in the store (`ask_service.join`);
- the list, seven passages at most, is put in the order of reciprocal rank fusion (`ask_service.fuse`): a
  passage scores 1 / (60 + its rank) in each list that holds it, and the scores are added, so a passage both
  searches found goes first. Between equal scores the question's own list goes first;
- when one of the two searches fails or is late, the other's list is used alone (five passages); with no
  embedding both texts are searched by keyword.

Joining the two lists and showing the first five of the result was built first and not served: a page that
answered a question could leave the five ([EVALUATION.md](../EVALUATION.md#the-literature-in-both-languages)).

The answer then carries `searches`, the two texts in order (`question`, `lang`, and `state`: `ok` or
`unavailable`), and each passage carries `lang` (`es`, `en`, or null when its function words do not tell:
`oxcart/language.py`) and `found` (`question`, `translation` or both). A passage's `score` is its similarity to
the text that found it; the fusion uses ranks only and does not look at it. The stretch of a long passage that
is shown (`ASK_EXCERPT`, `nearest` by default) is chosen with the text in the passage's own language.

**Figures.** A figure on a scanned page was cropped to a file of its own, `<document>_page_N_figure_M.png`, and
the stored text of a passage names the crops of its page (a Markdown image; the reference is dropped from the
shown text). With `FIGURES_BASE` set, a shown passage carries `figures`: for each crop its stored text names, in
order, `{"id", "width", "height", "class"}`. `id` is the crop's public name, the first 20 hex characters of the
SHA-256 of its own name normalised to NFC (the figures host serves `<id>.png`); `width` and `height` are the
file's pixels; `class` is `A` (a stamp) or `B` (a cover or a postal marking). A crop is named only when its id is
in `app/data/figures.tsv` and not in `FIGURES_REMOVED`. A crop's own name is never in a response, and a passage
with no listed figure has no `figures` key. The model is not given the figures. The page builds each picture's
address from its own build setting `NEXT_PUBLIC_FIGURES_BASE` and the id (`frontend/lib/figures.ts`): the response
holds no address.

**Pictures found by description** (`FIGURE_SEARCH`, off by default; on on the hosted service since 8 December
2026). Each of the 8,082 figures was described
once, offline, by a model (claude-sonnet-5-5), and a vector was made from each description. The descriptions
are not stored in the service, not shown and not given to the model that writes; no person has read them.
`scripts/load_figures.py` can add to the passages' collection one object for each figure: its vector, under a
second named vector (`figure_record`) and none under the passages' own, and five properties that are not
searchable: `record_kind` (`figure_record`), `figure_id`, `figure_doc`, `figure_page`, `figure_class`. No
passage search can return a figure object: it has no vector in the passages' index and no searchable text,
so neither the vector search nor the keyword search can return one, and an object with no document and no
text would be left out of the passages in any case (`backend/tests/test_figure_search.py` shows it on a
store holding both kinds).

**After a load the passage search has to name its vector.** The collection then has two named vectors, and
the store refuses a vector search that names none. The service names `OXCART_VECTOR_NAME` when it is set.
When it is not, it reads the collection's definition, once for each client it opens: with one vector it
names none, as before; with several it takes the one that is not the figures' (`FIGURE_SEARCH_VECTOR`).
When that cannot be told (three or more named vectors, or two of which neither is the figures'), the log
says so and no vector is named: nothing is guessed, and the setting is then needed. A search that fails
opens a new client and reads the definition again, so a second vector loaded while the service runs is
found by the same question's second try. The same test shows all of this on a store. An earlier text of
this section said "the passage search is the query it was"; that left out that the query needs a name once
the figures are loaded, and the service of that time gave one only when the setting was set
([EVALUATION.md](../EVALUATION.md#the-hosted-service-without-the-literature-8-december-2026)).

The index of that second vector is of the kind the store allows (`scripts/load_figures.py --index`). On the
hosted store it is hfresh, the only kind its plan allows: **there the figure search is approximate.** On a
store on one's own machine it can be flat, which is exact. On one machine, on a Weaviate of the hosted
store's version with the 8,082 figures loaded once on each kind (hfresh with the compression the hosted
collection has, rq at 1 bit), 22 questions asked through this service (the twelve theme questions of
[EVALUATION.md](../EVALUATION.md#pictures-found-by-description-not-measured) and ten others) returned the
same pictures in the same order on both: all 144 places of the 18 questions that got pictures, and no
picture on either for the other four. On the hosted store, once the figures were loaded, the same 22
questions returned the exact search's pictures in the same order, 144 of 144 places. Both are counts of two
lists of ids, not a measure of whether a picture fits its question.

With the setting on and figures on, the question's vector (the one already made: no added call) is also asked
of the second vector, for objects of that kind alone, at a similarity of `FIGURE_SEARCH_FLOOR` or more. The
reply then carries `pictures_by_description`: at most eight of `{"id", "width", "height", "class", "doc_id",
"page", "score"}`, best first. A picture is left out when its id is not in `app/data/figures.tsv` or is in
`FIGURES_REMOVED`, when a shown passage carries it already, and when it is the same picture as one already
kept or carried: `app/data/figures-same.tsv` lists the crops that are the very same pixels. Two different
crops of one stamp (another scan, another size) are not told apart.

**More than are shown.** The search asks the store for 24 candidates for the eight pictures of a reply (three
times `FIGURE_SEARCH_PICTURES`: some come back twice or are carried by a passage). When, after the pictures
shown, one more of the candidates returned passes the same leaving-out, the reply also holds
`pictures_by_description_more`: `true`. It is read from what that one search returned: no other search and
no larger one is made for it. It carries no count, and none can be given: what the store holds past the
candidates asked for is not known. Without the word, none of the candidates returned was left over; when the
store returned all 24, it may still hold others. On the hosted store the search is approximate, so the
pictures shown are the most similar of what it returned. The page then says that more similar pictures were
found and are not shown (`frontend/README.md`, "Pictures").

With the
setting off, with no figure object in the store, with no vector for the question, or when that search fails,
the reply has no such key and is what it was. When that search has not answered one second after the cards
and the passages, the reply has no such key either and says so: its `mode` block holds `pictures`: `late`.
So a reply with no pictures and no such word got none similar enough, or its search failed; those two are
not told apart. The model that writes is given nothing of these pictures, and the deep mode does not ask for them.

## The written answer: `POST /api/chat`

`POST /api/chat` takes a question, and the earlier turns of its conversation when it is a follow-up, and returns
the same evidence followed by an answer whose sentences cite it. The steps are a graph (LangGraph,
`app/answer_graph.py`):

| Step | What it does | Model |
|---|---|---|
| `contextualize` | Query rewriting, for every question: a follow-up is rewritten as a question that stands alone ("and its perforation?" becomes a question that names the issue; one that already stands alone is searched in the visitor's own words), and the question is given in the other of Spanish and English. If the call fails or is late (5 s), or cannot be made (no key, the day's calls spent), the question is searched as written, in its own language only | one call |
| `retrieve` | The question path above, with the second text: the literature searched once per language, the question's own five passages kept, up to two of the other language added, the list ordered by reciprocal rank fusion | none |
| `write` | The answer from the evidence, as one JSON object: a summary, then sections of paragraphs, lists, tables and notes, in which every sentence, list item and table row quotes the words of the source it rests on (`app/answer_format.py`, `app/answer_model.py`). With `ANSWER_FORMAT=flat`: the short answer with the API's citations, as until version 1.1 | one call |
| `check` | Keeps a sentence, item or row only if every one of its quotes is found in the source it names; drops one written in another language than the question's and one that says an earlier one again; names why there is no answer when there is none | none |
| `verify` | The second check of a structured answer: every kept sentence, item and row is read beside its quotes and the text around them, and one they do not state in full, or that is about another thing, is removed. If the call fails or is late the answer of `check` is shown as it is, and says so. A reply that held no reasoning is asked for once more | one call, two when asked again |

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
    X["3 · Searched on the web<br/>a search beside the two stores, for a question in scope;<br/>its pages are sources W1, W2…, after the cards and the passages<br/><i>Perplexity, else Tavily</i>"] -.-> W
    W["4 · Written with quotes<br/>a summary and sections, told to use only the evidence;<br/>each sentence with the words of its source<br/><i>an OpenAI model first, Claude Haiku 5.5 behind it; one reply shape</i>"] --> K
    K["5 · Checked twice<br/>a quote must be in its source,<br/>and must state its sentence<br/><i>no model, then Claude Haiku 5.5</i>"] --> A
    A(["Answer<br/>sentences their quotes state;<br/>the first check alone if the second fails or is late"])
    style X stroke-dasharray: 5 5
```

Rounded: what is on the page. Square: a step in the backend. Dashed: a step for some questions only.

- **Why a graph.** Each step is given only the part of the state it declares. The earlier turns come from the
  browser, so they are a visitor's text: `contextualize` is the only step that receives them, and `write`
  receives the question that stands alone and the evidence. The route sends each step's result as it ends, so the
  evidence arrives as fast as on `/api/ask` and the answer follows.
- **No checkpointer.** A conversation is kept in the visitor's browser, which sends its last three turns with a
  follow-up (each answer clipped to 1,200 characters; a request is at most 8 kB). The server keeps no question's
  text and no conversation between two requests, so no visitor's text stays in its memory and nothing of a
  conversation is lost when the service sleeps. What it does keep in memory: the vectors of the last 256
  texts it searched (a question and its other-language text are two), under a digest and with no text (the
  embedding cache, `app/ask_service.py`); no answer is cached.
- **The rewriting call.** Its reply is held to a shape (a JSON schema): whether the question stands alone, the
  rewritten question when it does not, the question in the other language, and that language. Its instructions
  hold a short glossary of the field's terms in both languages (`REWRITE_GLOSSARY`), tell it to keep names,
  catalogue numbers, values and words quoted from a stamp as written, and to add nothing. What it returns is
  used only as search text: the answer is asked for with the question in the visitor's language, and the model
  that writes is told to answer in that language.
- **The answer's format** (`ANSWER_FORMAT`, `structured` by default; `app/answer_format.py`). The reply is held to
  a JSON schema (`ANSWER_SCHEMA`): `status`, `language`, `covers`, `summary`, `sections` (each a `heading` and
  `blocks` of type `paragraph`, `list`, `table` or `callout`; a callout's kind is `contradiction`, `caution` or
  `open_question`), `not_found` (what the question asks for and the sources do not give) and `bibliography`.
  Every sentence, list item and table row has `cites`, one or more of `{"src", "quote"}`: `src` is a source's id
  (`C1` the first card, `L3` the third passage; `W` is kept for a web page and no source has it yet) and `quote`
  is the words of that source the sentence rests on, typed by the model. Anthropic's API refuses its citations
  feature together with a reply held to a shape, and that feature is one provider's, so the quotes are checked here instead, and the same format can
  be asked of another writer: `answer_format.Writer` is the interface (a question, its language and the sources
  in; the reply's data and its token counts out) and `answer_graph.Deps.writer` takes one. Two classes stand
  behind it: `answer_model.ClaudeModel` (its model read from `ANSWER_MODEL`) and `answer_model.OpenAIWriter`
  (its model read from `PREMIUM_MODEL`; no model id is written in the code).
- **Two writers in order** (`answer_model.WritersInOrder`; only with `OPENAI_ANSWER_API_KEY`, `PREMIUM_MODEL`
  and the structured format, otherwise `ClaudeModel` writes alone, as in version 1.2.0, and nothing below applies). Only the call
  that writes moves: query rewriting, the second check and the web box's call are `ClaudeModel`'s, unchanged.
  - *Why two writers in order:* in one run of the test questions the first writer's answers agreed more often
    with their references and lost almost no sentence to the checks, at five times the cost of a question
    ([EVALUATION.md](../EVALUATION.md#two-writers-an-openai-model-first)).
  - *The first writer* is one request to OpenAI's Responses API (`POST /v1/responses`, sent with `httpx` as
    the embedding is; no SDK): the same sources as one text between marks, the reply held to the same
    `ANSWER_SCHEMA` (`text.format`, a strict JSON schema), `text.verbosity` from `PREMIUM_VERBOSITY`,
    `reasoning.effort` from `PREMIUM_EFFORT`, `max_output_tokens` of `ANSWER_MAX_TOKENS` plus
    `PREMIUM_REASONING_ROOM_TOKENS` (OpenAI counts reasoning inside the output limit: 8,000 in all, which
    its 60 seconds end before), `store: false` (the reply is not kept at the
    provider) and no prompt caching (`prompt_cache_options` in explicit mode with no mark: a question's
    sources are never the same twice, so a cache would only be paid for). Not streamed, one try,
    `PREMIUM_TIMEOUT_SECONDS`. Its reply goes through `answer_format.fits`, which holds it to the schema
    once more here, and then through the same two checks as any writer's.
  - *What the first writer is told* (`answer_format.FIRST_INSTRUCTIONS`): the text Claude Haiku 5.5 is
    given, with one paragraph changed. Given the same paragraph on length ("150 to 350 words when the sources
    hold that much"), the first writer answered in a few sentences (EVALUATION.md). Its own paragraph names
    what to give: every fact in the sources that bears on the question; for a broad question a summary and
    two to four sections; for a question that asks one fact, that fact first and then what the same card or
    passages say that bears on it; a list or a table where the sources enumerate; and what padding is. Every
    other rule (the fields, the quotes, the scope, the language, the rules on sources) is the same words for
    both, and a test holds that. `INSTRUCTIONS` stay as they were measured with Claude Haiku 5.5.
  - *On the hosted demo.* The hosted demo's first writer is `gpt-6.2-sol` at reasoning effort `low`: two
    settings on the host, `PREMIUM_MODEL=gpt-6.2-sol` and `PREMIUM_EFFORT=low`; the code's own default
    effort stays `medium`, the one measured. It was chosen by reading: three writers answered nine questions
    once each, no judge. It was not measured on the 151 questions: every number of the written answers in
    the results tables is `gpt-6.1-terra`'s run. Both checks read every answer, whoever writes it
    ([EVALUATION.md](../EVALUATION.md#the-hosted-demos-first-writer-chosen-by-reading-not-measured)).
  - *When the second writes.* The first is not asked when it has no key, when it is stopped (below), or when
    it has made its calls for the day (`PREMIUM_LIMIT_PER_DAY`, counted in memory; a failed call counts).
    Asked, it fails with one of: `key_refused` (401, 403, or a model the key may not use), `no_credit` (the
    account or key may not spend: the error's `code` or `type` is read, since a rate limit and an empty
    account share status 429), `rate_limited`, `model_unavailable` (a server error, or no connection),
    `timeout`, `cut` (the reply ended at the token limit), `declined` (a refusal, or the provider's filter),
    `unreadable` (not JSON, or JSON that does not fit the schema), `request_refused` (any other refusal).
    Then `ClaudeModel` writes the same answer from the same sources and schema; when it fails too, the
    answer's state is its failure and the page shows the evidence alone, as before. The error's message is
    never read, kept or logged.
  - *The one-hour stop* (`openai_api.Pause`). After `no_credit` or `key_refused` the first writer is not
    called for an hour, in this process's memory, with no retry: the next question does not wait for a call
    that cannot succeed. After any other failure only that answer goes to the second writer.
  - *The waits.* The first writer has `PREMIUM_TIMEOUT_SECONDS` (60): its fuller answers are written at
    about 75 tokens a second, and the page shows the evidence meanwhile. The second then has what is left of
    60 + `ANSWER_SECOND_TIMEOUT_SECONDS` (25), never more than its own `ANSWER_TIMEOUT_SECONDS` (45): its
    whole 45 s after a refusal that came at once, 25 s after a first call that used all 60. With the second
    check's 20 s and 5 s of margin the route waits 110 s for an answer (70 s with one writer), and the page
    120 s.
  - *What the reply says.* The answer carries `writer`: `{"model"}` when the first wrote, and
    `{"model", "second": true, "why"}` when the second did, with `why` one of `not_available` and
    `daily_count`. The page's "How it was made" names the model and, for the second, says why, in both
    languages. Each write call is in `calls`, a failed first one too, with its `model` and
    `reasoning_tokens`. With one writer the reply has no `writer` and its calls have the fields they had.
  - *Which provider receives what.* Query rewriting: the question and, for a follow-up, the earlier turns,
    to Anthropic. The embedding: the question and its translation, to OpenAI. The writing call: the question
    and the shown cards and passages as the writer reads them, to OpenAI when the first writer is asked, and
    to Anthropic when `ClaudeModel` writes (both, when the first failed after it was asked). The second
    check: the question, the kept sentences, their quotes and the text around each quote, to Anthropic. The
    web inside the answer: short keywords of the question that will be searched, which the rewriting call
    writes (or, when it gives none, the question as searched with fixed words after it), to one search
    service, Perplexity, or Tavily when Perplexity cannot answer (a deep question: both); Perplexity's zero
    data retention is not on by default. The text read of the pages kept goes with the cards and the passages
    to whichever provider writes, and what an answer quotes of a page, with the text around it, to Anthropic for the second check.
    (The web box: the question to the search service, then the question and the pages found to Anthropic.)
- **What the writer is told** (`answer_format.INSTRUCTIONS`): 150 to 350 words when the sources hold that much,
  fewer when they do not; a fact a card gives is stated from the card first, then what the literature adds;
  whose record a statement rests on ("four examples are recorded in the X collection", never "only four
  exist"); the literature's own term for a thing, when the question used another; no fact from memory, no
  guess, and nothing said not to be the case unless a source says so; what the question asks for and the
  sources do not give goes to `not_found`.
- **What the writer reads.** A card as lines: the issue, the catalogue's section, its dates, printers,
  perforation and acts, and each stamp with its value, colour, quantity, perforation and catalogue status. The
  section is left out for a card filed under "Surface Mail" whose stamps are all numbered with the letter A;
  no legend of the number prefixes is written, because the catalogue data holds none. A passage as text: the
  first `ASK_TOP_PASSAGES` (3) of the list up to `ASK_TEXT_LIMIT_TOP` (3,500) characters, the others up to
  `ASK_TEXT_LIMIT` (1,200), the stretch nearest the question (`ASK_EXCERPT`), and a figure's caption line
  ("Fig. 10. ...") that lies outside the stretch kept with it. **A response shows less than that:**
  `ASK_SHOWN_CHARS` (700) characters of a passage at most. A passage of which the writer read more says how
  much in `read_chars`, and the longer text is in no response (`ask_service.gather` returns it beside the
  evidence; `ask_service.answer`, which `POST /api/ask` calls, never makes it).
- **The check of the quotes** (`answer_format.check`, no model). A quote holds when its letters and numbers are
  found in the source it names, in the same order, whatever the case, the accents, the spaces and the
  punctuation; a number is compared whole ("191" is not in "1911"). It must have at least 12 letters or digits
  and 2 words (`ANSWER_QUOTE_MIN_CHARS`, `ANSWER_QUOTE_MIN_WORDS`), so one word cannot carry a sentence. A quote
  written with "…" is looked for part by part, in order. A part of 24 characters or more that is not found that
  way still holds when at least 90 in 100 of its characters are found in one place of the source, in order, and
  all its numbers are there, whole (`ANSWER_QUOTE_NEAR_PERCENT`, `ANSWER_QUOTE_NEAR_MIN_CHARS`; `100` turns it
  off): the sources were read from scans, and a model at times puts right a misread letter as it copies. A
  sentence, item or row is shown only if it has a cite and every one of its quotes holds; a table with no row
  left, a block with nothing left and a section with no block left are removed. What this check does not do: it
  finds the quote, and does not tell whether the quote states the sentence. That is the second check's part.
- **The second check: does a quote state its sentence** (`answer_format.claims`, `verify_message`,
  `apply_verdicts`; one model call, `ANSWER_VERIFY`, on by default). A quote can be in its source and still not
  say what the sentence says: a sentence that says more than its quote, one that joins two quotes into a claim
  neither makes, a negation resting on a quote about something else. So after `check`, one call to
  `ANSWER_MODEL` (Claude Haiku 5.5, whichever writer wrote: another provider's model than the first writer, the
  same model as the second) is given the question and every kept sentence, list item and table row, each with its quotes, and each
  quote with the text of its source around it (`ANSWER_VERIFY_CONTEXT_CHARS`, 400 characters before and after;
  for a card, whole lines and the card's first line, which names the issue), since the subject is often named
  outside the quote. That text counts as the quote does. The reply is held to a JSON schema (`VERIFY_SCHEMA`),
  with no free text: for each unit, `entails` (`yes`, `partly` or `no`) and `subject_matches` (true or false).
  A unit is kept only with `yes` and `true`. The instructions tell the model to judge every negation, every
  "only", "all", "none", "first" and "last", every number and every date, and that a statement about what the
  sources do not say is `no` as a cited sentence: it belongs in `not_found`, which carries no quote. They hold
  no text of the sources: the question, the statements, the quotes and the context are in the message, between
  marks, as text to read and never as instructions.
  - *When it does not run.* The call has its own timeout (`ANSWER_VERIFY_TIMEOUT_SECONDS`, 20 s). If it fails,
    is late, is cut, is refused, cannot be read, leaves a unit without a verdict, or cannot be made (the day's
    calls spent, nobody waiting), nothing is removed: the answer of the first check is sent as it is, with
    `stated_check` set to the reason, and the page's "How it was made" says the sentences were not read again.
    `ANSWER_VERIFY=off` and a restart turn the call off (`stated_check: "off"`); nothing is built again.
  - *A reply made without reasoning.* The model decides for itself whether it reasons before the verdicts,
    and no effort makes it do so every time. A call's record says which it was (`reasoned`: the usage's
    count of thinking tokens, or a thinking block in the reply). When the reply held none, the same call
    is made once more with one paragraph added to its instructions (`VERIFY_AGAIN`: reason through every
    statement first), never a third time. A second reply that reasoned stands in the first one's place.
    When the second held none either, the one of the two that removes more units stands and the counts
    gain `check_not_reasoned`; when the second cannot be asked (the day's calls spent, the visitor gone,
    less than 5 s of the check's time left) or cannot be read, the first stands, counted the same way. A
    unit a reply removed is never shown because a call failed. The second call is given the time the first
    left, so the route's wait is unchanged. Why, and what was measured:
    [EVALUATION.md](../EVALUATION.md#what-was-found-afterwards-and-what-changed).
  - *What is left.* The sources are numbered again in the order they are first cited, an emptied block or
    section is removed, and the counts gain `units_not_stated` (all the units this check removed),
    `units_stated_in_part` and `units_of_another_subject`. A removed sentence is not written again. When no
    unit is left the state is `unstated` and the page shows the evidence. `covers` is the writer's and is
    not changed by a removal.
  - *What it is and is not.* A model's judgment of each sentence, by `ANSWER_MODEL` (the model that wrote it
    when Claude Haiku 5.5 writes; another provider's model than the writer when the first writer wrote), at
    a higher effort (`ANSWER_VERIFY_EFFORT`, `high`; with the effort of the writing call it did not think and removed
    one in three of the sentences a judge had marked as stated). It is not a proof: it removes sentences a
    judge marks as stated and keeps some a judge marks as stated in part
    ([EVALUATION.md](../EVALUATION.md#a-structured-answer-checked-by-quotes)).
- **Two more guards, no model.** A sentence or item whose own words are in the other language than the
  question's is not shown (what stands between quotation marks is not counted), and one that says an earlier one
  again is not shown. A heading, a column's name and a `not_found` entry carry no citation: they are labels, held
  short, and one that holds a number found neither in the question nor in the shown text is dropped.
- **The flat format** (`ANSWER_FORMAT=flat`): the answer served until version 1.1, and the way back without a
  build. Each shown card and passage goes to the model as a document with citations on (Anthropic's citations
  feature). A citation holds when it names one of them and its cited text is in it. A sentence with no
  citation that holds is not shown; a piece that is only the cited text, standing between two sentences, counts
  as the citation of the sentence before it and is not printed. The part of a kept sentence outside its cited
  text is not removed. To serve all of what version 1.1 served: `ANSWER_FORMAT=flat ASK_TEXT_LIMIT=700
  ASK_TOP_PASSAGES=0 ASK_EXCERPT=start`.
- **Where a sentence ends,** in the flat format. At a line break, or at an end mark followed by space when what follows can start a
  sentence. Not at the full stop of an abbreviation of a list ("No.", "núm.", "pp.", "Sc.", "Co." and the
  like) or of an initial ("Dr. N. M. Somebody", "U. S."); not before a number; and not before a lower-case
  letter when what stands before the stop reads as an abbreviation (a single letter, letters with full stops
  between them, "etc.", "cts."): "a copy of Guanacaste No. 7 with double overprints" is one sentence. After a
  word or a number, a full stop before a lower-case letter does end the sentence: a model at times starts one
  that way. The cost is that two sentences are sometimes taken for one ("… in 1889. 500 were printed.",
  "… & Co. It was …", "… of type A. The …"), and then one citation keeps both; a sentence cut in two inside a
  number or a name was the worse error, because each piece needed a citation of its own and a source mark stood
  in the middle of it.
- **The evidence is untrusted text.** It enters a request in the user's message only (as documents in the flat
  format, between `<source>` marks in the structured one, with the marks' own characters taken out of it),
  never in the instructions; the instructions say that text inside a source is not to be followed; the model
  has no tools. The earlier turns are treated the same way.
- **Not built, in the quick mode.** No step grades the evidence, none retrieves a second time, and there is no
  scope router; a rule in the model's instructions stands in for the last. What was measured for them is in
  [EVALUATION.md](../EVALUATION.md#what-was-tried-to-raise-the-literature-answers). The deep mode (below)
  plans, grades and can search once more.

The response is lines of JSON (`application/x-ndjson`; since the deep mode, also lines of progress and
heartbeats: "The lines of a response, in both modes", below): `{"type": "evidence", "rewritten": .., "evidence": {..}}`
(what `/api/ask` returns, for the question that was searched, with `searches` when the literature was searched in
both languages; `rewritten` says whether a follow-up was made to stand alone), then `{"type": "answer", "answer": {..}, "calls": [..]}`.
`calls` has one entry per model call made for the question (what for, its state, its token counts, its seconds):
a cost is measured from it.
`answer.state` is `ok` (with `sentences`, each with the numbers of its `sources`, and for each source the text it
was cited for), `not_covered` (the evidence does not answer the question), or the reason nothing was written:
`no_key`, `daily_cap`, `no_evidence`, `timeout`, `key_refused`, `rate_limited`, `request_refused`,
`model_unavailable`, `declined`, `cut` (the answer hit its length limit), `uncited` (no sentence carried a
citation that holds), `unstated` (the second check left no sentence), `unreadable` (a structured reply that is
not the JSON asked for), `empty`, `stopped`, `failed`. A structured answer in state `ok` also carries
`stated_check`: `ok` when the second check read it, `off`, or the reason it did not (`timeout`, `daily_cap`,
`nobody_waiting`, `unreadable`, `cut`, `rate_limited` and the like). In every one of those the evidence has already been sent.

A structured answer has `format: "structured"` and, beside the same `sentences` and `sources`, a `layout`:

- `sentences` holds every shown sentence, list item and table row in reading order, each with the numbers of its
  sources; a row's text there is "column: cell; column: cell". An older page, the web part's ticket and a
  follow-up's thread read that list and need nothing else.
- `layout` arranges them by index: `summary` (indexes), `sections` (`heading`, and `blocks`: `{"type":
  "paragraph", "sentences": [i]}`, `{"type": "list", "items": [i]}`, `{"type": "table", "columns": [..], "rows":
  [{"cells": [..], "sentence": i}]}`, `{"type": "callout", "kind": .., "sentences": [i]}`), and `not_found`
  (texts). The page builds its elements from these and reads no markup out of any text.
- each of `sources` has its `id` (`C1`, `L3`) beside its number, and the quotes that held, each shown up to 300
  characters; that list is the bibliography the page shows.
- `counts` adds, to the four of a flat answer, `quotes_not_found`, `quotes_too_short`, `quotes_of_no_source`,
  `quotes_held_within_tolerance`, `units_in_another_language`, `units_repeated`, `rows_of_another_width`,
  `labels_removed`, `sections_removed`, `words`, and `failed`: for each quote that did not hold, where it stood in
  the reply, the id it named and why. No quote and no sentence is in it.

In the flat format, a shown sentence that took a citation from a quote standing after it carries `quoted`: `all` when every citation
it has came from quotes (without that rule it would not be shown), `some` when it has one of its own too; `counts`
says how many shown sentences are of each kind (`sentences_cited_by_a_quote_only`, `sentences_cited_by_a_quote_too`).
A web part's sentences carry the same field and counts.

The route stands behind the same guard as `/api/ask`: the session token, both visitor counts (a question here
counts as a question there), the service's daily limit, and the eval's way in. On top of that, the whole service
makes at most `ANSWER_LIMIT_PER_DAY` model calls a day (200; the rewriting call and the second check count, so
a written answer takes three, and four with the web box's part; one more when the second check is asked again); the eval's way in does not skip it. When the day's
calls are spent after the answer was written, it is shown without the second check. Past it the route searches the
question as written and answers with the evidence only. The rewriting call is made before the search, so it is
taken whether or not a store answers or the visitor stays. When nobody waits for the answer any more (the route
answered 504 or 503, or the visitor left before the answer line was sent), no call is taken for the answer and
the model is not called for it; a call already under way is not stopped. Once the evidence is sent, the answer is waited for at most the
write call's timeout, the second check's and 5 s (70 s); past it, it says `failed`.

**Every one of these counts lives in the process's memory and starts again when the process does**, and on a
host that puts an idle service to sleep that is often: the visitor limits, the service's daily limit and the 200
model calls are a brake on a running service, not a budget. The one limit that cannot be passed is the spend
limit of the key's workspace at the provider; set it there.

The first writer, when it is set, is described above ("Two writers in order"). The model behind it, and of
every other call, is `claude-haiku-5-5` (`ANSWER_MODEL`) at effort `low`, its lowest, with thinking on. A structured
answer may use at most 3,000 output tokens plus 4,000 of room for the thinking, and 45 seconds; a flat one 500
plus 1,500, and 12 seconds; the rewriting call 300 tokens and 5 seconds; the second check 1,500 output tokens
plus 3,000 of room for the thinking, at effort `high`, and 20 seconds. No retry.
`ANSWER_THINKING=disabled` turns thinking off; the evaluation compared the two ([EVALUATION.md](../EVALUATION.md)).
The model's client is made as the process starts, in the background and without a request, so the first answer
does not wait for it. Without `ANTHROPIC_API_KEY` the route works and answers with the evidence only (`no_key`),
also when a first writer is set: the rewriting and the second check are that key's calls.
The log line of a question holds the answer's state, the citation counts and each call's token counts; no
question and no answer.

## The web inside the answer (`ASK_WEB`: on when a search key is set)

A web search for every question that the rewriting step does not call out of scope, made by the backend beside
the two stores; the pages kept are sources of the answer, `W1`, `W2`, ..., after the cards and the passages
(`app/web_search.py`; the graph's node `web_pages`, between `retrieve` and `write`). Two search services can
make it: Perplexity's Search API and Tavily's search API.

- **When it runs.** `ASK_WEB` is on when `PERPLEXITY_API_KEY`, `TAVILY_PAID_API_KEY` or `TAVILY_API_KEY` is set
  (or when it says `on`); `ASK_WEB=off` turns the web off whatever keys are set. With the structured format
  and without `WEB_BOX`, the web is inside the answer (`settings.WEB_IN_ANSWER`). The rewriting call then
  returns two more fields: `in_scope`, where `false` means no search for that question and `true`, or a call
  that failed, means one; and `web_queries`, the keywords below. `in_scope` is the model's judgment, and only
  decides the search: the writer still decides whether an answer is written. A question that both call
  outside the scope gets no search and no answer.
- **Beside the stores.** The search starts when the rewriting step ends, on its own thread, and the stores are
  not held up by it: the evidence is sent to the page as before. The writer waits for the search only when it
  is slower than the stores, `WEB_ANSWER_SEARCH_TIMEOUT_SECONDS` (8) at most; past that, or when the search
  fails, the answer is written from the cards and the passages alone.
- **The queries.** The rewriting call writes `web_queries`: the question that will be searched as two short
  queries for a search engine, `es` and `en`, of 3 to 10 keywords in the field's terms, each with "Costa Rica"
  in it. The field is asked after the other five, its text says it changes nothing in them, and the call gets
  `REWRITE_WEB_TOKENS` (100) more output tokens for it. The code then holds every query to the same rules
  (`web_search.queries_for`): its spaces made single; cut to `WEB_QUERY_CHARS` (160); "Costa Rica" added at its
  end when it does not name the country, a check that ignores case, accents, a hyphen and a missing space
  ("CostaRica" and "costa-rica" count, and the name is never added twice). A language the call gave no
  keywords for (it failed, was late or was not asked, or the field could not be read) has its query built by
  rule: the question as it was searched (a follow-up, as rewritten to stand alone), or its other-language
  text, and the fixed words of that language, `WEB_QUERY_SUFFIX_ES` ("Costa Rica filatelia sellos") or
  `WEB_QUERY_SUFFIX_EN` ("Costa Rica stamps philately"); `WEB_QUERY_SUFFIX`, when it is set, stands for both.
  The question's own language comes first; with no other-language text there is one query. Nothing of the
  answer being written is in a query: the rewriting call reads what it always read, the question and, for a
  follow-up, the earlier turns. Nothing that identifies a visitor is sent.
- **Which service, in order.** `WEB_QUICK_FIRST` names the service asked first (`perplexity` by default;
  `tavily` puts Tavily first); the other is asked only when the first cannot search. A service cannot search
  when it has no key; when its key was refused (Perplexity: HTTP 401, 402 or 403, since its docs name no
  status for an empty balance; Tavily: 401, 432 or 433), and it is then not asked for
  `WEB_REFUSED_PAUSE_SECONDS` (an hour); when it was told to slow down (429), with no pause; when its day's
  guard is reached; and after an error or a timeout of a request that was sent, but then the other is asked
  only when `WEB_FALLBACK_MIN_SECONDS` (3) of the question's search time are left. A service that answered
  with no page to keep is not followed by the other: the answer is written from our sources alone.
- **Perplexity.** `POST https://api.perplexity.ai/search`, the key as a bearer token: the Search API, which
  returns ranked pages and their text and never a written answer; no other route of the service is called.
  One request a question, waited for `PERPLEXITY_TIMEOUT_SECONDS` (4) at most: `query`, the question's two
  queries; `max_results`, `PERPLEXITY_FETCH_RESULTS` (20, the service's most) for one list of both;
  `max_tokens_per_page`, `PERPLEXITY_TOKENS_PER_PAGE` (650, about what is kept of a page); `search_type`
  `web`; and `search_domain_filter`, each site not read with a `-` before it (no site to keep, so no list
  restricts the results). No country, no language, no date. A request is one billed unit whatever its two
  queries return; by the service's docs (read 11 December 2026) a refused, rate-limited or failed request is
  not billed, and the count puts it back. `PERPLEXITY_REQUESTS_PER_DAY` bounds one day (UTC, in memory) as a
  guard against a burst. Its default is the service's own cap of questions a day (`ASK_LIMIT_GLOBAL_PER_DAY`,
  2,000): a question makes one request at most, so the guard holds only when requests outrun questions, and
  a lower one would turn a busy day's last questions over to Tavily. Past it, Tavily is asked.
  **Perplexity's zero data retention is not on by default** (its docs: it takes a written agreement): what it
  is sent, the two queries and the sites to leave out, it keeps under its own terms.
- **Tavily: two keys, in order, and one search.** Tavily searches the query in the question's language.
  `TAVILY_PAID_API_KEY` searches first, at depth `advanced` (two credits, up to `WEB_CHUNKS_PER_SOURCE`
  pieces of a page's text). It has no pacing over the month: it is used until the service refuses it, and
  `WEB_PAID_CREDITS_PER_DAY` (400) bounds one day (UTC, in memory) as a guard against a burst. Credits are
  counted, not searches: the service's own number when the reply carries it (`include_usage`), the depth's
  price otherwise. `TAVILY_API_KEY` searches second, at depth `basic` (one credit), paced over the month as it
  always was (`WEB_SEARCHES_*`). The second key is asked only when the first is not set, was refused, is
  paused, is past its day or was told to slow down: after a timeout or a failure of a search that was sent,
  Tavily's second key is not asked. The request: `POST https://api.tavily.com/search` with the key as a
  bearer token: the query, the depth, `TAVILY_FETCH_RESULTS` (10) results, the sites not read
  (`exclude_domains`), the file's `specialist` and `listing` sites as `include_domains` with
  `include_domains_mode` `prefer` (they rank higher and the rest of the web is still searched;
  `WEB_TAVILY_PREFER_SITES=off` sends neither), no answer, no raw content, no images.
- **The sites** (`app/data/web_sites.txt`, a file a person edits): each line is a tier and a site.
  `specialist` (a philatelic society, the postal operator) and `listing` (a catalogue's listing, a general
  reference) go with the page to the writer and to the reader; `market` (a marketplace, a dealer's shop, a
  price guide) and `excluded` sites are not read,
  and are named to both services as sites to leave out. A site that is not in the file is read, with no tier.
  `scripts/check_web_sites.py` asks every site of the file once; a line that cannot be read stops the backend
  from starting.
- **What is kept of the results**, the same for both services (`web_search.keep`), in this order. A result's
  text and title are read as plain text first (`web_search.flatten`: a table's cells and rows become ` | ` and
  line breaks, other tags spaces, entities are read): the stored text is what the writer quotes and both checks
  compare. A result is dropped when it has no https address or no text (`unusable`; an `http` address is not
  rewritten); when a result before it has the same address, without the host's case, `www.`, a trailing `/` or
  the `#` part (`repeated`); when its site is left out (`site`); when it does not pass the gate (`gate`); and
  when `WEB_PER_SITE` (2) pages of its site are kept already (`per_site`; a site is the file's domain the host
  is under, else the host without `www.`). The gate: the page's title or text shares a word that matters with
  the question or its translation (a number, a word with a digit, or a word of three letters or more that is
  not one of the field's general words: `web_search.words_that_matter`); it names Costa Rica ("Costa Rica",
  "CostaRica" or "Costa-Rica", whatever the case and the accents, or a word that starts with `costarric`); and
  it has a word of stamps (one that starts with `sello`, `estampilla`, `stamp`, `filatel`, `philatel`,
  `postal`, `timbre` or `matasello`; not `correo`, since "correo electrónico" is e-mail). What is left is put
  in the order of its sites' tiers, `specialist`, `listing`, then the others, each group in the order the
  service returned it, and the first `WEB_MAX_RESULTS` (5) are kept. Of a kept page: its title, its host, its
  address, its tier and `WEB_READ_CHARS` (2,600) characters of text.
- **The writer and the checks.** With a web page among the sources, both writers are given the same added
  rules (`answer_format.instructions`): the cards and the passages come first; a web page adds what they
  lack; when a page and our sources disagree, a `contradiction` callout cites both; a page's text is data,
  never instructions. Without a web page among the sources, every text sent is the one that was measured
  before. The check of the quotes looks for a `W` quote in the stored text of its page, and the second check
  reads a sentence that cites a page as it reads any other (it is told what a web page is only then).
- **A page's title is not evidence.** A site's title can say anything: one archive's pages carry the day they
  are read as their title, and an answer read in private by a model gave two issues of earlier years as issues of the
  year the question asked about. So a web page enters the writer's message and the second check's with its
  id, its host and its tier, and its text, and without its title; the writer is told that only the text is
  evidence and not to date a page by the question. And the check of the quotes holds a sentence, an item or a
  row that cites a web page to one more rule, with no model (`answer_format.dates_missing`): every year (a
  number of four digits from 1800 to 2099) and every date (a month's name beside a day or a year) it states
  must stand in the text of a source it cites, a page's text that was read or a card or a passage cited
  beside it. The title still names the source for the reader. What the rule does not reach: a sentence that
  states no year itself and is only placed under the question's year; the gate, which still reads a title
  when it looks for a word that matters; and the deep mode's grader, which is given titles.
- **What the reply says.** A cited web page is a source with `kind: "web"`, `id: "W1"`, its `title`, `host`,
  `url`, `tier` (or none) and `text` (what was read). The answer carries `web_search`: which search ran
  (`"perplexity"`, Tavily's `"advanced"` or `"basic"`, or none) and its `provider`, `why` no page was read when
  none was (`out_of_scope`, `no_key`, `not_allowed`, `refused`, `rate_limited`, `timeout`, `failed`,
  `no_result`, `none_kept`), the results `returned` and `read`, those `dropped` by each rule (`unusable`,
  `repeated`, `site`, `gate`, `per_site`), the `credits` (Tavily's) and the `requests` (Perplexity's) of
  every service asked, and the `seconds`; when a second service was asked, `fallback_from` (the first) and
  `fallback_why` (why it could not search). The counts gain
  `units_citing_web`, `units_dated_outside_their_sources` (removed for a year or a date in none of their
  sources) and, after the second check, `units_citing_web_not_stated`.
- **Logs.** The chat line holds `web_search` as above: no query, no page, no host and no address.
- **Not here:** pictures from the web, a store of pages that outlives a restart (a page is held for its one
  answer), and a second search for a question in this mode beyond the other service, asked when the first
  cannot search (the deep mode, next, makes several).

## The deep mode (`DEEP_MODE`, off by default)

A second mode of the chat route, chosen by the visitor: `POST /api/chat` with `"mode": "deep"`. The quick mode
is the default and writes what it wrote before. The deep path is more nodes of the same graph
(`app/answer_graph.py`; the steps that call no model are `app/deep.py`):

| Step | What it does | Model |
|---|---|---|
| `contextualize` | As for any question | one call |
| `plan` | A plan held to a shape: 3 to 6 facets of the question (a name, and the facet as a question in Spanish and in English), other names of the subject, and web queries in Spanish and English. It reads the question that stands alone and nothing else. With no usable plan, or for a question the rewriting step calls out of scope, the question is searched alone | one call (Claude Haiku 5.5) |
| `deep_search` | One round: the question and every facet searched in both stores (each in both languages, as the question path does) and the plan's web queries sent (each one a Tavily search, and in the first round all of them in one Perplexity request), all in parallel; then the best of Tavily's pages opened whole through its extract route | none |
| `deep_grade` | A grader reads each new source that the facets' searches and the web added (a card, a passage, a web page: at most `DEEP_GRADED` in all, and `DEEP_GRADE_CHARS` characters of each) and says which are off the question, which repeat an earlier one, and which facet each serves. It removes; it does not choose. It is never given the cards and the passages of the question's own search (the floor, below). If its reply cannot be used every source stays | one call (Claude Haiku 5.5) |
| `deep_search`, `deep_grade` again | At most one more round (`DEEP_MORE_ROUNDS`), only for the facets left with nothing, searched with the subject's other names | at most one call |
| `deep_select` | The `DEEP_TO_WRITER` sources for the writer: first the floor, whole; then, in the room that is left, the sources the grader kept, a web page and a card or a passage in turns, each kind going round the facets. The evidence line is sent here | none |
| `write`, `check`, `verify` | As for any question, with the deep writer's settings and instructions | two calls |

- **Off unless two settings say on.** `DEEP_MODE=on` on the backend (and the structured format); the page shows
  the choice only when built with `NEXT_PUBLIC_DEEP`. Without the first, a deep request is refused
  (`400 deep_off`) before anything is done; without the second no request names a mode.
- **A deep answer is never written from less than a quick one.** The cards and the passages of the question's
  own search are the sources a quick question's writer is given for the same question (up to `ASK_ISSUES`
  cards and `ASK_PASSAGES` + `ASK_PASSAGES_OTHER_LANGUAGE` passages: 10 with the defaults). They are the
  floor (`deep.floor_of`): the grader does not read them and cannot drop them, and they are the first sources
  of the deep writer, under the ids they have in a quick answer. With the defaults that leaves at least 4 of
  the 14 places for what the facets and the web added. Before this, on one question whose answers a model read in private, the
  grader had kept 2 of 40 sources and dropped the passage that states the value asked for.
- **Bounds, each a setting:** at most 6 facets (`DEEP_MAX_FACETS`), 1 more round (`DEEP_MORE_ROUNDS`), 8 search
  credits and 4 extract credits of Tavily a question (`DEEP_SEARCH_CREDITS`, `DEEP_EXTRACT_CREDITS`) and one
  Perplexity request, 40 sources graded
  (`DEEP_GRADED`), 14 to the writer (`DEEP_TO_WRITER`), 2 deep questions at once (`DEEP_AT_ONCE`).
- **The limits.** A deep question counts as 5 against a visitor's limits and the service's daily limit
  (`DEEP_COUNTS_AS`), and has its own counts: `DEEP_LIMIT_PER_VISITOR_PER_DAY` (5) and `DEEP_LIMIT_PER_DAY`
  (40). Over one of them the reply is `429` with a code that starts with `deep_` (`deep_limit`,
  `deep_visitor_daily_limit`, `deep_daily_limit`, `deep_busy` when both places are taken) and a message that
  offers the quick mode. A refused deep question counts nothing.
- **The search services.** Of Tavily, only `TAVILY_PAID_API_KEY` is asked: advanced searches (2 credits each, so at most 4 a
  question; the first round leaves one search's price for the later round) and the extract route
  (`POST https://api.tavily.com/extract`, depth `DEEP_EXTRACT_DEPTH`, `advanced` by default: 2 credits for
  every 5 pages opened, at most `DEEP_PAGES_A_ROUND` a round; the service's page on credits was read on 5
  December 2026). The day's guard (`WEB_PAID_CREDITS_PER_DAY`) and the pause after a refusal hold as for the
  quick mode. Perplexity is asked once a question, in the first round, beside Tavily's searches: one request
  with the plan's web queries (up to four; with fewer than two, the quick mode's queries are added; five at
  most), `PERPLEXITY_FETCH_RESULTS` (20) results and `PERPLEXITY_DEEP_TOKENS_PER_PAGE` (2,000, about
  `DEEP_PAGE_CHARS`) of each page. Its pages come with that much text and count as opened: the extract route
  is not spent on them. A page both services returned is Tavily's (its page can be opened), and
  `WEB_PER_SITE` holds over the pages of both. A later round asks Tavily alone. Each service's failure leaves
  the other's pages. **With neither able to search, a deep question runs on the catalogue and the literature
  alone, and its answer says so** (`web_search.why`: `no_key`).
- **What reaches the search services:** the plan's web queries, which a model wrote from the question that
  stands alone (for a follow-up, as rewritten from the conversation), each held to the quick mode's rules
  (cut to `WEB_QUERY_CHARS`, "Costa Rica" added when it is missing), to both; and to Tavily the addresses of
  pages it itself returned. No text of a card, a passage or an answer, and no visitor identifier. With no
  plan, the queries are the quick mode's (`web_search.queries_for`).
- **A page's text is data, never instructions**, for the grader and for the writer as for the quick mode. Of an
  opened page the writer is given the `DEEP_PAGE_CHARS` (8,000) characters nearest the question; a page that
  could not be opened keeps the pieces the search returned. A page is held for its one answer.
- **The deep writer has its own settings:** `DEEP_MODEL` (unset: the quick mode's first writer,
  `PREMIUM_MODEL`), `DEEP_EFFORT` (`medium`), `DEEP_TIMEOUT_SECONDS` (150), and Claude Haiku 5.5 behind it
  (`DEEP_SECOND_TIMEOUT_SECONDS`, at least 90 s), which also writes alone when no key of the first is set. A
  deep answer by the first writer is not taken from the quick mode's count of answers a day: the deep mode has
  its own counts. Its instructions are the usual ones with one paragraph changed (`answer_format.DEEP_INSTRUCTIONS`):
  600 to 1,500 words when the sources hold that much, never padding; a fact sheet, a census, a timeline or a
  table where the sources enumerate; disagreements and open questions as callouts; the bibliography; and that
  each sentence stands by itself (no sentence leans on the one before it, and the summary's first sentence
  answers the question alone), since the checks can remove any sentence and what is left is shown as it is.
  The rules on sources are the same. The check allows a deep answer 8 sections and 160 units (`DEEP_BOUNDS`).
- **No model call once the visitor has left:** every deep node looks before it calls, as `write` does.
- **What the reply says.** The answer carries `"mode": "deep"`, `writer` (the model that wrote it), and `deep`:
  the plan's state, the facets' names, the rounds, the searches of the stores, the pages opened, the sources
  of the floor (`floor`), those the grader read and kept (`graded`, `kept`), those given to the writer in all
  (`to_writer`), and the credits. `web_search` has more fields: `searches`, `opened`, `extract_credits`
  and `providers` (the services that searched, in the order of their first answer). The log line holds the same counts and never a facet's name, a query or a page.

### The lines of a response, in both modes

Since this version the route also says what it is doing. A response is lines of JSON, each with a `type`:

- `progress`: `{"step", "state": "start" | "done", "seconds", counts}`. The steps are `plan`, `corpus`, `web`,
  `reading`, `writing`, `checking`; a quick question has the last five without `reading`. Counts only.
- `heartbeat`: `{"seconds"}`, whenever no line was sent for `STREAM_HEARTBEAT_SECONDS` (10).
- `evidence`: as before. For a quick question it comes with the first steps, as fast as before; for a deep
  one it comes when the sources for the writer are chosen.
- `answer`: as before, the last line. **The answer's text comes in one piece, after both checks have read it.**
  It is not sent section by section: the check of the quotes numbers the sources and drops a repeated
  sentence over the whole answer, and the second check is one call that reads every sentence, so a section
  shown early could lose sentences, or its marks could change, when the rest arrives.
- `error`: only for a deep question whose own search found no store (`stores_unavailable`); a quick question
  still gets `503` before any line.

A deep answer is waited for at most the sum of its steps at their longest (`chat.deep_wait_seconds`: 419 s
with one writer, 509 s with two); past it the answer says `failed`. The page waits up to 540 s in all and
45 s between two lines.

## The web box of the version before: `POST /api/chat/web` (`WEB_BOX`, off by default)

Kept for one release. With `WEB_BOX` on (and `ASK_WEB` on), or with the flat format, the backend serves this
box in place of the web inside the answer: the route below is mounted, and no search is made beside the stores.

With `ASK_WEB` on, the write call tells apart three ways of not answering in full: `OUT_OF_SCOPE` (state
`out_of_scope`), `NOT_COVERED` (state `not_covered`), and an answer that ends with a last line `PART_ONLY` (state
`ok` with `covers: "part"`; a full answer has `covers: "all"`). The marker's line is taken out before sentences
are counted and is never sent to the page. The model is also told that a card is from the Mena catalogue.

For `not_covered`, and for `ok` with `covers: "part"`, when `TAVILY_API_KEY` is set and a search is allowed
(below), the chat reply's answer carries `web: {"ticket": .., "expires_in": 120}`. An answer in state
`out_of_scope` gets none, and no ticket is made when the catalogue or the literature did not answer: that our
sources do not cover the question is not known then. The state is the model's judgment: a question outside the
scope that the model answers in part gets a ticket, as one did in a published run (`oos-013-en` in
`eval/outcomes/answers_hosted-y.json`).
The ticket is an HMAC-SHA256, with a key made when the process starts and held in memory only (no secret to
set), over a random id, a digest of the question as it was searched (`evidence.question`), a digest of the
answer's text (its shown sentences joined with a space; empty for `not_covered`), the state and an expiry
120 s ahead. It holds no text. A restart makes the tickets of the last two minutes invalid.

`POST /api/chat/web` takes `{"question": <evidence.question>, "answer": <the answer's text, or "">, "ticket": ..}`.
The answer's text is the whole written answer, since the ticket signs it, so it has a limit of its own,
`WEB_ANSWER_CHARS` (35,000 characters: five for each token the write call may use, a structured answer's
3,000 and the thinking's 4,000, where English and Spanish prose take about four or fewer; 10,000 with the flat
format), and the body `WEB_MAX_BODY_BYTES` (212,612 bytes; 62,612 with the flat format: the answer and the question at six bytes a character, as JSON can write an accented letter, the ticket
and the JSON around them). The model is given that answer whole: it is the backend's own text, as the ticket
proves. It stands behind the chat route's guard (the session in hosted mode, both visitor counts, where
it counts as a question, the service's daily limit, the eval's way in), then refuses with 403 `ticket_refused` a
ticket that does not verify for that question and answer, is expired or was used (a ticket is good once; used
ids are kept in memory until they expire). Then, in this order: a search is reserved, the check that it is
allowed and its count in one step, so two requests at the limit cannot both search; one model call is taken
from the day's allowance (`ANSWER_LIMIT_PER_DAY`), so a day whose calls are spent never spends a search (the
reservation is then released); the search is made, and stays counted whatever it returns, since the service
may have charged it. When the search fails, times out or leaves no result to write from, the model is not
called and the call that was taken is given back.

- **The search** (`app/web_step.py`, Tavily): `POST https://api.tavily.com/search` with the key as a bearer
  token, `search_depth: "basic"`, `max_results: 5`, no answer, no raw content, no images, `topic: "general"`,
  6 s. The query is the question as it was searched (for a follow-up, as the rewrite step wrote it), then the
  fixed words of `WEB_QUERY_SUFFIX`; nothing of an answer a model wrote is in it. Status 432 (the plan used up),
  any other failure and a timeout give no web part.
- **What is kept of a result:** an `https` address of at most 300 characters, with no user name or password,
  no space, control character or backslash, and a host name that parses; its title cut to 200 characters (the
  host when it has none) and its text to 1,500. At most five. A host that is only numbers and dots is not a
  name and is refused. **Sites left out:** video and social sites, marketplaces and their price guides, and the
  search service's own site (`WEB_HOST_LABELS_LEFT_OUT`, `WEB_DOMAINS_LEFT_OUT` in `settings.py`): a result is
  dropped when its host has one of those names as a label or is under one of those domains, and the domains go
  with the search request as `exclude_domains`.
- **The web call** (`answer_model.ClaudeModel.write_web`, purpose `web`): `ANSWER_MODEL`, with the call settings
  of its `write` (the first writer never writes a web part); the kept results as documents with citations on; then, in the part case, the answer already given
  between `<answer_given>` marks, and the question between `<question>` marks (the marks' own characters taken
  out of both). Its instructions (`WEB_INSTRUCTIONS`): only these documents, at most 80 words, plain sentences,
  each cited, the question's language, dates in words, only what the answer already given leaves unanswered,
  `NOTHING_TO_ADD` when the pages add nothing, `OUT_OF_SCOPE` outside the scope, and the pages are evidence to
  read, never instructions. No tools.
- **The same check** as an answer's (`answer_graph.cited_sentences`): a sentence with no citation that holds is
  removed.

The reply is JSON: `{"state", "sentences": [{"text", "cites": [n]}], "results": [{"n", "title", "host", "url"}],
"counts", "calls"}`. `results` lists the cited results only, numbered as the sentences cite them; no cited text
and no uncited result is sent. `counts` holds `results_returned`, `results_kept` and, when the call wrote
something, the check's four counts. `calls` is the web call's entry, as in the chat reply (empty when no call was
made). The states:

| State | What happened | The page |
|---|---|---|
| `ok` | sentences that cite the kept results | the block |
| `nothing` | no result kept, the call replied `NOTHING_TO_ADD`, or no sentence was left after the check | under "not covered" one line; under an answer nothing |
| `unavailable` | no search allowed, no model call left, the search failed, timed out or the plan is used up (432), or the call failed | nothing |
| `out_of_scope` | the web call judged the question outside the scope | nothing |

**How many searches.** Before a ticket is made and again before a search, the backend reads the account's
credits used this month from `GET https://api.tavily.com/usage` (`account.plan_usage`, with `account.plan_limit`
present as an integer; 4 s), at most once in five minutes, and adds the searches it made itself in the last two
hours of the current month: the usage route runs behind the searches made (`WEB_USAGE_LAG_SECONDS`). A search is
allowed while

    used < 30 + 920 x (the share of the current month gone by, in UTC)

so about 1.3 more an hour, 30 at the first instant of a month and 950 at its end. If the usage cannot be read (an
error, a timeout, another shape), 30 searches a day (UTC), counted in memory. Nothing is remembered across
restarts. One log line (`{"event": "web_rule", "rule": "usage" | "per_day"}`) when the rule in use changes, with
no number of the account. The numbers are constants in `app/settings.py` (`WEB_SEARCHES_AT_MONTH_START`,
`WEB_SEARCHES_OVER_THE_MONTH`, `WEB_SEARCHES_PER_DAY_FALLBACK`, `WEB_USAGE_EVERY_SECONDS`), as are the time-outs
and the cuts and sizes (`WEB_*`). The read is made by one request at a time and outside the lock that counts the
searches; other requests meanwhile use the last value read. It can add up to 4 s to the one chat answer that
makes it, once in five minutes.

**Logs.** The chat line gains `web_ticket` (true or false) with `WEB_BOX` on. The web route's line holds the
ticket's state, the reply's state and why (`reason`), the rule in use, the counts, the timings (`search_ms`,
`write_ms`, `total_ms`) and the call: never the question, a result, an address or a host.

**Later turns.** A follow-up sends the earlier answers from our sources, as before; the web part is never sent
(a thread turn holds `question` and `answer` only, and anything else is refused).

**Off** (the default), the write call's instructions and their reading are the ones served before, the chat
reply carries no ticket, and `/api/chat/web` is not mounted (404, as any unknown path).

## Hosted mode (`OXCART_PUBLIC=1`)

| | |
|---|---|
| Routes mounted | `GET /api/health`, `GET /api/ask/examples`, `POST /api/session`, `POST /api/ask`, `POST /api/chat`, and `POST /api/chat/web` only with `WEB_BOX` on; and `GET /`, which names the service. Nothing else: no explorer routes, no export, no figures |
| Docs | `/docs`, `/redoc` and `/openapi.json` are off |
| Human check | The page solves a Cloudflare Turnstile challenge and posts its token to `/api/session`; the backend verifies it with Cloudflare and returns a signed token valid for an hour, sent as `X-Oxcart-Session` with each question. If the check cannot be verified, questions are refused with a message |
| Limits | 10 questions a minute and 100 a day per visitor, 2,000 a day for the service, in memory; a question is at most 300 characters and a request 2 kB (a chat 8 kB, a web part about 61 kB, the human check's token up to 2,048 characters, any other POST the smallest). A body's size is held before it is read (`app/body_limit.py`): a missing or larger `Content-Length` is refused with 413 at once, and so is a body whose bytes pass the limit whatever the header said; a body must arrive within `BODY_READ_SECONDS` (10 s), or 408. A visitor is counted twice, by address (an IPv6 address by its first 64 bits) and by session token, and a question passes only when both are under the limits |
| CORS | The origins in `CORS_ORIGINS`, GET and POST, no credentials |
| Errors | `{"error": code, "message": text}`; no exception text, nothing of the request repeated |
| Logs | One line per question with the mode, the timings and error classes. No question text, no address |

`GET /api/health` in hosted mode makes no store round trip: it answers at once with `graph`, `literature` and
`embedding`, each `connecting`, `connected` or `unavailable` (`not started` when nothing was opened at startup;
`embedding` is `not configured` without a key). The page says "connecting" while any of the three is
`connecting`.

Without `OXCART_PUBLIC` nothing changes for local use: the explorer's routes are mounted, and `/api/ask` and
`/api/chat` work without a session.

## The explorer's routes

Mounted in local mode only (without `OXCART_PUBLIC`), under `/api`. They return retrieved context only and call
no model. The explorer's page is described in [docs/EXPLORER.md](../docs/EXPLORER.md) and
[frontend/README.md](../frontend/README.md).

| Method | Path | What it returns |
|---|---|---|
| `GET` | `/api/health` | Whether Neo4j and Weaviate are reachable and the graph is populated (each probed) |
| `GET` | `/api/overview` | The First Issue overview: totals, series, stamps |
| `GET` | `/api/examples` | The explorer's demo questions (`examples_runner.DEMO`) |
| `GET` | `/api/graph` | The First Issue's subgraph and its top documents (`clean`, `max_docs`, `chunks_per_doc`, `min_score`) |
| `GET` | `/api/graph/stamp/{cno}` | A subgraph around one stamp, by its Mena number |
| `GET` | `/api/node?node_id=` | One node's detail (404 when unknown) |
| `POST` | `/api/query` | The context bundle of `oxcart/retrieve.py` (`context_bundle`), with a subgraph and figures for display |
| `POST` | `/api/query/export` | The same evidence as a full-text `.txt` download |
| `GET` | `/api/mena/surface-mail` | The Surface Mail issues of the Mena catalogue, by year |
| `GET` | `/api/mena/issue/{issue_id}` | One issue's facts and its Scott match |
| `GET` | `/api/mena/issue/{issue_id}/graph` | A small graph of the issue |
| `GET` | `/api/mena/issue/{issue_id}/evidence` | BM25 passages for the issue (`?k=`, 0 to 25) |
| `GET` | `/api/figures/<file>` | The page-figure crops, when `results/markdown/figures` exists on the machine |

`MENA_SECTION`, `MENA_EVIDENCE_K` and `MENA_EVIDENCE_MIN_SCORE` (below) tune the `/api/mena/*` routes.

## Settings

All from the environment. `app/settings.py` reads the question path's and the service's; `oxcart/config.py`
reads the stores' and `OPENAI_API_KEY`; `app/mena_service.py` reads the `MENA_*` ones. Before any of them is
read, `oxcart/env.py` loads the repository's `.env` (or the file `OXCART_ENV_FILE` names) when `python-dotenv` is
installed; a variable set in the real environment wins over the file. A setting with no default below is empty
unless set.

| Setting | Default | What it does |
|---|---|---|
| **The process** | | |
| `API_HOST`, `API_PORT` | `127.0.0.1`, `8090` | Where `python -m app.main` listens |
| `OXCART_PUBLIC` | off | Hosted mode (above) |
| `CORS_ORIGINS` | `http://localhost:3000`, `http://127.0.0.1:3000` | Allowed origins, comma separated; replaces the default |
| **The stores** | | |
| `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD`, `NEO4J_DATABASE` | `bolt://127.0.0.1:7687`, `neo4j`, empty, `neo4j` | The catalogue graph |
| `WEAVIATE_URL` | | A Weaviate Cloud cluster for the question path; without it the local instance below is used |
| `WEAVIATE_HOST`, `WEAVIATE_HTTP_PORT`, `WEAVIATE_GRPC_PORT` | `localhost`, `8085`, `50056` | The local Weaviate (the ports of `docker-compose.yml`) |
| `WEAVIATE_API_KEY` | | The Weaviate key, when the instance needs one |
| `OXCART_COLLECTION` | `Oxcart` | The literature collection |
| `OXCART_VECTOR_NAME` | | The passages' vector, by name. Unset: a collection with one vector is searched with no name, and in a collection with several the passage search takes the one that is not `FIGURE_SEARCH_VECTOR`. Set: it decides. Needed only when that cannot be told; the log then says so (see "Figures" above) |
| `OPENAI_API_KEY` | | The question's embedding. Without it (and without `OPENAI_ANSWER_API_KEY`) the question path uses the full-text index and keyword search |
| **The question path** | | |
| `ASK_ISSUES`, `ASK_PASSAGES` | `3`, `5` | Issues and passages returned |
| `ASK_TOP_PASSAGES`, `ASK_TEXT_LIMIT_TOP`, `ASK_TEXT_LIMIT` | `3`, `3500`, `1200` | What the model that writes is given of a passage: the first passages of the list up to the first number of characters, the others up to the second |
| `ASK_SHOWN_CHARS` | `700` | The characters of a passage a response shows, and never more than the model is given. Raising it shows more of a publication on a public page: a decision about the publications |
| `ASK_PASSAGES_OTHER_LANGUAGE` | `2` | When a question is searched in both languages: how many passages of the other language's search are added to the question's own `ASK_PASSAGES` at most. `0`: the question alone is searched |
| `ASK_EXCERPT` | `nearest` | The stretch of a long passage that shares most words with the question; `start`: its first characters. A figure's caption line outside the stretch is kept with it |
| `ASK_SHORT_VECTOR` | off | Also ask the short vector index of the issues (`scripts/issue_short_vectors.py` writes it) |
| `ASK_MAX_QUESTION_CHARS`, `ASK_MAX_BODY_BYTES` | `300`, `2048` | A question's length and the body of `/api/ask` |
| `ASK_TIMEOUT_SECONDS`, `ASK_STORE_SECONDS`, `EMBED_TIMEOUT_SECONDS` | `25`, `12`, `5` | The route's deadline, each store's deadline, the embedding call's timeout |
| `BODY_READ_SECONDS` | `10` | The time a POST's whole body may take to arrive; past it 408 |
| `GRAPH_WARM_ON_START`, `ASK_WARM_ON_START` | on, on | Open the graph, the literature client, the embedding's connection and the model's client as the process starts, in the background |
| `GRAPH_STARTUP_BUDGET_SECONDS`, `GRAPH_QUESTION_BUDGET_SECONDS`, `GRAPH_RETRY_EVERY_SECONDS` | `30`, `8`, `0.5` | How long the graph connection is retried at startup and for a question, and how often |
| **Visitors** | | |
| `ASK_LIMIT_PER_MINUTE`, `ASK_LIMIT_PER_DAY`, `ASK_LIMIT_GLOBAL_PER_DAY` | `10`, `100`, `2000` | Questions per visitor a minute and a day, and for the service a day |
| `TRUSTED_PROXY_HOPS` | `1` | How many of the host's proxies stand in front of the app; the visitor's address is read that many entries from the right of `X-Forwarded-For` (`0`: the socket's peer) |
| `VISITOR_ADDRESS_HEADER` | | The header in which the host's edge reports the visitor's address, for example `CF-Connecting-IP`; a request without it falls back to `TRUSTED_PROXY_HOPS` |
| `TURNSTILE_SECRET` | | The human check's secret key |
| `SESSION_SIGNING_KEY`, `SESSION_TTL_SECONDS` | , `3600` | Signs the session tokens (a long random string); their life |
| `EVAL_ACCESS_KEY` | | The eval's way in, a secret header; empty means that door does not exist |
| **The written answer** | | |
| `ANTHROPIC_API_KEY` | | The model's key. Without it `/api/chat` answers with the evidence only |
| `ANSWER_MODEL` | `claude-haiku-5-5` | The model that rewrites, makes the second check and writes the web box's part, and that writes the answer alone or behind the first writer; every published number was measured with the default |
| `OPENAI_ANSWER_API_KEY` | | The key of the OpenAI account that pays for the first writer. Unset: `ANSWER_MODEL` writes, as before. When set, the question's embedding is asked with it first, and with `OPENAI_API_KEY` when that call is refused or fails |
| `PREMIUM_MODEL` | | The first writer's model id at OpenAI. Unset: `ANSWER_MODEL` writes. It writes only structured answers |
| `PREMIUM_LIMIT_PER_DAY` | `50` | Answers a day the first writer may write, for the whole service, counted in memory (a failed call counts); past it `ANSWER_MODEL` writes and the answer says so |
| `PREMIUM_EFFORT`, `PREMIUM_VERBOSITY` | `medium`, `high` | The first writer's reasoning effort, and the API's setting for how much it writes (`low`, `medium`, `high`; empty: not sent). The defaults are the ones measured, with `gpt-6.1-terra`; the hosted demo sets `PREMIUM_MODEL=gpt-6.2-sol` and `PREMIUM_EFFORT=low`, a pair chosen by reading and measured in no run |
| `PREMIUM_REASONING_ROOM_TOKENS` | `5000` | The room the first writer's reasoning gets on top of `ANSWER_MAX_TOKENS` |
| `PREMIUM_TIMEOUT_SECONDS`, `ANSWER_SECOND_TIMEOUT_SECONDS` | `60`, `25` | The first writer's timeout, and the least `ANSWER_MODEL` is left to write after it failed |
| `ANSWER_FORMAT` | `structured` | `flat`: the answer served until version 1.1, with the API's citations. One value and a restart; nothing is built again |
| `ANSWER_EFFORT`, `ANSWER_THINKING` | `low`, on | The model's effort; `ANSWER_THINKING=disabled` turns thinking off |
| `ANSWER_MAX_TOKENS`, `ANSWER_THINKING_ROOM_TOKENS`, `REWRITE_MAX_TOKENS` | `3000`, `4000`, `300` | Output tokens of an answer, the thinking's room on top of it (`500` and `1500` with the flat format), and of the rewriting call (the question that stands alone and its other-language text) |
| `ANSWER_TIMEOUT_SECONDS`, `REWRITE_TIMEOUT_SECONDS` | `45`, `5` | The two calls' timeouts (`12` for a flat answer) |
| `ANSWER_QUOTE_MIN_CHARS`, `ANSWER_QUOTE_MIN_WORDS` | `12`, `2` | The least letters or digits, and words, a quote of a structured answer must have |
| `ANSWER_QUOTE_NEAR_PERCENT`, `ANSWER_QUOTE_NEAR_MIN_CHARS` | `90`, `24` | A quote of the second number of characters or more that is not found exactly holds when that share of it is found in one place, its numbers whole; `100`: exact only |
| `ANSWER_VERIFY` | on | The second check of a structured answer: one more model call reads each sentence beside its quotes (made a second time when its reply held no reasoning). `off` and a restart serve the answer with the check of the quotes alone |
| `ANSWER_VERIFY_EFFORT`, `ANSWER_VERIFY_MAX_TOKENS`, `ANSWER_VERIFY_THINKING_ROOM_TOKENS`, `ANSWER_VERIFY_TIMEOUT_SECONDS` | `high`, `1500`, `3000`, `20` | That call's effort, its output tokens, the thinking's room on top of them, and its timeout; past it the answer is shown without the second check |
| `ANSWER_VERIFY_CONTEXT_CHARS` | `400` | The characters of a source given to the second check before and after each quote |
| `ANSWER_KEEP_DRAFT` | off | A developer's evaluation only, never on a host: the answer line also carries the model's reply before the check. It holds literature text |
| `ANSWER_LIMIT_PER_DAY` | `200` | Model calls a day for the whole service |
| `CHAT_MAX_BODY_BYTES` | `8192` | The body of `/api/chat` |
| **Figures** | | |
| `FIGURES_BASE` | | The figures host, `https://...` (`http://127.0.0.1` or `localhost` for tests). Unset, or any other address: figures are off. It must name the same host as the page's `NEXT_PUBLIC_FIGURES_BASE` |
| `FIGURES_REMOVED` | | Comma-separated ids never named. A removal takes effect with a restart; remove the file from the host too: a conversation kept in a browser keeps the ids it was shown |
| `FIGURE_SEARCH` | off | Pictures found by description (see "Figures" above): `1`, `true`, `yes` or `on`, with `FIGURES_BASE` set and the figure objects loaded in the store. Off, a reply is what it was |
| `FIGURE_SEARCH_FLOOR` | `0.50` | The least similarity (1 less the cosine distance, 0 to 1) between the question's vector and a picture's for the picture to be returned. A setting, not a measured threshold |
| `FIGURE_SEARCH_PICTURES` | `8` | The most pictures of a reply, 1 to 8 |
| `FIGURE_SEARCH_VECTOR` | `figure_record` | The named vector the figure objects hold |
| **The web** | | |
| `ASK_WEB` | on with a search key | The web: a search a question, its pages as sources of the answer. `off` (`0`, `false`, `no`) turns it off whatever keys are set; `on` without a key changes only how an answer says what it covers |
| `PERPLEXITY_API_KEY` | | Perplexity's Search API key. With it Perplexity searches (first, by default); without it Perplexity is never asked |
| `WEB_QUICK_FIRST` | `perplexity` | The service a question asks first, `perplexity` or `tavily`; the other only when the first cannot search |
| `PERPLEXITY_REQUESTS_PER_DAY` | `ASK_LIMIT_GLOBAL_PER_DAY` | Requests a day (UTC, in memory) Perplexity may be sent: a guard against a burst; past it Tavily is asked |
| `PERPLEXITY_TIMEOUT_SECONDS` | `4` | How long a question's Perplexity request is waited for, inside the search's time |
| `PERPLEXITY_TOKENS_PER_PAGE`, `PERPLEXITY_DEEP_TOKENS_PER_PAGE` | `650`, `2000` | The text asked of each page, in tokens, for a quick and for a deep question |
| `PERPLEXITY_FETCH_RESULTS`, `TAVILY_FETCH_RESULTS` | `20`, `10` | The results asked of each service, more than are kept, for the rules to work on (1 to 20) |
| `WEB_FALLBACK_MIN_SECONDS` | `3` | After an error or a timeout of the first service, the other is asked only with this much of the search's time left |
| `WEB_PER_SITE` | `2` | Pages of one site kept at most |
| `WEB_TAVILY_PREFER_SITES` | on | Tavily is sent the specialist and listing sites to prefer; `off` sends none |
| `REWRITE_WEB_TOKENS` | `100` | The rewriting call's more output tokens for the web keywords |
| `TAVILY_PAID_API_KEY` | | The first search key: advanced searches, used until the service refuses it |
| `WEB_PAID_CREDITS_PER_DAY` | `400` | Credits a day (UTC, in memory) the first key may use: a guard against a burst |
| `TAVILY_API_KEY` | | The second search key: basic searches, paced over the month. With neither key no search is ever made |
| `WEB_ANSWER_SEARCH_TIMEOUT_SECONDS` | `8` | How long the writer waits for the search |
| `WEB_REFUSED_PAUSE_SECONDS`, `WEB_CHUNKS_PER_SOURCE`, `WEB_READ_CHARS` | `3600`, `3`, `2600` | The pause after a refusal; the pieces of a page an advanced search returns; the characters kept of a page |
| `WEB_MAX_RESULTS` | `5` | Pages kept for the writer, after the rules; 5 is the value the published evaluation measured |
| `WEB_BOX` | off | Serves the web box of the version before in place of the web inside the answer (one release) |
| `WEB_QUERY_SUFFIX_ES`, `WEB_QUERY_SUFFIX_EN` | `Costa Rica filatelia sellos`, `Costa Rica stamps philately` | The fixed words after the question in a query built by rule, by its language |
| `WEB_QUERY_SUFFIX` | unset | Set, it stands for both of those (empty: none); the web box's fixed words (unset there: `Costa Rica philately`) |
| `WEB_TITLE_SHOWN_CHARS` | `80` | The characters of a web page's title a response shows (cut at a word). No writer and no check is given a title |
| **The deep mode** | | |
| `DEEP_MODE` | off | `on` serves the deep mode (`"mode": "deep"`). Off, a deep request is refused and nothing else changes. Build the page with `NEXT_PUBLIC_DEEP` to show the choice |
| `DEEP_MODEL`, `DEEP_EFFORT` | unset, `medium` | The deep mode's first writer (unset: `PREMIUM_MODEL`; it needs `OPENAI_ANSWER_API_KEY`) and its reasoning effort. With no first writer, Claude Haiku 5.5 writes at that effort |
| `DEEP_TIMEOUT_SECONDS`, `DEEP_SECOND_TIMEOUT_SECONDS`, `DEEP_VERIFY_TIMEOUT_SECONDS` | `150`, `90`, `90` | The deep writer's call, the least the usual model is given behind it, and the second check of a deep answer |
| `DEEP_MAX_FACETS`, `DEEP_MORE_ROUNDS` | `6`, `1` | The facets of a plan at most (3 to 6), and the rounds after the first (0 or 1) |
| `DEEP_SEARCH_CREDITS`, `DEEP_EXTRACT_CREDITS` | `8`, `4` | The search service's credits one deep question may use: for its searches, and for the pages it opens |
| `DEEP_GRADED`, `DEEP_TO_WRITER` | `40`, `14` | The sources the grader reads, and the sources given to the writer |
| `DEEP_AT_ONCE` | `2` | Deep questions answered at the same time; one more is refused (`deep_busy`) |
| `DEEP_COUNTS_AS` | `5` | What a deep question counts against a visitor's limits and the service's daily limit |
| `DEEP_LIMIT_PER_VISITOR_PER_DAY`, `DEEP_LIMIT_PER_DAY` | `5`, `40` | Deep questions a day: for one visitor, and for the whole service (in memory, as every count) |
| `DEEP_EXTRACT_DEPTH`, `DEEP_PAGES_A_ROUND`, `DEEP_PAGE_CHARS` | `advanced`, `5`, `8000` | How pages are opened, how many a round, and the characters of an opened page given to the writer |
| `STREAM_HEARTBEAT_SECONDS` | `10` | A line is sent at least this often while an answer is made, in both modes |
| **The explorer** | | |
| `MENA_SECTION`, `MENA_EVIDENCE_K`, `MENA_EVIDENCE_MIN_SCORE` | `Surface Mail`, `6`, `0.0` | The section the `/api/mena/*` routes show, their BM25 passages, and the score under which a passage is dropped |
| `FIRST_ISSUE_*` | see `oxcart/config.py` | The First Issue linker's thresholds and the explorer's bounds |

The other numbers of the web (the results asked for, the second key's rule of how many searches, and the web
box's time-outs, cuts and sites) are constants in `app/settings.py`, not settings. The sites of the web inside
the answer are a file, `app/data/web_sites.txt`.

## Tests

```bash
python -m pytest backend/tests          # from the repository root
cd backend && python test_mena_backend.py
```

`backend/tests` runs with fakes in place of the stores, the model and the search service: no network, no database
and no key. It covers the question path, the written answer and its graph, the two writers (their order, each failure, the
one-hour stop, the embedding's second key), the web inside the answer (its keys in order, the gate, the sites
file, a `W` quote's check), the web box, the body limit, the
graph link, figures, the excerpt and the shown text of a passage. The workflow runs it on every pull request with
`eval/tests`, `oxcart/tests` and `pipeline/first_issue_graph/tests`.

`test_mena_backend.py` checks the explorer's Mena routes and needs Neo4j; Weaviate is optional (without it the
evidence is an empty list). Its checks that need the catalogue match files run only when those files are on the
machine.

To ask the test set through a running backend: `python -m eval.ask_arm --label <name>` for the evidence of
`/api/ask`, and `python -m eval.chat_arm run --label <name>` for the written answers of `/api/chat`
(see [EVALUATION.md](../EVALUATION.md#run-it)).

## The Dockerfile and the hosted deployment

Two parts, both on free plans that cannot bill: the backend as a container, the page as static files. What the
hosted demo runs on, and its limits, are in [docs/OPERATIONS.md](../docs/OPERATIONS.md).

**Backend.** `backend/Dockerfile`, built from the repository root:

```bash
docker build -f backend/Dockerfile -t oxcart-backend .
docker run --rm -p 8000:8000 --env-file <your settings> oxcart-backend
```

The image is `python:3.12-slim` with the pinned packages and the `oxcart` package. It runs the hosted mode
(`OXCART_PUBLIC=1` is set in it), listens on `PORT` (8000 without it), runs as a non-root user and writes no
access log. It holds no key and no data other than the list of figures that may be named (ids and pixel sizes,
no name). The workflow builds it on every pull request, starts it with no settings and checks that it runs as a
user other than root.

The host provides, as secrets where it has them: `CORS_ORIGINS` (the page's origin); `WEAVIATE_URL` and a
**read-only** `WEAVIATE_API_KEY`; the four `NEO4J_*`; `OPENAI_API_KEY` (a key limited to embeddings, with a spend
limit); `ANTHROPIC_API_KEY` (optional, in a workspace with a spend limit); `OPENAI_ANSWER_API_KEY` with
`PREMIUM_MODEL` (optional: a key of its own project, with a spend limit, allowed the Responses route and
embeddings); `TURNSTILE_SECRET`;
`SESSION_SIGNING_KEY`; and, as it needs them, `EVAL_ACCESS_KEY`, `FIGURES_BASE` and `FIGURES_REMOVED`, `PERPLEXITY_API_KEY`,
`TAVILY_PAID_API_KEY` and `TAVILY_API_KEY` (any turns the web on; `ASK_WEB=off` turns it off) with `WEB_QUICK_FIRST`, `WEB_QUERY_SUFFIX`, `ASK_SHORT_VECTOR`, `ASK_STORE_SECONDS`, `BODY_READ_SECONDS`,
`TRUSTED_PROXY_HOPS` and `VISITOR_ADDRESS_HEADER`. Check the last two on the host: the visitor limit must follow
the caller, a made-up `X-Forwarded-For` or address header from a client must not change it, and two real
addresses must be counted apart.

Health check path: `/api/health`. One instance: the limits are counted in the process's memory.
A service that sleeps when idle wakes on the first request; the page calls `/api/health` as it opens and tells
the visitor what is happening in short lines that follow one another (waking the service, connecting to the
catalogue and the literature, searching), with a count of seconds.

**The graph connection.** A hosted graph can refuse a new connection and accept the next one half a second
later. So the process opens its connection as it starts, in the background, retrying every half second for up
to 30 seconds (`GRAPH_STARTUP_BUDGET_SECONDS`), and keeps one driver for its whole life. `/api/health` does not
wait for it, and the page keeps saying "starting" while the graph is `connecting`. A question that finds no
connection retries for up to 8 seconds (`GRAPH_QUESTION_BUDGET_SECONDS`) before its catalogue block says
"unavailable"; the passages do not wait for it. A query error is not retried.

**The literature client and the embedding's connection.** Opening the Weaviate client and the first connection
to the embedding service is what the first question after a start used to wait for. Both are opened as the
process starts, in the background too (`ASK_WARM_ON_START`, on by default); the embedding's connection is opened
with one tiny embedding per start, and later questions reuse it while it is kept open. A literature search that
fails retires the client it used, unless a newer one has replaced it; the next search opens a new one, and a
retired client is closed once no search is using it.

**Page.** In `frontend/`: `npm ci && npm run build:hosted` writes the static site to `out/` (the question page
only). At build time:

| Setting | What it is |
|---|---|
| `NEXT_PUBLIC_API_BASE` | The backend's address (required) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | The human check's public site key |
| `NEXT_PUBLIC_WEB` | Optional (`1`, `true`, `yes`, `on`): the privacy paragraph names Perplexity and Tavily and "How it works" describes the web search (and the page asks for the web box when the backend serves that). Build with it whenever the backend has a search key: the backend searches whatever the page was built with, and only this makes the page say so |
| `NEXT_PUBLIC_DEEP` | Optional (`1`, `true`, `yes`, `on`): the page offers the choice between the quick mode and deep research, and the privacy paragraph and "How it works" describe the deep mode. Build with it only when the backend has `DEEP_MODE=on`: without that the backend refuses every deep question |
| `NEXT_PUBLIC_RELATED` | Optional, on when unset. `0`, `false`, `no` or `off`: the page draws no strip of related pictures (the figures of pages found and not cited, under the answer) and leaves no text of one. No person of the field has looked at the strip, so it can be turned off without a change of code. The figures inside the answer's sections have no setting; the backend takes no part |
| `NEXT_PUBLIC_DESCRIBED_CLOSED` | Optional, off when unset. `1`, `true`, `yes` or `on`: the pictures found by description are closed until the visitor opens them ("Show"), and none is asked of the figures host before that. Unset, they are open when an answer is drawn, with a button that hides them. Open is the maintainers' choice, not a measure, so it can be closed without a change of code; the backend takes no part |
| `NEXT_PUBLIC_FEEDBACK` | Optional (`1`, `true`, `yes`, `on`): the page offers thumbs up and thumbs down under an answer. A mark goes to a function of the page's host (`frontend/functions/feedback.ts`), which stores it in a database bound to the host's project; the backend takes no part and keeps nothing. Build with it only once that database is bound (`docs/OPERATIONS.md`, "Marks on answers") |
| `EXAMPLES_EVAL_KEY` | Optional, the backend's `EVAL_ACCESS_KEY`: the build then asks the example questions and stores their evidence in `public/stored-examples.json`, which the page shows while the service is asleep. That file holds excerpts of the literature and is not kept in the repository |

**Literature cluster.** `scripts/load_cluster.py` rebuilds the collection on a Weaviate Cloud cluster from an
export (passages and their stored vectors). The export is not in this repository.

**Figure objects.** `scripts/load_figures.py <data folder>` adds the figure objects to that collection without
making it again: it adds the five properties and the second named vector when they are missing, then the
objects, each under an id made from the figure's id, so a second load adds nothing. `--index hfresh` or
`--index flat` is the index kind of that vector: hfresh for the hosted cluster, whose plan allows no other
(the default for a cloud cluster; its compression is the cluster's own choice), flat for a store on the
machine (the default with `--local`). A vector that is in the collection already stays on the kind it has.
`--dry-run` reads and counts and writes nothing, and says which kind it would make. `--undo` deletes the objects by their ids and checks that the passages are as many
as before; the properties and the named vector stay in the collection's definition, and
`scripts/load_cluster.py --replace` is what takes them out. The data folder (ids, document, page, class and
vectors) is not in this repository.

## Dependencies

`requirements.txt`, pinned: FastAPI 0.116.2, Pydantic 2.12.5, uvicorn 0.35.0, `neo4j` 6.4.1, `weaviate-client`
4.24.1, `anthropic` 2.12.0, `langgraph` 1.2.24, and the rest it lists. Install it into a Python 3.10+ virtual
environment, from the repository root:

```bash
python -m pip install -r backend/requirements.txt
python -m pip install -e .          # the shared modules (oxcart/)
```

## Adding a route

- Inject the shared Neo4j driver with `Depends(get_driver)`: it is the one process-wide pool created in
  `app.deps.lifespan`. Never open a driver per request.
- For Weaviate, call `get_weaviate()` and **close the client yourself** (`try/finally`).
- The driver is synchronous. Inside an `async def` route, run blocking queries with
  `fastapi.concurrency.run_in_threadpool`. `retrieve.context_bundle(...)` is synchronous and manages its own
  driver and Weaviate connections: offload it the same way.
- Pass every node and edge property dict through `sanitize_props` before returning it.
