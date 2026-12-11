# Running the hosted service

How the service at [oxcart.chat](https://oxcart.chat) is run: its hosts, its limits, the web search's outside services,
and what is in place for running it as a service. Every setting named here is listed in
[backend/README.md](../backend/README.md#settings).

## Free hosting tiers, and their sleep

The service runs on free hosting tiers and sleeps when nobody uses it; waking it takes about half a minute, and the
stored examples on the page work meanwhile.

**The hosts are free tiers, and two of them stop when unused.** The backend's host puts it to sleep; it wakes in
about half a minute and the page says so. The literature's cluster (Weaviate Cloud, free plan) does not expire,
but its provider suspends a free cluster after 7 days without use, keeping the data, and deletes it after 30
(its documentation, read on 2026-11-22). A scheduled job outside this repository makes one read-only search of
it several times a day, and a heartbeat write to the graph database for the same reason. While either store
cannot be reached the page shows what the other returned and says which one is missing.

## What the limits are, and what they are not

A visitor may ask 10 questions a minute and 100 a day; the service takes 2,000 questions a day and makes at most
200 model calls a day (about 3.7 USD a month at the measured averages with Claude Haiku 5.5 writing: 66
questions a day at 0.00188 USD; with the first writer on and writing its 50 answers a day at 0.0100 USD,
about 15.9 USD a month, of which about 13.5 USD at OpenAI: that is `gpt-6.1-terra`, the writer that was
measured. With the hosted demo's writer, `gpt-6.2-sol` at reasoning effort `low`, an estimate and not a
measurement: about 0.016 USD a question, so about 24.5 USD a month at the same 50 answers a day, of which about
22 USD at OpenAI). A written answer takes three of
those calls: the query rewriting before the search, for every question; the call that writes the answer; and the
second check, which reads its sentences beside their quotes (the web box of the version before, when it is
served, adds one). So 200 calls are about
66 answered questions a day, where they were about 100 before the second check; the limit itself was not
raised. When the day's calls run out between the writing and the second check, the answer is shown without
that check and says so. A call can also be spent on an answer
that is not shown (a timeout, a failed call, a visitor who left), and the rewriting call is made before it is
known whether a store answers. All of these counts are counters of one process: they live in the server's memory and start again
whenever the service restarts, which on a host that puts an idle service to sleep happens many times a day.
They slow down a running service; they are not a budget. The one limit that cannot be passed is the monthly
spend limit of the model key's workspace at the provider. It is set there, not in this repository, and kept
low; when it is reached the page shows the evidence without a written answer.

## Which provider receives what

Query rewriting sends the question and, for a follow-up, the turns it follows to Anthropic. The search sends
the question and its translation to OpenAI, for their vectors. The writing call sends the question and the
cards and passages shown (of a passage, what the writer reads: up to 3,500 characters of the first three and
1,200 of the others) to OpenAI when the first writer writes, and to Anthropic when Claude Haiku 5.5 does; when
the first fails after it was asked, both received them. The second check sends the question, the kept
sentences and their quotes, each with about 400 characters of its source around it, to Anthropic. With the web
on, short keywords of the question that will be searched, which the rewriting call writes (or, when it gives
none, the question as it was searched with fixed words), go to one web search service: Perplexity, or Tavily
when Perplexity cannot answer; Perplexity's zero data retention is not on by default. The text read of the
pages kept goes with the cards and the passages to the provider that writes, and what an answer quotes of a page to Anthropic for the second
check. The call to OpenAI that writes asks that the reply not be stored (`store: false`).
In deep mode: "What leaves the service in deep mode", below. The same, with the code's names:
[backend/README.md](../backend/README.md#the-written-answer-post-apichat).

## The answer's format, and the way back

Since version 1.2 the backend writes a structured answer by default: a summary and sections, every sentence
with a quote of its source that a program checks, and then one more model call that reads each sentence beside
its quotes and removes those the quotes do not state in full ([backend/README.md](../backend/README.md#the-written-answer-post-apichat)).
For whoever runs the service:

- **The way back needs no build.** `ANSWER_FORMAT=flat` on the backend, and a restart, serve the answer of
  version 1.1: a few sentences with the API's own citations. With `ASK_TEXT_LIMIT=700 ASK_TOP_PASSAGES=0
  ASK_EXCERPT=start` beside it, the writer also reads what it read in version 1.1. The page draws either
  answer: one that comes with no layout is drawn as before.
- **The call that writes is longer.** It may use 3,000 output tokens and 4,000 more for its thinking, and is
  allowed 45 seconds. The whole reply is waited for: nothing is shown while it is written.
- **The second check is one more call, and it can be turned off.** When its reply held no reasoning (the
  model decides that for itself) the call is made once more, inside the same 20 seconds and as one more of
  the day's calls; a question's log line then holds two `verify` calls, each with `reasoned`. It is allowed 20 seconds; past that, or on
  any failure of the call, the answer is shown with the check of the quotes alone and "How it was made" says
  the sentences were not read again. So the backend waits up to 70 seconds for an answer (110 with two
  writers, below; the web search adds up to 14 to each) and the page up to 135. `ANSWER_VERIFY=off` on the backend, and a restart, serve the answer without that call: no build, and
  the page then says nothing of it. The log line of a question holds the check's call among its model calls
  (its state, tokens and seconds) and, in the counts, how many sentences it removed.

## Two writers, and the way back

The call that writes an answer can be given to a model at OpenAI, with Claude Haiku 5.5 behind it
([backend/README.md](../backend/README.md#the-written-answer-post-apichat)). Nothing else moves: query
rewriting and the second check stay on Claude Haiku 5.5. For whoever runs the service:

- **Two settings turn it on, and removing either is the way back.** `OPENAI_ANSWER_API_KEY` (a key of the
  account that pays for the writing) and `PREMIUM_MODEL` (the model's id) on the backend, and a restart. With
  either unset Claude Haiku 5.5 writes, exactly as before: no build, and the page says nothing of a second
  writer.
- **The key.** Make it in a project of its own, with a monthly spend limit set at the provider, allowed the
  Responses route and embeddings. The question's embedding is asked with this key first when it is set, and
  with `OPENAI_API_KEY` when that call is refused or fails; keep both.
- **What goes where.** With the first writer on, the question and the cards and passages shown go to OpenAI
  for the writing call, where before they went to Anthropic; when the first writer fails after it was asked,
  they go to both. The request asks that the reply not be stored (`store: false`). The second check still
  sends the question, the kept sentences and the text around their quotes to Anthropic. The page's privacy
  paragraph names both.
- **The hosted demo's settings.** The hosted demo's first writer is `gpt-6.2-sol` at reasoning effort `low`:
  two settings on the host, `PREMIUM_MODEL=gpt-6.2-sol` and `PREMIUM_EFFORT=low`, beside its key and its
  day's count (`PREMIUM_LIMIT_PER_DAY`). It was chosen by reading: three writers answered nine questions once
  each, no judge. It was not measured on the 151 questions: every number of the written answers in the
  results tables is `gpt-6.1-terra`'s run. Both checks read every answer, whoever writes it. Its cost is an
  estimate: about 0.016 USD a question of the test set's mix, from the tokens it wrote on the nine questions
  and its price (2.00 USD a million tokens in, 10.00 out, read on 4 December 2026), where `gpt-6.1-terra`'s
  run measured 0.0100. A look of five questions through the public service, not a measurement: it wrote the
  four answers, the checks removed no sentence, and the longest wait for an answer was 34.8 seconds
  ([EVALUATION.md](../EVALUATION.md#the-hosted-demos-first-writer-chosen-by-reading-not-measured)).
  To serve the measured pair, set `PREMIUM_MODEL=gpt-6.1-terra`, remove `PREMIUM_EFFORT`, and restart.
- **How much it writes.** The first writer has a paragraph of its own in the instructions (to give every fact
  of the evidence that bears on the question), the provider's setting for longer replies
  (`PREMIUM_VERBOSITY=high`) and reasoning effort `medium` (`PREMIUM_EFFORT`). With these a literature
  answer has twice the words it had without them, at 1.75 times the cost of a question and more than twice
  the wait
  ([EVALUATION.md](../EVALUATION.md#the-second-run-the-first-writer-told-what-to-give)). `PREMIUM_EFFORT=low`
  on the backend, and a restart, make it faster and cheaper with the same paragraph; that pair
  (`gpt-6.1-terra` at `low`) was seen on six questions and never judged. At `high` three of six answers were not written in the 60 seconds.
- **A day's count of its own.** `PREMIUM_LIMIT_PER_DAY` (50) answers a day, counted in the process's memory
  like every count here, a failed call included; past it Claude Haiku 5.5 writes and "How it was made" says
  the first model had written its answers for the day. A writing step takes one of the day's 200 model calls
  (`ANSWER_LIMIT_PER_DAY`) whichever model writes, and still one when both were asked.
- **When it fails.** Any failure of the first call (a refused key, no credit, a rate limit, a server error, a
  timeout, a reply cut short, a refusal, a reply that does not fit the schema) gives that answer to Claude
  Haiku 5.5, and the page says the first model was not available. After "no credit" or a refused key the
  first writer is not called for an hour; a restart forgets that. The log line of a question holds each
  writing call with its model and state, and never the provider's message.
- **The waits.** The first writer is allowed 60 seconds, Claude Haiku 5.5 behind it at least 25 (its own 45
  when the first failed at once), the second check 20: the backend waits up to 110 seconds for an answer (124 with
  the web search), and the page up to 135. The evidence is on the page all that time. The host must let a response stay open and
  silent that long between its two lines: the longest silence is the 110 seconds (124 with the web search), on the path where the first
  writer is late and the second slow. That was not tried on the host: the longest wait seen there is 34.8
  seconds, in a look of five questions.
- **What the page shows of the literature has not changed:** 700 characters of a passage (`ASK_SHOWN_CHARS`),
  though the writer reads up to 3,500 of the first three passages and 1,200 of the others. Raising that
  setting shows more of a publication on a public page; it is a decision about the publications, and it has
  not been taken.
- `ANSWER_KEEP_DRAFT` is for a developer's machine: with it a reply carries the model's draft, which holds
  literature text. It is never set on a host.

## The web, when it is on

With a search key on the backend, every question that the rewriting step does not call out of scope is
searched on the web, beside the two stores, and the pages kept are sources of the answer
([backend/README.md](../backend/README.md#the-web-inside-the-answer-ask_web-on-when-a-search-key-is-set)).
It adds outside services, one a question: Perplexity's Search API, or Tavily when Perplexity cannot answer
(with no Perplexity key, Tavily alone). What goes to them: the question that will be searched, as short
keywords in Spanish and in English that the rewriting step writes, with "Costa Rica" added by the code to a
query that lacks it; when that step gives none, the question as it was searched and its translation, each with
fixed words of its language. Tavily is sent the query in the question's language. Nothing of the answer being
written goes, and the earlier turns do not, though a follow-up's keywords can hold a subject named in an
earlier turn. Nothing that identifies a visitor is sent. Perplexity's zero data retention is not on by default
(its docs: it takes a written agreement): it keeps what it is sent under its own terms. The text read
of the pages kept goes with the cards and the passages to the provider that writes the answer, and what an
answer quotes of a page goes to Anthropic for the second check. No model call is added: a written answer is
still three, and the rewriting call writes the keywords with up to 100 more output tokens. Pages of video and social sites, of marketplaces, dealers' shops and price guides, and of the
search services themselves are never read; the list is a file, `backend/app/data/web_sites.txt`, which also names
the sites whose kind is shown beside a source. A person should look at that list from time to time: one site
was moved to the tier that is not read after an answer cited an asking price (a model reading answers in
private saw it; no person had). A page's
title is shown to the reader and given to no writer and to no check, since a site's title can say anything;
a sentence that cites a web page and states a year or a date found in none of the sources it cites is
removed, with no model.

For whoever runs the service:

- **Settings.** `PERPLEXITY_API_KEY` (Perplexity's Search API, asked first), `TAVILY_PAID_API_KEY` (Tavily's
  first key, advanced searches) and `TAVILY_API_KEY` (its second, basic searches): any turns the web on;
  `ASK_WEB=off` turns it off whatever keys are set. The way back to the order of before needs no build:
  `WEB_QUICK_FIRST=tavily` asks Tavily first, and with `PERPLEXITY_API_KEY` unset Perplexity is never asked.
  The page's privacy paragraph and `llms.txt` name Perplexity first whatever this setting says (they are
  written into the build): with `WEB_QUICK_FIRST=tavily` they give the order the other way round.
  `WEB_QUERY_SUFFIX` replaces the fixed words of both languages. Build the page with `NEXT_PUBLIC_WEB`
  whenever the backend has a search key: the backend searches whatever the page was built with, and only that
  build setting makes the privacy paragraph name the search services.
- **The wait.** The search runs beside the stores and the evidence is shown without it; the writer waits for
  it 8 seconds at most (`WEB_ANSWER_SEARCH_TIMEOUT_SECONDS`), and before it for what a refused key or a slow
  usage read can take, 6 seconds. So the backend waits up to 84 seconds for an answer with one writer and 124
  with two, and the page up to 135.
- **When there is no web.** No key, no service able to search, a search that fails or is late, no page kept:
  the answer is written from the catalogue and the literature alone, and "How it was made" says why. The log
  line of a question says which search ran and why none did; never a query, a page or a host.
- **The web box of the version before** (a short part under the answer, asked for by the page) stays for one
  release behind `WEB_BOX` on the backend; with it, no search is made beside the stores.

## How many searches

**Perplexity** is counted in requests: one a question at most (a quick question's, or a deep question's one
in its first round), each with its queries. By its docs a refused, rate-limited or failed request is not
billed, and it is not counted. `PERPLEXITY_REQUESTS_PER_DAY` bounds a day (UTC, in memory); by default it is
the service's own cap of questions a day, 2,000, since a question makes one request at most. Past it, or for
an hour after a refusal, Tavily searches.

Of Tavily, credits are counted, not searches: an advanced search is two, a basic one is one.

**The first key** has no pacing over the month. It is used until the search service refuses it (the key, the
plan's limit or the account's own limit), and is then not asked again for an hour; a restart forgets that. One
guard bounds a burst: `WEB_PAID_CREDITS_PER_DAY`, 400 credits a day (UTC), counted in memory, so a restart sets
it to zero. Past it, or while the key is paused, the second key searches.

**The second key** is paced as it always was. Its plan is a free one of 1,000 credits a month with no card:
that limit, the provider's own, is the ceiling, and a month that uses it up costs nothing. Below it the backend
paces the searches: one is allowed while the credits used this month are under `30 + 920 x the share of the
month gone by`, so 950 a month is a pacing target, not a ceiling the backend can hold: a quiet day leaves its
share for a busier one. The count comes from the search service's usage route, read at most once in five
minutes. **That route runs behind** (measured: 26 searches were not in it eleven minutes after the first, and
were fifty minutes after the last), so the backend adds the searches it made itself in the last two hours.
After a restart it knows only what the route says, and can allow a few more than the rule until the route
catches up. If the route cannot be read: 30 searches a day, counted in memory. The read is made on the
search's own thread, beside the stores, so it can hold back the answer that makes it by up to its timeout,
4 s, at most once in five minutes, and only when the stores were faster.

## The deep mode, when it is on

A second mode a visitor can choose, "Deep research": a plan of the question's facets, each facet searched in
both stores and on the web, the best pages opened whole, a grader that removes what is off the question, and a
longer answer from more sources
([backend/README.md](../backend/README.md#the-deep-mode-deep_mode-off-by-default)). The cards and passages a
quick answer would be written from always reach the deep writer; the grader removes among the others only.
**It is off unless two settings turn it on, so a deploy of this version changes nothing by itself.** The
hosted service has both.

For whoever runs the service:

- **To turn it on:** `DEEP_MODE=on` on the backend, and the page built with `NEXT_PUBLIC_DEEP=1`. Both: the
  backend refuses a deep request without the first, and the page shows no choice without the second. To turn
  it off, unset either; the first is enough and needs no build.
- **What it needs.** The model key, as the quick mode. For the web, `PERPLEXITY_API_KEY`, Tavily's first key
  (`TAVILY_PAID_API_KEY`), or both: Perplexity is asked once, in the first round, beside Tavily's searches;
  of Tavily the deep mode asks no other key. With neither, a deep answer is written from the catalogue and the
  literature alone and says so. `DEEP_MODEL` and `DEEP_EFFORT` choose its first writer apart from the quick
  mode's (unset: the quick mode's first writer at effort `medium`); with no key of the first writer, Claude
  Haiku 5.5 writes.
- **What a deep question uses.** Five model calls, six with a second round (the rewriting, the plan, the
  grader once or twice, the writer, the second check; one more when the second check is asked again), each one of the day's `ANSWER_LIMIT_PER_DAY`; at most
  8 search credits and 4 extract credits of Tavily's first key, inside its guard of a day
  (`WEB_PAID_CREDITS_PER_DAY`), and one Perplexity request, inside its own (`PERPLEXITY_REQUESTS_PER_DAY`). It counts as 5 questions against a visitor's limits and the service's, and
  has its own: 5 a visitor a day, 40 a day in all, 2 at once. All are settings, and all are counters in
  memory, as every limit here.
- **What leaves the service in deep mode.** To the search services, Perplexity and Tavily: web queries a
  model wrote from the question (for a follow-up, from the question as rewritten from the conversation; with
  no plan, the quick mode's queries), and to Tavily the addresses of pages it returned, to open them. No text of a card, a passage or an answer, and nothing that
  identifies a visitor. To Anthropic: the question, the sources' text for the grader, and what the second
  check reads. To the provider that writes: the question, the cards, the passages and the pages' text.
- **The waits.** A deep answer is waited for at most 419 seconds with one writer and 509 with two (every step
  at its longest; `DEEP_TIMEOUT_SECONDS` is the writer's), and the page up to 540. While it is made the
  response carries a line of progress at each step and a heartbeat whenever 10 seconds pass without a line
  (`STREAM_HEARTBEAT_SECONDS`), in both modes, so the longest silence of a response is now 10 seconds where it
  was the writer's whole wait. The answer's text still comes in one piece, after both checks.
- **Whether the host cuts a long request.** Three deep questions were asked once each through the public
  service on 5 December 2026, before the four changes of the second run were deployed: none was cut. The
  answers came after 56.3, 59.6 and 105.2 seconds, with 3, 4 and 7 heartbeats, and `gpt-6.2-sol` wrote each
  (a look, not a measurement: [EVALUATION.md](../EVALUATION.md#the-deep-mode)). So the host let a response
  of 105 seconds through; nothing longer was seen, and the backend can wait up to 419 seconds. What is done
  for it: no silence longer than 10 seconds, which is what an idle limit would cut; and if a response ends
  before its answer the page says the answer was cut and offers the quick mode. The log line of a question
  holds its state and its seconds.
- **What was measured:** two runs of the same twelve questions, each question once in each, Claude Haiku 5.5
  writing, on a development machine ([EVALUATION.md](../EVALUATION.md#the-deep-mode)); the second is of the
  deep mode as it is served. In it the answer was on the page after 56.3 s at the median and 77.7 s at most,
  the first line of progress after 1.3 s. A question cost 0.071 USD at the median (0.075 at most): 0.008 USD
  of model calls and 7 or 8 credits of the search service. At those numbers the day's 200 model calls are
  about 33 deep questions when nothing else is asked, so that limit is reached before the 40 deep questions
  a day. An OpenAI model as the deep writer was not measured: its cost and its waits are not known beyond
  the look above.
- **The stored examples with their answers are one file on the figures host.** `stored-answers.json`, at
  the host's root beside `first-screen.json`. It is made by hand, on a machine with the keys and a running
  backend: `python -m eval.stored_examples ask --kept <a private folder>` asks each question of
  `eval/data/stored_examples.json` once in deep mode (a paid deep question each; one already kept is not
  asked again), prints numbers only and says which answers pass; `... make --kept <folder> --ids <the chosen
  ones> --out stored-answers.json` writes the file. Upload it to the figures host, then build the page
  again: the build fetches it with one GET and no key (`frontend/scripts/store-examples.mjs`). With the
  file absent or of another shape the build says so in its log and refreshes the examples' evidence from
  the backend as it did before, so the page is never without examples for it. The file is public for as
  long as it is on the host, so `make` writes less than a live answer shows: of a web page an answer cites,
  what names it and the words quoted from it, and not the page's text; and an e-mail address standing in
  any text is replaced by `[e-mail]` (`make` prints how many, never the address). A kept reply names a
  passage's figures only when the backend that answered had `FIGURES_BASE` set. `make --passages <the
  folder of the literature's export>` names them afterwards, with no call: each shown passage is looked
  for among the passages loaded in the cluster, by its document, its page and its excerpt, and the figures
  of its whole stored text are named as the backend names them, with `FIGURES_BASE` and `FIGURES_REMOVED`
  set as the service has them. A passage that is not found, or is found more than once with different
  figures, gets none; `make` counts and prints both. The examples served now were written on 5 December
  2026 by a backend without that setting: their figures were named afterwards by this step, not by the
  backend that answered. The file holds text of the literature: it is never added to the repository. To
  change the examples, make the file again and upload it; to go back to evidence-only examples, remove it
  from the host and build again.
- **Not built:** pictures from the web, and a store that outlives a restart.

## Marks on answers, when they are on

Thumbs up and thumbs down under an answer (`frontend/README.md`, "Marks on an answer"). A mark is stored by a
function of the page's host, in a database of that host; the backend takes no part, and still keeps no
question. Off unless the page is built with `NEXT_PUBLIC_FEEDBACK`.

- **What it needs on the host** (Cloudflare Pages; the project's root directory must be `frontend`, where
  the host looks for the `functions` folder). Nothing of the account is in the repository: no database id,
  no configuration file of the host.
  1. A D1 database. In its console, run `frontend/scripts/feedback-schema.sql` once: one table, `feedback`.
  2. On the Pages project, a D1 binding named `FEEDBACK_DB` to that database, for production.
  3. The build setting `NEXT_PUBLIC_FEEDBACK=1` on the project, for production.
  4. A new deployment: a binding and a build setting take effect with the next one.
- **To check after the first deployment.** `GET /feedback` answers 405 with `{"ok":false,"error":"method"}`
  (the function runs, and stores nothing). A page and a picture are still served as files:
  `out/_routes.json` hands only `/feedback` to a function, so no other request counts as one. Then one mark
  sent through the page is a row in the table.
- **To read the rows.** In the database's console:
  `SELECT day, mark, reasons, lang, mode, stored, follow_up, question, note FROM feedback ORDER BY day DESC LIMIT 50;`
  and `SELECT answer FROM feedback WHERE key = '<key>';` for the sentences and their sources. `follow_up`
  is 1 when the question followed another in its conversation: the row holds that question alone, so read
  it as a follow-up and not as a question that stands by itself. Or with
  Wrangler, naming only that database: `npx wrangler d1 execute <database> --remote --command "<sql>"`.
- **A note is a stranger's text.** Read it as text. Never paste a note into a prompt, and never give the rows
  to a model unread: a note can be written to be obeyed. No program of this repository reads the table.
- **To delete.** One row: `DELETE FROM feedback WHERE key = '<key>';`. Everything before a day:
  `DELETE FROM feedback WHERE day < '2027-01-01';`. A visitor cannot delete a row from the page; a mark
  sent again on the same answer replaces its row.
- **The limits** are in the function, with no secret: the page's own origin, sizes, 300 new rows a UTC day
  and 5,000 rows in the table (`LIMITS` in `frontend/functions/feedback.ts`; a change is a deployment). At a
  cap the page says that no more marks are taken today and that nothing was stored. Delete rows to make
  room. The limits do not prove that a person sent a mark: a program that names the origin can send one. If
  rows arrive that no visitor wrote, the next step is the human check's token verified in the function,
  which needs that check's secret on the host; it is not built.
- **What the host sees.** A request to the function reaches the host as any request does, with the browser's
  address. The function reads the origin, the type and the length of the body and nothing else of the
  request, and stores no address. The function writes no log line. What the host itself records of a
  request is the host's, as for any page load.
- **To turn it off:** unset `NEXT_PUBLIC_FEEDBACK` and deploy. The buttons and the texts go. The function
  stays at `/feedback`; remove the binding and it answers 503 and stores nothing.

## What is in place for running it as a service

- The explorer's query path calls no language model. The written answer of the question page does, three times
  for a question that gets one: one small call before the search (query rewriting: it makes a follow-up stand
  alone and gives the question in the other of Spanish and English), measured at 0.00018 USD and 1.2 s
  (median); one call to write the answer from up to seven passages, 0.001 USD on average; and the second check
  of its sentences, 0.0008 USD on average and 3.1 s at the median (10.8 s at the 95th percentile). Together
  0.0019 USD a question on average and 0.0053 USD at most, and the checked answer is on the page after 7.6 s at
  the median and 18.9 s at the 95th percentile, on a development machine
  ([EVALUATION.md](../EVALUATION.md#the-second-check-does-a-quote-state-its-sentence)). Those are the numbers
  with Claude Haiku 5.5 writing. With the first writer on, its writing call is 0.0090 USD on average and the
  second check 0.0010 USD: 0.0100 USD a question on average and 0.0347 USD at most, and the checked answer
  is on the page after 16.6 s at the median and 43.0 s at the 95th percentile
  ([EVALUATION.md](../EVALUATION.md#two-writers-an-openai-model-first)). With the web inside the answer and
  Claude Haiku 5.5 writing, the calls are 0.0021 USD a question on average and the checked answer is on the
  page after 11.0 s at the median and 21.0 s at the 95th percentile
  ([EVALUATION.md](../EVALUATION.md#the-web-inside-the-answer)); a searched question also uses two credits of
  the first search key, or one of the second. The first writer was not measured with the web. The web box of
  the version before, when it is served, takes one more call. These costs are the model
  calls' only; the question's embedding and a web search are paid apart. Without a key the page works and
  shows the evidence only.
- Both stores are used read-only.
- One Neo4j connection pool is shared by all requests. Against a hosted Neo4j this took the demo questions from
  5 to 66 seconds (with failed requests) to a median of 2.9 seconds, same passages.
- Responses are bounded: at most 40 graph passages per question, long passages clipped for display, the full text
  available as a separate export.
- Run locally, only the frontend port needs to be reachable; it proxies `/api` to the backend. Everything binds
  to `127.0.0.1` by default. Hosted, there is no proxy: the page is static files, built with the backend's
  address (`NEXT_PUBLIC_API_BASE`), and calls the backend directly. The backend's container listens on the port
  its host gives it, on every interface, in hosted mode (`OXCART_PUBLIC=1`), which answers only the question
  path's routes and lets only the page's origin (`CORS_ORIGINS`) call it from a browser.
- Embedding vectors are stripped from every response.
- Dependencies are pinned.
- A workflow runs what needs no database on every pull request: the Python tests, the frontend's build and the
  build of the hosted site, the browser tests, and the backend's image built and started with no settings.

The hosted service serves the question path only: a human check before the first question, limits per visitor and
for the whole service, and a subset of the index that fits a free hosting tier, chosen and measured in
[EVALUATION.md](../EVALUATION.md). What it caches: the vectors of the last 256 texts it searched (a question and its
translation are two), in memory, under a digest of each text and with no text, so a repeated question is not
embedded twice. No answer is cached, and
no question's text or conversation is kept between requests. A mark a visitor sends on an answer, where the
page offers it, is stored by the page's host and not by the backend ("Marks on answers", above).
