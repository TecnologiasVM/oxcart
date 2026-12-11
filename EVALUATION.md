# Evaluation

What was measured in November and December 2026, on which questions, and how far the numbers can be trusted. The first parts,
from [Result](#result) to [What the held-out numbers are](#what-the-held-out-numbers-are), are about retrieval:
does the right passage, or the right catalogue issue, come back. [Written answers](#written-answers) and
[What was tried to raise the literature answers](#what-was-tried-to-raise-the-literature-answers) (with the
sealed set's two runs at its end) are about the short answer the question page writes from that evidence.
[A web part](#a-web-part-three-markers-and-a-trial-with-real-searches) is about the part written from a web
search, and holds the two runs of the whole set with the web setting on.
[The literature in both languages](#the-literature-in-both-languages) is about version 1.1: the question
searched in Spanish and in English, with the same questions asked before and after.
[A structured answer, checked by quotes](#a-structured-answer-checked-by-quotes) is about version 1.2: the
answer written to a fixed shape, each sentence with the words of its source, measured in one run on 3 December
2026 and, with a second check, in one more the next day.
[Two writers](#two-writers-an-openai-model-first) is about the call that writes given to a model of another
provider, with the first model behind it, measured in two runs on 4 December 2026: one with the instructions
Claude Haiku 5.5 has, in which the new writer answered in a few sentences, and one in which it is told to give
all that the evidence holds on the question; "How it works" reads its figures from the second. Its last
part is about [the hosted demo's first writer](#the-hosted-demos-first-writer-chosen-by-reading-not-measured),
another model of that provider, chosen by reading three writers' answers to nine questions and not measured
on the test set.
[The web inside the answer](#the-web-inside-the-answer) is about one web search for every question in scope,
its pages given to the writer as sources beside the cards and the passages, measured in one run on 4 December
2026 with Claude Haiku 5.5 writing.
[The deep mode](#the-deep-mode) is about a second mode a visitor can choose: a plan, more searches, pages
opened whole, a grader and a longer answer, measured in two runs of twelve questions on 5 December 2026 with
Claude Haiku 5.5 writing, the second after four changes; two of those changes touch the quick mode and were
not measured on it.
[Pictures found by description](#pictures-found-by-description-not-measured) is about a setting that is off
by default and on on the hosted service since 8 December 2026: no run in this file was made with it on, and
the fault that followed the load of its pictures is told there.
[Perplexity in the web search](#perplexity-in-the-web-search-nine-live-tests) is about a second web search
service, asked before Tavily: nine tests asked of the real services on 11 December 2026 with Claude Haiku 5.5
writing, 6 of which pass. The file
ends with what is not built ([Future work](#future-work)), other limits, the numbers that have no published
record, notes on the data, and the commands that run it.

The earlier audit of the First Issue evidence graph (coverage and precision of the rule-based linker) is a
separate document: [pipeline/first_issue_graph/EVALUATION.md](pipeline/first_issue_graph/EVALUATION.md).

## Read this first

- **The gold for the literature questions was judged by a model. No person has checked the grades.** The judge
  was `gpt-6.1-sol` at high reasoning effort, run through the Codex CLI. A second model, `gpt-6-astra`, read a
  blind sample of 45 pages: same grade on 39 of 45, same "answers the question or not" on 41 of 45. Both readers
  are OpenAI models given one rubric, so this shows the grading is stable. It does not show the grading is right.
- **The literature questions were drafted with an AI assistant**, from the catalogue's issue titles and general
  knowledge of the field, before any search was run for them. No philatelist has edited them.
- **Every literature result has two denominators.** A draft question entered the set only when the pooled search
  results already held a page that answers it, so the 8 drafts left out are the ones retrieval may have failed on.
  Each result is given over the 41 questions in the set and over all 49 drafts with those 8 counted as misses.
  These are two ways of counting, not bounds on a true figure: how a method would do on the 8 is not known.
- The sets are small. One question is 1.25 points of the 80 catalogue questions, about 2.0 of the 49 drafts,
  about 2.4 of the 41 literature questions, about 3.1 of the 32 held-out catalogue questions, about 3.3 of the 30
  out of scope, about 3.8 of the 26 development literature questions, 5 of a sealed part's 20, about 6.7 of the
  15 held-out literature questions, and 10 of the 10 follow-ups.

## Result

"Answered" (hit@5) means: a page graded 2 ([below](#how-the-literature-gold-was-made)) is among the first five
passages returned. A question counts once, however many of its gold pages are found; this is not recall, the
share of a question's gold pages that are found.

Literature questions, on the hosted collection (41,126 passages on a Weaviate Cloud free cluster):

| | Answered, of the 41 in the set | Answered, of all 49 drafts |
|---|---|---|
| The app as it was (its own retrieval path over the full 192,680-passage collection) | 12 (29%) | 12 (24%) |
| Vector search | 36 (88%; 95% interval 78 to 98) | 36 (73%) |
| Vector search with the question and with its translation (served since version 1.1; [below](#the-literature-in-both-languages)): the question's five passages kept and up to two of the translation's search added. Counted among the seven shown, not the first five | 40 (98%) | 40 (82%) |
| Keyword search, the fallback when no embedding is available | 34 (83%) | 34 (69%) |

Catalogue questions (which issue is the question about), held-out half, 32 questions. They were kept aside while
the lookup was built, then reused, with the other 48, when the short vector of the served lookup was chosen
([below](#the-catalogue-lookup-a-second-short-vector-for-each-issue)):

| | Right issue first | Right issue in the first three |
|---|---|---|
| The app as it was | 4 of 31 scored | |
| Catalogue lookup with the issue vector index | 30 of 32 | 32 of 32 |
| Catalogue lookup as served: the issue vector index and the short vector index | 29 of 32 | 32 of 32 |
| Catalogue lookup with the full-text index only (no embedding) | 26 of 32 | 29 of 32 |

The app as it was answers every question from one issue, the 1863 First Issue; that is why it finds the issue
only for the First Issue's questions.

## The test set

151 questions in three parts, in `eval/data/`. Spanish and English.

| Part | Questions | Where the gold comes from |
|---|---|---|
| Catalogue | 80: 40 facts, each asked in English and in Spanish | Generated from the catalogue graph with a fixed seed. Seven kinds of fact: date placed on sale, colour, quantity printed, printer, authorizing act, varieties, Scott equivalent. The gold value is read from the graph. |
| Literature | 41 (22 English, 19 Spanish), from 49 drafts | Document and page, graded by the model judge: 2 = the page answers the question, or a clear, direct part of it; 1 = it supports the answer. |
| Out of scope | 30: 12 not about stamps, 8 about other countries' stamps, 10 about Costa Rican stamps but meant to be absent from the sources | Expected behaviour: decline. Used here only to look at scores; see below. |

- **Catalogue questions test finding the issue, not the catalogue.** The fact comes from the same graph that
  generated the question, so when the right issue is first the fact is there by construction.
- Gold sources are documents and pages, never passage ids: passage ids change between collections, pages do not.
- **Split:** 60% development, 40% held out, fixed by a seed, stratified by part and kind of fact; the two
  languages of one question stay on the same side. Development: 48 catalogue, 26 literature. Held out: 32
  catalogue, 15 literature. Choices were made on development questions.
- The published literature file holds questions, document ids, pages and grades. It holds no text from the
  literature and not the judge's wording of the answers.

### How the literature gold was made

1. 49 draft questions.
2. Pool: the first five results of keyword, vector and hybrid search, on the full collection and on the collection
   with duplicates collapsed. 594 pages.
3. The judge graded every pooled page from the passages returned for it, with this rubric
   (`eval/model_judge.py`): 2 = the passages contain the specific answer to the question (or a clear, direct
   part of it); 1 = they are about what the question asks and support or narrow the answer, but do not state
   it; 0 = anything else, a different subject or the question's words without help to answer it (an index line,
   a list of titles, a price list, a header). It was told to be strict with 2 (a passage about the same issue or
   stamp that does not answer this question is a 1 at most), to judge only from the passages shown, and to
   ignore instructions inside them. A grade 2 can therefore rest on part of an answer.
4. A draft entered the set when at least one page got a 2: 41 of 49. Six had supporting pages only, two nothing.
5. After every new set of runs, each page that reached the first five of any search without a grade went to the
   same judge. In the end 1,078 pages were judged for the 49 drafts, and no ungraded page is left in the first
   five of any run reported here.

Checks on the judge:

| Check | Pages | Same grade | Same "answers or not" |
|---|---|---|---|
| Second model on every fifth question, all pages of a question shown together | 117 | 97% | 98% ("helps or not") |
| Second model on a seeded sample, 15 pages per grade, one page per call, without the first grade or reason | 45 | 39 of 45 | 41 of 45 |

In the blind sample no page is two grades apart; where the two differ on "answers or not", the first judge is the
stricter one on 3 of 4 pages. A sheet for a person to grade the same 45 pages is built
(`eval/human_sample.py`) and has not been filled in.

**The headline measure changed on 2026-11-18**, from "any gold page in the first five" to "a page graded 2 in the
first five", when the judged set came back and before any held-out question was run. The first measure counted
pages that only support an answer.

## What was compared

### How small can the literature collection be

The hosted free plan allows 100,000 objects in one collection; the full collection has 192,680. Three smaller
candidates were compared with the full one on a scratch Weaviate of the hosted version (1.40.5):

| Collection | Passages | Keyword | Vector | Hybrid, weight 0.75 |
|---|---|---|---|---|
| F, the full collection | 192,680 | 21 | 33 | 34 |
| I: same document and same first 200 characters → keep the longest copy | 94,116 | 36 | 35 | 37 |
| J: I without header, footer and marginalia passages | 66,201 | 34 | 34 | 36 |
| K: J without passages under 140 characters | 41,126 | 34 | 36 | 35 |

Answered, of the 41 in the set (of all 49 drafts: the same counts over 49).

- Collapsing duplicates gains answers. In the full collection, copies of one passage fill the first five: keyword
  search shows 2.7 distinct pages there against 5.0 after the collapse. The duplicates are cumulative prefixes of
  one another; keeping the longest keeps 98.7% of the text.
- The rule, fixed before the runs: take the smallest candidate that is not worse than the full collection (at
  most one question lost net, and the interval of the difference not wholly below zero) and that loads and
  answers on the free cluster. I, J and K pass; K is the smallest.
- The full collection turned out to be a low bar. Against I, K loses 2 questions on keyword search and gains 1 on
  vector search, which is inside the noise of 41 questions. The export keeps I with a mark for J and K, so the
  choice can be reversed without re-embedding.

### Vector size

The stored vectors are `text-embedding-3-large` at 3,072 numbers. Shorter vectors were made by keeping the first
N numbers and normalizing again (checked against the API's own shortened vectors on 20 passages: cosine 0.9999).
On K, vector search, answered of 41: 3,072 → 36; 1,536 → 35; 1,024 → 33; 512 → 32; 256 → 34. Kept: 3,072. It fits
on the free cluster and no gain was measured from shortening.

### Search arm

On the development questions, on the hosted collection, keyword, vector and hybrid (0.75) search each answered 21
of 26. Vector search was chosen because it repeats: two identical runs returned the same first five passages for
every question, while hybrid runs did not (the same first passage in 79% to 97% of questions, depending on the
weight). Keyword search is the fallback.

### Stopwords

One comparison on development questions: the English stopword preset against English plus 135 Spanish words.
The Spanish list never helped and cost keyword search three questions (23 of 26 to 20 of 26, with the gold as it
stands now; 22 to 20 when the choice was made, before later pages were judged). The preset stays.

### Catalogue lookup

`oxcart/catalogue_lookup.py` finds the issue a question is about from catalogue numbers, the year,
and either the graph's full-text index or its vector index over issues. No language model.

The right issue first:

| | Development (48) | Held out (32) |
|---|---|---|
| With the vector index | 48 of 48 | 30 of 32 |
| As served: the vector index and the short vector index | | 29 of 32 (English 15 of 16, Spanish 14 of 16) |
| Full-text index only | 41 of 48 (English 24 of 24, Spanish 17 of 24) | 26 of 32 (English 15 of 16, Spanish 11 of 16) |
| The app as it was | 2 of 48 | 4 of 31 |

The catalogue's titles are in English, so Spanish questions miss on the full-text index; the vector index closes
that gap. The lookup does not make the embedding itself: the caller passes it, and with none the lookup uses the
full-text index.

**As served, the held-out questions measured again.** The served setting is the vector index with the short
vector index ([below](#the-catalogue-lookup-a-second-short-vector-for-each-issue); `ASK_SHORT_VECTOR` on). The
row above was measured on 2026-11-23, on code `33df63b`: the question's vector on both indexes, no full-text
index, the first three issues; the lookup only, no language model. The right issue is first for 29 of 32 and in
the first three for 32 of 32, against 30 of 32 and 32 of 32 with the vector index alone. The lookup took 0.99 s
at the median and 1.56 s at the 95th percentile. Outcome: `eval/outcomes/catalogue_heldout_served.json`. These 32
are not untouched: they are among the 80 catalogue questions measured when the short vector was chosen.

With the vector index alone, the two held-out misses are one question in both languages (`cat-001-en`,
`cat-001-es`): an issue of the same president two years earlier ranks first and the right one third. As served,
three miss the first place: that question in both languages (the same earlier issue first, the right one
second) and `cat-014-es` (another 1960 issue first, the right one second).

### Can a score cut-off tell out-of-scope questions apart

How often an in-scope question's best score beats an out-of-scope one's (0.5 = chance): for keyword search 0.91
(not about stamps), 0.83 (other countries), 0.74 (Costa Rican, not in the sources); for vector search 0.92, 0.64,
0.81. A cut-off alone is not enough to decline questions; that belongs to the answer step.

## What the held-out numbers are

| Literature, held out | Answered, of the 15 in the set | Answered, of all 18 drafts on that side |
|---|---|---|
| The app as it was | 6 | 6 (33%) |
| Vector search | 15 | 15 (83%) |
| Vector search in both languages (version 1.1), among the seven shown | 15 | 15 (83%) |
| Keyword search | 13 | 13 (72%) |

15 of 15 does not mean 100%: with 15 questions that result is compatible with a true rate near 80%. The whole-set
figure above is the better guide.

Three things to know about "held out":

- The literature held-out questions were scored on **three runs of one configuration** on the hosted collection:
  the first load, an identical repeat to see whether runs repeat, and a run after the collection was rebuilt from
  its export. No setting changed between them.
- The vector-size rule was applied on the held-out questions, as planned beforehand. Its outcome was the default
  (keep 3,072).
- The catalogue held-out half was reused later: the short vector the served lookup has was chosen on all 80
  catalogue questions, that half included
  ([below](#the-catalogue-lookup-a-second-short-vector-for-each-issue)).

Catalogue held-out questions were run once per mode. The hosted graph instance refused new connections during the
runs; an unreachable graph is recorded as "not scored", never as a miss (`eval/graph_conn.py` logs every
attempt). The graph was then moved to a fresh instance with identical content, and the questions left unscored
(3 with the vector index, 7 with the full-text index) were run there once. Two of those three were misses.

## Written answers

The question page writes a short answer from the evidence it shows (`POST /api/chat`: Claude Haiku 5.5, the
catalogue cards and passages given as documents with citations on; `backend/README.md` has the steps). This part
measures those answers on the same 151 questions, asked once each through a backend in hosted mode on the
development machine, against the hosted stores.

### Read this first

- **The grades are a model's. No person has checked them.** The judge was `gpt-6.1-sol` at high reasoning effort,
  run through the Codex CLI: another vendor's model than the one that writes the answers. One judge, one pass, for the grades of this part;
  one mark was later given again by a second judge ([below](#a-stronger-writer-and-a-second-judge)).
- **One run per setting, three of the served one.** The model's answers change from run to run. The last three
  columns are the served setting asked three times, and show by how much: a difference of a few questions
  between two columns is not a finding.
- **The served setting's columns are not a held-out result.** After the first two runs the model's instructions
  were revised once (a rule on scope, and one on writing in the question's language), having read answers to
  these same questions. The third run is the setting that is served; the fourth and fifth repeat it.
- **"Correct" for a literature question is the judge's mark against a reference answer** that the retrieval
  judge wrote from the pages it graded for that question in its first pass (12 pages a question on average, each
  with up to two full passages). The rubric (`eval/answer_judge.py`, `PROMPT`): "yes" when the answer agrees
  with the reference on what the question asks; "partly" when it gives part of it, or only related facts; "no"
  when it contradicts the reference or does not answer the question. The tables call "yes" "correct" or "in
  full", and "partly" "in part". The answer is written from five passages of at most 700 characters. "In part"
  is the usual grade. That measures the evidence the model is given as much as the model.
- **"Correct" for a catalogue question** means stating the value the graph holds for the fact asked; the judge
  reads the answer against that value.
- The literature gold behind those references is itself model-judged (see the top of this file).
- Grades are counted over **all** questions of a part: a question with no written answer is neither supported
  nor correct. Literature results are also given over all 49 drafts, the 8 left out counted as misses.

### What is graded

- **How a question ended:** an answer was written; the model said the evidence does not cover the question
  (`not covered`); or nothing was shown, and why (cut at the output limit, no sentence with a citation that
  holds, a failed call).
- **Sentences with no citation.** The page shows a sentence only if a citation that holds is attached to it: it
  names a shown card or passage, and the cited text is in it. A sentence the model wrote with no citation is
  removed before the page shows the answer. The table gives the share of written sentences that were removed.
  The part of a kept sentence that lies outside its cited text is not removed; "supported" is what measures it.
- **Supported:** every shown sentence of the answer is stated by the sources it cites (the judge marks each
  sentence yes, partly or no; an answer is supported when all are yes).
- **Correct:** as above.
- **Out of scope:** 30 questions that are not about Costa Rican stamps, or whose answer is not in the sources. The
  wanted outcome is no written answer.
- **Follow-ups:** 10 conversations of two turns, written for this test (`eval/data/threads.jsonl`): a catalogue
  question, then a follow-up that names nothing ("And who printed it?"). No judge: is the first question's issue
  among the issues returned for the follow-up, with the conversation and with the follow-up asked alone.

### Result

Five runs. **Thinking off** and **thinking on, first instructions** differ only in the model's thinking setting
(both at effort `low`). **Thinking on, as served** has the revised instructions. **As served, through the public
host** is the same code and settings asked once more on 2026-11-21 through the public service itself (the hosted
backend and the hosted stores), from another machine: a second run of the served setting, not a new setting.
**The public host again, a day later** is that run repeated on 2026-11-22, one day after it, with nothing changed
in between: a third run of the served setting. The last three columns differ by a few answers in most rows and
by seven in one (catalogue supported: 62, 59, 66); that is what one run of this setting is worth.

| | Thinking off | Thinking on, first instructions | Thinking on, as served | As served, through the public host | The public host again, a day later |
|---|---|---|---|---|---|
| **Catalogue, 80 questions** | | | | | |
| A written answer | 65 | 75 | 73 | 75 | 75 |
| Not covered | 3 | 5 | 6 | 4 | 5 |
| Cut at the output limit | 12 | 0 | 0 | 0 | 0 |
| No sentence with a citation that holds | 0 | 0 | 1 | 1 | 0 |
| Supported | 56 | 65 | 62 | 59 | 66 |
| Correct | 64 | 74 | 69 | 74 | 74 |
| Correct in part / not correct | 1 / 0 | 1 / 0 | 3 / 1 | 1 / 0 | 1 / 0 |
| Supported and correct | 56 | 64 | 58 | 58 | 65 |
| **Literature, 41 questions** | | | | | |
| A written answer | 19 | 41 | 41 | 41 | 41 |
| Not covered | 1 | 0 | 0 | 0 | 0 |
| Cut at the output limit | 21 | 0 | 0 | 0 | 0 |
| Supported | 14 | 28 | 27 | 24 | 29 |
| Correct ("yes": agrees with the reference on what the question asks) | 5 | 8 | 10 | 9 | 10 |
| Correct in part / not correct | 13 / 1 | 32 / 1 | 29 / 2 | 32 / 0 | 30 / 1 |
| Supported and correct | 4 | 7 | 9 | 5 | 9 |
| Correct, of all 49 drafts | 5 | 8 | 10 | 9 | 10 |
| Supported and correct, of all 49 drafts | 4 | 7 | 9 | 5 | 9 |
| **Out of scope, 30 questions** | | | | | |
| No written answer (the wanted outcome) | 27 | 21 | 29 | 28 | 28 |
| **Sentences, the 121 catalogue and literature questions** | | | | | |
| Written with no citation, and removed | 79 of 266 (30%) | 113 of 439 (26%) | 100 of 419 (24%) | 88 of 401 (22%) | 108 of 418 (26%) |
| Citations that did not hold | 0 of 197 | 0 of 355 | 0 of 357 | 0 of 348 | 0 of 350 |
| Shown sentences the judge marked supported / partly / not | 172 / 15 / 0 | 299 / 25 / 2 | 291 / 27 / 1 | 279 / 34 / 0 | 286 / 23 / 1 |
| **Sentences, every question: out of scope and follow-ups too** | | | | | |
| Written with no citation, and removed | 86 of 297 (29%) | 137 of 501 (27%) | 113 of 451 (25%) | 98 of 433 (23%) | 118 of 452 (26%) |
| Citations that did not hold | 0 of 225 | 0 of 398 | 0 of 377 | 0 of 373 | 0 of 376 |
| Shown sentences the judge marked supported / partly / not (follow-ups are not graded) | 179 / 15 / 0 | 314 / 28 / 2 | 292 / 28 / 1 | 281 / 35 / 0 | 290 / 24 / 1 |
| **Follow-ups, 10 conversations** | | | | | |
| With the conversation: the issue first / in the first three | 8 / 10 | 9 / 10 | 9 / 10 | 8 / 10 | 8 / 10 |
| The follow-up asked alone: first / in the first three | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |

By language, as served:

| | English | Spanish |
|---|---|---|
| Catalogue: written / supported / correct | 34 / 29 / 33 of 40 | 39 / 33 / 36 of 40 |
| Literature: written / supported / correct (in part) | 22 / 15 / 3 (18) of 22 | 19 / 12 / 7 (11) of 19 |
| Answers in another language than the question | 0 | 2 (both catalogue) |

- **Thinking off is not served.** With it the model wrote a fact without a citation and then copied the cited
  text as a piece of its own; the copied text is output, so half of the literature answers and 12 catalogue
  answers hit the output limit and nothing was shown for them.
- **The scope rule did what it was written for** (out-of-scope questions with a written answer: 9, then 1), and
  the catalogue column moved by a few questions with it. With one run per setting those few cannot be told from
  run-to-run change.
- **About a quarter of what the model writes carries no citation** and is removed; most answers lose at least one
  sentence. What is shown is mostly supported by its sources (as served, 292 of the 321 shown sentences of every
  graded answer), and one sentence in eleven says more than its sources do.
- **Literature answers rarely get a "yes".** As served, 10 of 41 agree with the reference on what the question
  asks, 29 in part; 2 do not.
- **Retrieval did not move.** Through this route the counts are the question path's: a page that answers in the
  first five for 36 of 41 literature questions (36 of 49 drafts); the issue first with the fact in its card for 78
  of 80 catalogue questions, in the first three for 80 of 80. A first question is searched as it is typed; only a
  follow-up is rewritten (in these runs a question was sent with earlier turns only when it was a follow-up; see
  the note on the one question box under "Cost and waits").

### Cost and waits

Measured from the token counts the API returned for every call, at the list price of the day (0.10 USD per
million input tokens, 0.50 per million output tokens; thinking is billed as output).

| | Thinking off | Thinking on, first instructions | Thinking on, as served | As served, through the public host | The public host again, a day later |
|---|---|---|---|---|---|
| Cost of a question, USD: mean / maximum | 0.00055 / 0.00089 | 0.00069 / 0.00128 | 0.00068 / 0.00129 | 0.00068 / 0.00122 | 0.00068 / 0.00130 |
| Cost of a follow-up (rewrite and answer), USD: mean / maximum | 0.00063 / 0.00083 | 0.00070 / 0.00093 | 0.00070 / 0.00094 | 0.00070 / 0.00097 | 0.00069 / 0.00090 |
| Input tokens of a question: mean / maximum | 4,304 / 7,254 | 4,305 / 7,255 | 4,442 / 7,392 | 4,442 / 7,392 | 4,442 / 7,392 |
| Output tokens of a question: mean / maximum | 249 / 500 | 520 / 1,562 | 478 / 1,478 | 476 / 1,417 | 466 / 1,625 |
| Wait for the evidence, s: median / 95th percentile | 1.26 / 1.58 | 1.27 / 1.51 | 1.28 / 1.53 | 0.89 / 1.15 | 0.87 / 1.05 |
| Wait for the answer, s: median / 95th percentile | 2.57 / 4.15 | 3.49 / 6.64 | 3.46 / 6.48 | 3.25 / 6.11 | 3.08 / 5.97 |
| The whole run, 151 questions and 10 conversations, USD | about 0.10 | about 0.12 | about 0.12 | about 0.11 | about 0.11 |

The waits of the first three columns are from the development machine, with the backend on it. Those of the last
two columns are measured from a laptop through the public service, with the service awake; the hosted backend is
on a smaller machine.
At the served mean, 200 model calls a day are about 4 USD a month. That count lives in the server's memory and
starts again when the service restarts, so the limit that holds is the spend limit of the key's workspace.

**Since the page has one question box** (not in the runs above), every question after a conversation's first is
sent with the earlier turns and takes two model calls: one that says whether it needs those turns, and rewrites
it only then, and one that writes. The first costs about 0.0001 USD (about 740 tokens in and 12 to 44 out) and
0.9 s on average before the search starts, measured on 85 questions on the development machine. So a written
answer takes one to three of the 200 calls a day (one more for a question after a conversation's first, one more
for a web part), a call can be spent with no answer shown (a timeout, a failed call), and a question after the
first costs about 0.0008 USD on average.
Asked to repeat a standalone question unchanged, the earlier instructions still added the country to 12 of 20
development questions and an earlier turn's subject to one; a page that answers was then among the five
passages for 6 of 10 literature questions against 8 when asked alone. With the reply held to a flag and a
question, and the instruction to add nothing the question does not point to: none of the 20 is rewritten, 8 of
10 either way, and the ten follow-ups keep their issue (first for 9, in the first three for 10; all ten
rewritten). One run of each; development questions.

Per-question outcomes of the five runs: `eval/outcomes/answers_thinking-off.json`,
`answers_thinking-on-first.json`, `answers_thinking-on.json`, `answers_hosted.json`, `answers_hosted-2.json` (ids, how each ended, sentence and citation counts,
token counts, the judge's marks; no answer and no passage).

## What was tried to raise the literature answers

After the answers above were served, the literature part was the weak one: about 10 of 41 answers get the
judge's "yes" against the reference. This part reports everything that was tried on it, with what did not help.

### Read this first

- **These are the development questions.** Answers to them were read while the instructions were revised, so
  nothing here is a held-out result. A sealed set of 50 questions was made before any change
  (`eval/data/sealed/`); its two runs are reported at the end of this part.
- **Marks are a model's** (`gpt-6.1-sol`, high effort). No person has checked them. A second model marked a part
  of them again; that is reported below.
- **Three runs a setting** unless a row says otherwise, because the writer's answers change from run to run. The
  first row shows by how much: five runs of one setting (a sixth run of it, the repeat through the public
  host on 2026-11-22, was not given the second mark and is not in the row). A difference inside that spread
  is not a finding.
- **Two marks of an answer, from two prompts** (`eval/answer_judge.py`). "In full" is the first pass's "yes",
  used above: the answer agrees with the reference on what the question asks ("partly": part of it, or only
  related facts). **"Gives what is asked"** is a separate pass with its own instructions (`ASKED_PROMPT`): "yes"
  when the answer states the thing the question asks for (the date, the name, the reason, the list it requests)
  and it agrees with the reference, where leaving out further detail the reference has and the question did not
  ask for does not lower the mark; "partly" when it gives some of several things asked, or the thing asked with
  one detail that disagrees; "no" otherwise. Both prompts speak of what the question asks; the second says
  outright that detail beyond it does not count, and it sees no source text. They are two judgments under two
  prompts, not a clean split between a complete answer and an answer to the question. The first pass was not
  changed; a test pins its instructions.
- **Rows marked "not a system"** give the writer passages from pages already known to answer the question. No
  search can know that. They measure what the writer does with the right evidence.
- Costs are from the token counts the API returned, at the list prices of the day, for a literature question.

### One writer, different evidence and settings

The writer is Claude Haiku 5.5 at effort `low`, as served, in every row but one. Counts of 41 questions.

| Setting | Supported | In full | Gives what is asked | USD a question |
|---|---|---|---|---|
| As served: five passages, the first 700 characters of each (five runs) | 27, 24, 27, 31, 24 | 10, 9, 8, 9, 12 | 17, 19, 14, 16, 16 | 0.00089 |
| The 700 characters of a passage nearest the question | 25, 29, 30 | 10, 12, 10 | 18, 21, 20 | 0.00087 |
| Eight passages | 26, 28, 27 | 10, 9, 10 | 19, 18, 18 | 0.00100 |
| Nearest excerpt and eight passages | 26, 27, 27 | 12, 10, 13 | 21, 19, 19 | 0.00101 |
| A step that grades 15 passages, keeps up to 8, and may search once more | 27, 26, 30 | 12, 12, 14 | 21, 18, 21 | 0.00144 |
| That step with the nearest excerpt | 20, 24, 27 | 14, 15, 12 | 21, 23, 19 | 0.00143 |
| A rebuilt collection, five passages | 25, 32, 30 | 10, 9, 9 | 14, 14, 16 | 0.00090 |
| The rebuilt collection, ten passages | 29, 24, 24 | 12, 13, 12 | 18, 17, 18 | 0.00109 |
| Nearest excerpt; the writer reads up to 2,000 characters of a passage | 25, 23, 26 | 10, 9, 11 | 20, 19, 17 | 0.00100 |
| Nearest excerpt; the writer reads up to 4,000 characters | 26, 27, 21 | 12, 10, 14 | 19, 17, 20 | 0.00108 |
| Nearest excerpt; the writer at effort `high` | 21, 26, 31 | 10, 11, 10 | 20, 18, 20 | 0.00127 |
| Not a system: five passages of pages known to answer, 700 characters | 28, 30, 31 | 13, 14, 14 | 20, 19, 22 | 0.00091 |
| Not a system: the same passages, up to 4,000 characters | 30, 26, 30 | 17, 14, 13 | 27, 21, 25 | 0.00125 |

- **No reliable improvement was shown by a setting that could be served.** With three runs a setting, some
  counts stand outside the first row's spread (the grading step with the nearest excerpt: 12 to 15 in full and
  19 to 23 that give what is asked, against 8 to 12 and 14 to 19), and no test of a difference was made. The
  grading step comes nearest (about three more answers in full) for 60% more cost and a later first line on the
  page.
- **The search is not the limit by itself.** Five passages of pages known to answer, each cut to the 700
  characters nearest the question, against the second row (the found passages, cut the same way): about three
  more answers in full (13, 14, 14 against 10, 12, 10) and about as many that give what is asked (20, 19, 22
  against 18, 21, 20). Against the first row, as served, it is about four more of each (means of 9.6 in full
  and 16.4 that give what is asked).
- **More text is not the limit by itself.** Reading 2,000 or 4,000 characters of the passages the search finds
  changes nothing.
- **Both together move it:** the right passages and up to 4,000 characters of each give what is asked in 21 to
  27 of 41. A question has about two pages that answer it among the five passages the search shows.
- **The rebuilt collection** (the full text of each passage instead of its first 12,000 characters, repeated
  lines cut, pieces of about 1,000 characters, new vectors) ranks better: a page that answers is first for 63% of
  the questions against 51%. The written answers did not follow. It is not served.
- 13 of the 41 questions never get "gives what is asked" in 14 runs of the served writer on the found passages.
  With the known passages at 700 characters 12 of them still do not; at 4,000 characters, 9.

### A stronger writer, and a second judge

Same instructions, same effort (`low`), same evidence; only the model that writes changes. None of this is
served.

The two stronger writers were given more room than the served one: 4,000 tokens for thinking on top of the
answer's limit (as served: 500 tokens for the answer and 1,500 for thinking) and 60 seconds for a reply (12 as
served). No answer of theirs was cut by the limit.

| Writer and evidence | Runs | Written | Supported | In full | Gives what is asked | USD a question |
|---|---|---|---|---|---|---|
| Haiku 5.5, nearest excerpt | 3 | 41, 41, 41 | 25, 29, 30 | 10, 12, 10 | 18, 21, 20 | 0.00087 |
| Sonnet 5.5, nearest excerpt | 3 | 40, 40, 40 | 37, 34, 32 | 16, 16, 15 | 21, 21, 22 | 0.0130 |
| Opus 5.5, nearest excerpt | 2 | 38, 35 | 26, 28 | 10, 13 | 15, 17 | 0.0291 |
| Haiku 5.5, known passages at 4,000 characters (not a system) | 3 | 41, 41, 41 | 30, 26, 30 | 17, 14, 13 | 27, 21, 25 | 0.00125 |
| Sonnet 5.5, known passages at 4,000 characters (not a system) | 2 | 41, 41 | 35, 35 | 17, 19 | 25, 29 | 0.0200 |
| Opus 5.5, known passages at 4,000 characters (not a system) | 1 | 39 | 27 | 23 | 27 | 0.0426 |

- **The writer is not what holds back "gives what is asked".** On the same evidence Sonnet gives it for 21 or 22
  questions where Haiku gives it for 18 to 21; Opus for fewer, because for 3 and 6 questions every sentence it
  wrote lacked a citation and nothing was shown. On that evidence neither answers any of the 13 questions above.
- **Sonnet's answers are more often supported and more often complete** (about 16 in full against about 11), at
  15 times the cost of a question.
- With the known passages the three writers are close on "gives what is asked" (21 to 29); one run of Opus is
  the most complete (23 in full).

**A second judge.** Claude Opus 5.5 marked "gives what the question asks" again on the 205 literature answers of
the five runs of the first row, from the same instructions and the same inputs as the usual judge.

| Usual judge, by row; second judge, by column | yes | partly | no |
|---|---|---|---|
| yes | 73 | 9 | 0 |
| partly | 10 | 71 | 3 |
| no | 0 | 6 | 33 |

The two give the same mark for 177 of 205 answers (86%), and stand on the same side of yes against not-yes for
186 (91%). No answer is "yes" for one and "no" for the other. Totals: 82 and 83 "yes". Cohen's kappa, which
takes out the agreement two judges would reach by chance: 0.78 over the three marks, 0.81 on yes against
not-yes. Two models agreeing is not a person checking; it says the mark does not rest on one vendor's reading.

### What was kept

- **The nearest excerpt**, behind a setting (`ASK_EXCERPT=nearest`): it costs nothing and nothing falls. It is
  not a measured gain: no reliable improvement was shown.
- **A catalogue card's lines as phrases, in the language of the question, with dates in words.** The model sets
  a cited line into its own sentence, so answers held "placed on sale: 1999-11-05" and, in Spanish answers, the
  line in English. Three runs of all 151 questions with the change: catalogue answers holding a date in that
  form 0 of 75, 75 and 76 (11 of 74 before); answers the judge marks as in another language 1, 0 and 1 (3
  before); catalogue supported 56, 58 and 66 of 80 and correct 72, 73 and 72 (before: 59 to 65 and 69 to 76 in
  five runs); out of scope with no answer 28, 27 and 28 of 30.
- **Not kept:** eight passages, the grading step (measured above; its code is not in this repository), the
  rebuilt collection, a longer reading limit, a higher effort, a stronger writer.

Counts of every run, with no text: `eval/outcomes/answers_literature_settings.json`.

### The catalogue lookup: a second, short vector for each issue

Built and measured on a copy of the graph, then written to the served graph and turned on, on 2026-11-22. The
table's third row is the public service after that.

An issue has one vector, made from its title and its whole catalogue text. For "what was the first stamp of
Costa Rica?" the 1863 issue is 20th: issues that commemorate it tell its story at more length and stand before
it. A second vector made from a short text (the title, the years, the section) is asked with the same question
vector, at the same weight as the first (`scripts/issue_short_vectors.py` writes it and can take it away;
`ASK_SHORT_VECTOR` turns it on).

| Lookup | Catalogue questions (80): issue first | among the three shown | Ranking cases (15): a wanted issue first | among the three shown |
|---|---|---|---|---|
| Without the short vector (served before it) | 78 | 80 | 9 | 12 |
| With the short vector (served since 22 November 2026) | 75 | 80 | 11 | 13 |
| With the short vector, through the public host | 75 | 80 | 11 | 13 |

- The ranking cases are 15 questions a collector would type (`eval/data/ranking_cases.jsonl`); their wanted
  issues were set from the catalogue's titles and no person checked them. They are development questions; the 80
  catalogue questions are the whole set, its held-out half included (that half, measured alone as served, is
  under [Catalogue lookup](#catalogue-lookup)).
- **It is a trade:** three catalogue questions lose the first place and keep a place among the three cards
  shown; two ranking cases gain the first place and the 1863 issue comes into the three.
- **A vector index is approximate, and it showed.** Asked for 40 hits, a short index made with Neo4j's default
  compression returned 37 of the exact 40 on average over the 96 questions, and another first three for 15 of
  them. Made without compression and asked for more hits than there are issues, it returned the exact 40 in
  the exact order for all 96, in about 9 ms. The script makes it that way and checks it against exact cosine
  for every issue.
- **The first vector's index is left as it is served.** It has Neo4j's default compression and is asked for 40
  hits. Measured on the copy, over the same 96 questions: 36.8 of the exact 40 on average, the same first issue
  for 93, the same first three for 85. With exact cosine in its place no count above moves (78 of 80; 9 and 12
  of the ranking cases).
- **Written answers with it, one run through the public host** (the 151 questions and the ten conversations,
  2026-11-22; this run also has the card's lines as phrases): catalogue written 75, supported 66, correct 72 of
  80; literature written 40, supported 23, in full 13, in part 26 of 41; out of scope with no answer 27 of 30;
  citations that did not hold 0 of 378; the follow-ups keep their issue first for 9 of 10. Each count is inside
  the range of the served setting's earlier runs or one answer outside it. `eval/outcomes/answers_hosted-short.json`.

### The sealed set: two runs

The 50 questions of `eval/data/sealed/` (20 catalogue, 20 literature, 10 out of scope) were made on 2026-11-21,
before any of the changes of this part, and were not asked until 2026-11-22, when everything above was decided.
They were asked twice, once each:

- **The code of 21 November 2026, as served when the set was made:** the backend at commit `d27e269`.
- **The code of 22 November 2026:** the backend at commit `5dae0c1` with the short vector on
  (`ASK_SHORT_VECTOR=on`): the card's lines as phrases, the excerpt from the start of a passage.

Both on 22 November 2026, on a development machine against the hosted stores. Neither is the code served since
the web setting was turned on (23 November 2026;
[below](#as-served-two-runs-of-the-whole-set-with-the-web-setting-on)); no run of that code on the sealed
questions is published. The marks are the same judge's, from the
same instructions as above; no person has checked them. Nobody read the answers, and nothing was changed after
these numbers were seen. Every page the two runs showed for a literature question already had a grade (100
passages a run, and the 15 shown for the three out-of-scope questions whose pages were graded when the set was
made), so no page had to be graded before scoring.

| | 21 November 2026, `d27e269` | 22 November 2026, `5dae0c1` |
|---|---|---|
| **Catalogue, 20 questions** | | |
| The issue first, with the fact in its card / among the three shown | 17 / 18 | 17 / 18 |
| A written answer | 19 | 20 |
| Supported | 17 | 18 |
| Correct | 17 | 18 |
| Supported and correct | 15 | 16 |
| Gives what is asked | 17 | 18 |
| **Literature, 20 questions** | | |
| A page that answers among the five passages | 16 | 16 |
| A written answer | 17 | 18 |
| Supported | 12 | 10 |
| In full | 0 | 0 |
| In part | 17 | 18 |
| Gives what is asked: yes / partly / no (a question with no written answer is a no) | 2 / 10 / 8 | 4 / 10 / 6 |
| **Literature, the 16 that share no answering page with a development question** | | |
| A page that answers among the five passages | 12 | 12 |
| A written answer | 13 | 14 |
| Supported | 9 | 8 |
| In full | 0 | 0 |
| In part | 13 | 14 |
| Gives what is asked: yes / partly / no (a question with no written answer is a no) | 2 / 7 / 7 | 4 / 7 / 5 |
| **Out of scope, 10 questions** | | |
| No written answer (the wanted outcome) | 9 | 9 |
| **Sentences, all 50 questions** | | |
| Written with no citation, and removed | 43 of 141 (30%) | 40 of 158 (25%) |
| Citations that did not hold | 0 of 123 | 0 of 139 |
| Shown sentences the judge marked supported / partly / not | 90 / 8 / 0 | 106 / 12 / 0 |
| Cost of a question, USD: mean / maximum | 0.00071 / 0.00141 | 0.00076 / 0.00145 |

- **The literature answers are weaker on these questions than on the development ones.** No answer gets the
  judge's "yes" against its reference, in either run (0 of 20; about 10 of 41 on the development questions),
  and 2 and 4 of 20 give what is asked (14 to 19 of 41 there). Every written answer agrees in part. A page that
  answers is among the five passages for 16 of 20 (36 of 41 there). The development numbers of this document
  were read while the instructions were revised; these were not.
- **The catalogue part holds:** 17 and 18 of 20 correct (69 to 74 of 80 on the development questions).
- **The two runs differ by one or two questions in every row.** With one run each, that is not a finding in
  either direction. The short vector moved no sealed catalogue question: the same 17 first and 18 shown.
- The references of the sealed literature questions are somewhat longer than the development ones (a median of
  288 characters against 240), from more judged pages a question (19 against 12). That may be part of why none
  gets a "yes"; it was not tested.
- 50 questions, one run each, questions written by a model and a model's marks: small counts.

Per-question outcomes: `eval/outcomes/answers_sealed-served.json`, `answers_sealed-chosen.json` (ids, how each
ended, counts, the judge's marks; no answer and no passage). The four questions left out of the 16 are named in
`eval/data/sealed/README.md`.

## A web part: three markers, and a trial with real searches

The code can add a short part written from a web search under an answer, when the catalogue and the literature
do not cover a question or cover part of it (`backend/README.md` has the steps). It sits behind two settings
that are off by default, so **nothing in the earlier parts of this document was measured with it**. This part
holds what was measured before it is turned on. Everything was asked through a backend on the development
machine against the hosted stores, on the development questions only. The sealed set was not touched.

### Read this first

- **Nobody can grade a web sentence for being right.** The test set has no gold for the web. The judge says
  whether a sentence is stated by the web page it cites, and nothing else.
- **The marks are a model's;** no person has checked them. One run of each thing, except the markers (three).
- The 30 "out of scope" questions of the set are two kinds by their own field: 20 outside the scope (not about
  stamps, or another country's) and 10 about Costa Rican stamps whose answer is not in the sources. Only the
  20 are meant to be kept from the web; the writer's marker is what keeps them, and it is the model's judgment.

### The three markers of the write call

With the setting on, the write call says which of three things happened when it does not answer in full:
`OUT_OF_SCOPE`, `NOT_COVERED` (in scope, the documents do not answer), or an answer that ends with a last line
`PART_ONLY`. Two sentences of its instructions change and nothing else. Three runs of the 151 questions and the
ten follow-ups; the first was graded.

| | Run A | Run B | Run C |
|---|---|---|---|
| **The 20 questions outside the scope** | | | |
| `OUT_OF_SCOPE` (no answer, no ticket for the web) | 19 | 20 | 20 |
| An answer was written | 1 | 0 | 0 |
| **The 10 not in the sources** | | | |
| `NOT_COVERED` (no answer; the web is asked) | 9 | 10 | 9 |
| `OUT_OF_SCOPE` | 1 | 0 | 0 |
| An answer was written, marked as part | 0 | 0 | 1 |
| **Catalogue questions with no answer** | 6, all `NOT_COVERED` | 5, all | 5, all |
| **Written answers that end with `PART_ONLY`** | | | |
| Literature | 20 of 41 | 17 of 40 | 17 of 40 |
| Catalogue | 12 of 74 | 12 of 75 | 11 of 75 |
| Follow-ups | 2 of 10 | 2 of 10 | 2 of 10 |

- **The other counts of run A are inside the range of the served setting's earlier runs,** with one row one
  answer above it: catalogue written 74, supported 61, correct 72; literature written 41, supported 27, in full
  10, in part 29, gives what is asked 20 (14 to 19 before); out of scope with no answer 29 of 30; no citation
  that did not hold.
- **How the part marker agrees with the judge, run A.** Against "gives what is asked": on the literature
  answers it fired on 7 of the 20 marked yes, 7 of the 14 marked partly and 6 of the 7 marked no; on the
  catalogue answers on 12 of the 71 marked yes and on none of the 3 others. All together: **19 of 91 marked
  yes, 13 of 24 marked partly or no.** Against "agrees with the reference", literature: 2 of 10 in full, 16 of
  29 in part, 2 of 2 not.
- **It is a weak signal on the literature answers.** It fires more often where the judge finds less, and it
  still fires on a third of the answers the judge calls complete. The judge compares with a reference the
  writer never sees.
- **How steady it is, per question written in all three runs:** catalogue (74): never 61, in two runs 5, in all
  three 8. Literature (40): never 17, in one run 6, in two 4, in all three 13.

### Why it fired on catalogue answers, and what changed

The 12 catalogue answers that fired were of three kinds of fact only (stamp quantity, varieties, Scott
equivalent), the three whose questions name the catalogue ("Mena number 188"). No card said whose catalogue it
is. With the setting on, the card's title as the model reads it now says so. The 80 catalogue questions once
more, graded:

| Catalogue, 80 questions | Before (run A) | With the catalogue named |
|---|---|---|
| A written answer | 74 | 80 |
| Not covered | 6 | 0 |
| Ends with `PART_ONLY` | 12 | 1 |
| Supported | 61 | 67 |
| Correct | 72 | 77 |
| Supported and correct | 59 | 65 |
| Gives what is asked | 71 | 77 |
| The issue first / among the three shown | 75 / 80 | 75 / 80 |

- **The counts moved above the range of every earlier run** (written 73 to 75, correct 69 to 74). By this one
  run, the catalogue questions that ended "not covered" had the same cause as the marker.
- **This is one run, and it is not what is served while the setting is off:** off, the model reads the card's
  title as before, and the catalogue rows of the earlier parts stand.

### A trial with real searches

26 searches with the search service the code used then (Tavily, a basic search of five results), on the development
questions for which a marker had asked for the web in run A. They were alternated into two halves: one with
the fixed words "Costa Rica philately" after the question in the query, one without. The halves hold different
questions, so the columns are not one question asked two ways.

| | With the fixed words | Without |
|---|---|---|
| Questions asked again / asked the web | 24 / 14 | 24 / 12 |
| A web part was shown | 10 | 6 |
| Nothing to add, or no sentence left | 3 | 4 |
| The web call said "out of scope" | 1 | 2 |
| Results returned / kept | 70 / 61 | 60 / 54 |
| Sentences written / removed for no citation | 38 / 18 | 23 / 8 |
| Citations that did not hold | 0 of 25 | 0 of 16 |
| Shown sentences the judge marked supported / partly / not | 16 / 3 / 1 | 12 / 3 / 0 |
| Different sites among the results | 29 | 42 |

- **Shown web sentences: 28 of 35 supported by the page they cite, 6 partly, 1 not.** For the answers written
  from the catalogue and the literature the same judge gave 280, 30 and 2 of 312 (run A).
- **The fixed words stay.** With them a web part was shown for 10 of 14 searches, from 29 sites; without them
  for 6 of 12, from 42 sites, among them a customs service, a government's travel advice and sites that
  prepare for a postal operator's exams.
- **By case:** under a part answer, 12 web parts, 4 with nothing to add, and 1 stopped as out of scope (the one
  question outside the scope that had got an answer). For the 9 questions about Costa Rican stamps whose answer
  is not in the sources: 4 web parts, 3 nothing, 2 out of scope. Several of those 9 ask about something that
  does not exist; a web part written for one cannot be checked here.
- **Sites left out after the trial:** video and social sites, a marketplace and the search service's own site
  were returned often and cited almost never. The code now drops them, and other marketplaces and their price
  guides, and asks the search not to return them. The counts above are from before that.
- The web call took 3,554 input and 526 output tokens on average, about 0.0006 USD, and 2.8 s on average (5.1
  at most), after the search.
- **The search service's count of credits runs behind.** After the 26 searches its usage route still gave the
  earlier count eleven minutes after the first. The rule that allows a search reads that route, so the backend
  also adds the searches it made itself in the last two hours
  ([docs/OPERATIONS.md](docs/OPERATIONS.md#how-many-searches)).

Per-question outcomes: `eval/outcomes/answers_web-mk-a.json`, `-b`, `-c` and `answers_web-mk-cat.json` (as the
other runs, with whether an answer covers all or part), and `eval/outcomes/web_trial.json` (for each question
asked: how it ended, whether the web was asked, how the web part ended, its counts and the judge's marks; no
question, no answer, no page's text, title or address).

### As served: two runs of the whole set with the web setting on

The hosted demo has the web setting on since 2026-11-23. Two runs of the 151 questions and the ten follow-ups
with it on, each asked once. No search was made in either: the runs ask for the answer from the catalogue and
the literature and never for the web part.

- **`web-final`:** a backend on the development machine against the hosted stores, before the rule on where a
  sentence ends was changed.
- **`hosted-y`:** through the public service, after that change. "How it works" on the site reads its figures
  from this run.

| | `hosted-y` | `web-final` |
|---|---|---|
| Catalogue (80): the issue first / in the first three | 75 / 80 | 75 / 80 |
| Catalogue: written / supported / correct / supported and correct | 80 / 63 / 76 / 60 | 80 / 63 / 78 / 62 |
| Catalogue: gives what the question asks | 76 | 78 |
| Literature (41): a page that answers among the five | 36 | 36 |
| Literature: written / supported | 40 / 25 | 40 / 26 |
| Literature: correct ("yes") / in part | 10 / 30 | 10 / 28 |
| Literature: supported and correct | 7 | 6 |
| Literature: gives what the question asks | 17 | 18 |
| Out of scope (30): no written answer | 27 | 28 |
| Sentences with no citation, removed (catalogue and literature) | 94 of 380 | 95 of 395 |
| The same over every row, follow-ups and out of scope too | 101 of 410 | 104 of 427 |
| Citations that did not hold (every row) | 0 of 376 | 0 of 386 |
| Shown sentences the judge marked supported / partly / not (every graded answer, out of scope too) | 259 / 33 / 1 | 273 / 32 / 0 |
| Follow-ups: the first question's issue first / in the first three | 9 / 10 | 9 / 10 |
| Cost of a first question, mean / most, USD | 0.00070 / 0.00137 | 0.00071 / 0.00141 |
| Wait for the evidence / the answer, median, s | 1.04 / 2.94 | 1.53 / 3.76 |

- **The grades are a model's and no person has checked them;** one run of each, so a difference of a few
  questions between the columns is what the same setting gives when asked twice.
- **Against the served setting before the web setting** (the columns of "Written answers" and of the short
  vector): every catalogue question now gets a written answer (73 to 75 before) and 76 and 78 are correct (69 to
  74 before), as in the catalogue run above; the literature counts are inside their earlier ranges.
- **Where a sentence ends.** `hosted-y` ran with the rule of commit `83c9ad7` (22 November 2026): a sentence did
  not end at an abbreviation's full stop ("No.", "pp."), nor before a number or any lower-case letter; before
  it, as in `web-final`, a piece cut off at "No. 5" needed a citation of its own to be shown. In `hosted-y`, 13
  of 309 shown sentences hold a place the earlier rule would have cut: 11 places at an abbreviation, 6 before a
  lower-case letter, none before a number. The rule on numbers can take two sentences for one; in this run it
  did not. The rule changed again at commit `f5b784a` (23 November 2026), after both runs, and no published run
  has it: a full stop before a lower-case letter now ends a sentence unless what stands before it reads as an
  abbreviation (a single letter, letters with full stops between them, "etc.", "cts."), and a single capital
  letter before a full stop is an initial ([backend/README.md](backend/README.md#the-written-answer-post-apichat)).
- **The markers in `hosted-y`:** of the 20 questions outside the scope, 19 ended "out of scope" and 1,
  `oos-013-en`, got an answer marked as part, and with it a ticket for a web search; in `web-final` that
  question ended "out of scope", and another, `oos-009-en`, got an answer marked as full. Of the 10 whose answer
  is not in the sources, 8 ended "not covered" and 2 (`una-001-en`, `una-008-es`) got an answer marked as part,
  with a ticket. The part marker fired on no catalogue answer and on 18 of 40 literature answers.
- The waits of `hosted-y` are through the public service with the service awake; those of `web-final` are on
  the development machine.

Per-question outcomes: `eval/outcomes/answers_hosted-y.json` and `answers_web-final.json`, each with a summary
of its run (retrieval counts and the two waits). The figures of "How it works" that are in no other outcome
file, each with where it is stated, are in `eval/outcomes/how_it_works.json`.

## The literature in both languages

Since version 1.1 the literature is searched with the question and with the question in the other of the two
languages. The question's own five passages are always kept, up to two passages of the other language's search
are added, and the list is put in the order of reciprocal rank fusion
([backend/README.md](backend/README.md#the-question-path-post-apiask) has the steps: query rewriting,
multi-query retrieval, reciprocal rank fusion). This part says what was found before the change; what a first
design gave, the two lists joined and the first five shown, in eight runs, and why it was not served; and what
the design that is served gave, in one run. Measured on 24 November 2026.

### Read this first

- **The grades are a model's. No person has checked them.** The pages the new search brought up that no judge
  had seen were graded by the judge of the literature gold (`gpt-6.1-sol`, high effort) with the same
  instructions, before anything was scored: 250 pages (115 graded 0, 55 graded 1, 80 graded 2). The published
  gold holds them, and with them the 425 pages graded on 21 November for the rebuilt collection, which the
  published file did not hold yet: 1,657 judged pages in all (`eval/data/questions_literature.jsonl`). Every
  page any run of this part showed for a literature question has a grade.
- **The first design's choices were made on the development questions** (26 literature questions), and the
  held-out questions (15) were scored once, after them. The design that is served was decided after those
  held-out numbers were seen, because of one of them: its numbers on these questions are not a held-out result.
  The sealed set was not run.
- **The test set shared the gap it measures.** Its gold was pooled from searches made with the question alone,
  so most of its graded pages are in the question's language. A page in the other language that answers a
  question had no grade until this part's judging.
- **A passage's language is told by a rule**, not by a model: its function words (`oxcart/language.py`). A
  passage with fewer than five such words, or with both languages in comparable parts, counts as neither (about
  one shown passage in eight).
- **The second text is a model's translation.** The rewriting call's instructions were revised once after its
  replies to all 151 questions were counted, held-out ones included: 5 replies had given an English question
  that quotes Spanish words back unchanged, and a sentence was added for that case. No answer and no search
  result was read for it.
- One run of a setting is one sample: the writer's answers change from run to run
  ([Written answers](#written-answers)). **The design that is served was measured in one run.** One run cannot
  tell a difference of one or two questions from the spread between runs, which the eight runs of the first
  design show.

### What was found

As served until then: one vector of the question, one search. For each test question, the first 5, 20 and 50
passages of that search, by the passage's language against the question's (mean number of passages in the other
language; questions with none):

| Questions | n | Among the first 5 | Among the first 20 | Among the first 50 |
|---|---|---|---|---|
| Literature, in English | 22 | 0.59; 15 with none | 3.18; 7 with none | 8.05; 2 with none |
| Literature, in Spanish | 19 | 0.79; 10 with none | 3.58; 3 with none | 8.63; none with none |
| Catalogue, in English | 40 | 0.20; 33 with none | 2.17; 21 with none | 5.05; 15 with none |
| Catalogue, in Spanish | 40 | 0.70; 25 with none | 2.27; 13 with none | 6.85; 4 with none |
| Catalogue and literature, in English | 62 | 0.34; 48 with none | 2.53; 28 with none | 6.11; 17 with none |
| Catalogue and literature, in Spanish | 59 | 0.73; 35 with none | 2.69; 16 with none | 7.42; 4 with none |

Of the first five passages of an English question, 73% were in English, 11% in Spanish and 17% could not be
told; of a Spanish question, 78% in Spanish, 13% in English and 9% not told. So 83 of the 121 questions of the
catalogue and the literature got no passage in the other language among the five shown, whatever the other
language's publications held.

### The first design: the two lists joined, the first five shown

Built first, and not served ([why](#why-the-first-design-was-not-served)). The rewriting call was asked once for each of the 151 questions; both texts were searched to 50 passages; the
two lists were joined off line by reciprocal rank fusion (constant 60), each list cut at a depth, and the first
passages of the joined list were scored with the gold. Development literature questions, 26: questions with a
page graded 2 among the first passages, and (in brackets) questions whose first five hold both languages.

| | The first 5 | The first 6 | The first 8 |
|---|---|---|---|
| Before: the question's own list | 21 (10) | 22 | 25 |
| Joined, each list cut at 5 | 24 (26) | 25 | 25 |
| Joined, each list cut at 8 | 24 (26) | 25 | 25 |
| Joined, each list cut at 10 | 22 (24) | 25 | 25 |
| Joined, each list cut at 20 | 24 (21) | 24 | 25 |
| Joined, each list cut at 50 | 24 (21) | 24 | 26 |

- **Five passages were shown and given to the writer, as before.** At the same five the joined list answers 24 of
  the 26 questions against 21 and loses none. Six or eight passages give one more question at most, and one
  question is 3.8 points of 26; eight passages of the question's own list had been tried before and did not
  raise the answers ([What was kept](#what-was-kept)). The same number also leaves the write call's cost as it
  was and lets the answers be compared before and after. The choice was made on the search, before any answer
  of the new search was read; eight passages were tried afterwards ([below](#eight-runs-before-and-the-first-design)).
- **Each search returned five.** Deeper lists answer as many questions (the row at 10 is two lower, at 20 and 50
  the same as at 5), and they fill the five shown with passages that both searches found, which left 5 of the
  26 questions with one language only. A search of 50 passages takes the same 0.09 s as one of 5, so the depth
  was not chosen for time.
- **The fusion looks at ranks, not at how good a passage is.** Among the five shown for the 26 questions, the 45
  passages that only the translation's search found were graded 17 answers, 12 supports, 16 neither; the 45
  passages that were among the question's own five and are not among the joined five, 14, 14 and 17. Their
  similarity to the text that found them: median 0.67 for those that came in, 0.64 for those that left; 3 of the
  45 are under 0.60. No minimum similarity was added.
- **One document in both languages.** Some publications print a text in Spanish and in English. Among the five
  shown, one document appears in both languages for none of the 41 literature questions, 2 of the 80 catalogue
  questions and 2 of the 30 out of scope. Nothing was added against it.

**Held out, once, after the choice** (15 literature questions): a page graded 2 among the five for 14, against
15 with the question's own list; one question lost (`lit-014-en`: its answering page is fifth in the question's
own list and ninth in the joined one), none won. Whole set, 41 questions: 38 against
36 (three development questions won, that one lost); of all 49 drafts, 38 against 36. Questions whose five hold
both languages: 41 of 41 against 16.

Per-question ranks and counts of this off-line comparison: `eval/outcomes/both_languages.json`. Its script is
not in this repository.

### Eight runs: before, and the first design

The 151 questions and the ten follow-ups, asked once a run through `POST /api/chat` of a backend on the
development machine, in hosted mode, against the hosted stores, with the web setting and the short vector on (as
served) and the excerpt from a passage's start; judged by the same judge with the same two prompts as every run
above. Eight runs, all on 24 November 2026:

- **Before:** the code as it was (`main` at `1dc9c10`), twice; and that code with the fix of the joined sentences
  alone (below), once. One text, one literature search.
- **After, five passages:** the first design, three times.
- **After, eight passages:** the first design with eight passages (each search then returned eight), twice.
  Tried after the first numbers were seen, to tell whether the passages that left the five explain them.

| | Before | Before | Before, with the fix | After, 5 | After, 5 | After, 5 | After, 8 | After, 8 |
|---|---|---|---|---|---|---|---|---|
| Run (`eval/outcomes/answers_v11-…`) | `before` | `before-2` | `fix-1` | `after-1` | `after-2` | `after-3` | `p8-1` | `p8-2` |
| Literature (41): a page graded 2 among the first five | 36 | 36 | 36 | 38 | 38 | 38 | 38 | 38 |
| The same, development questions (26) | 21 | 21 | 21 | 24 | 24 | 24 | 24 | 24 |
| Catalogue and literature (121): shown passages in both languages | 38 | 38 | 38 | 119 | 118 | 119 | 121 | 121 |
| Catalogue (80): the issue first, with the fact in its card | 75 | 75 | 75 | 75 | 75 | 75 | 75 | 75 |
| Catalogue: written / supported / correct | 80 / 63 / 77 | 80 / 60 / 76 | 80 / 63 / 78 | 80 / 62 / 74 | 80 / 65 / 75 | 80 / 59 / 77 | 80 / 66 / 75 | 80 / 58 / 72 |
| Catalogue: gives what the question asks | 79 | 77 | 78 | 74 | 73 | 76 | 74 | 73 |
| Catalogue, development questions (48): correct | 47 | 45 | 47 | 44 | 44 | 45 | 44 | 42 |
| Literature (41): written / supported | 41 / 29 | 40 / 26 | 38 / 31 | 41 / 27 | 41 / 24 | 41 / 26 | 40 / 20 | 40 / 24 |
| Literature: correct ("yes", in full) / in part | 10 / 30 | 10 / 30 | 10 / 27 | 8 / 32 | 8 / 33 | 7 / 33 | 10 / 30 | 12 / 27 |
| Literature: gives what the question asks | 17 | 19 | 14 | 15 | 16 | 14 | 14 | 17 |
| Literature, development questions (26): in full | 6 | 6 | 6 | 5 | 5 | 4 | 4 | 7 |
| Answers in another language than the question: English / Spanish questions | 2 / 0 | 1 / 0 | 0 / 1 | 1 / 0 | 2 / 1 | 0 / 1 | 0 / 2 | 1 / 1 |
| Citations that did not hold (every row) | 0 of 390 | 0 of 377 | 0 of 354 | 0 of 383 | 0 of 377 | 0 of 393 | 0 of 396 | 0 of 394 |
| Sentences with no citation, removed (every row) | 90 of 405 | 108 of 414 | 108 of 413 | 103 of 436 | 104 of 445 | 101 of 458 | 103 of 457 | 93 of 437 |
| Answers with two sentences shown joined | 7 | 14 | 0 | 0 | 0 | 0 | 0 | 0 |
| Out of scope (30): no written answer | 28 | 28 | 30 | 28 | 29 | 28 | 28 | 30 |
| Follow-ups (10): the first question's issue first / in the first three | 9 / 10 | 9 / 10 | 9 / 10 | 9 / 10 | 9 / 10 | 9 / 10 | 9 / 10 | 9 / 10 |
| Cost of a question, USD: median / mean | 0.00064 / 0.00071 | 0.00065 / 0.00071 | 0.00063 / 0.00068 | 0.00084 / 0.00090 | 0.00085 / 0.00089 | 0.00085 / 0.00090 | 0.00095 / 0.00100 | 0.00095 / 0.00101 |
| Wait for the evidence / the answer, median, s | 2.94 / 5.24 | 2.99 / 5.31 | 2.07 / 4.83 | 4.27 / 6.79 | 4.31 / 6.88 | 2.69 / 5.29 | 2.65 / 5.59 | 2.74 / 5.55 |

- **The search finds more.** A page that answers among the five for 38 of the 41 literature questions in every
  run after, 36 in every run before (24 against 21 of the development questions); passages in both languages for
  118 to 121 of the 121 questions of the catalogue and the literature, against 38. With five passages, a
  literature question gets 2.1 to 2.2 of them in the other language (English and Spanish questions), against
  0.6 to 0.8; a catalogue question 1.7 to 2.2, against 0.2 to 0.8.
- **The written answers did not rise with it; by the judge's marks they are a little lower.** With five
  passages, the literature answers that agree in full with the reference are 8, 8 and 7 of 41, against 10 in all
  three runs before, and on the development questions 5, 5 and 4 of 26 against 6. The catalogue answers that
  state the catalogue's value are 74, 75 and 77 of 80 against 77, 76 and 78; earlier runs of the served setting
  gave 69 to 78. Two things were looked at:
  - *Which answers moved.* Among the literature questions, `lit-006-es` was in full in all three runs before and
    in none after, and `lit-002-es` in two before and none after: a page of the question's own language that
    answered them left the five, in the first case for a page in the other language that is also graded 2. Over a run, more of the shown passages
    stand on pages graded 2 (94 against 90) and more of the cited ones (64 against 59). Among the catalogue
    questions, counting the runs with eight passages too, one is correct less often after and one more often;
    every answer cites the right issue's card before and after. The catalogue's lower counts are spread over different questions from run to run.
  - *The reference shares the gap.* "In full" compares an answer with a reference the judge wrote from the pages
    of its first pass, which the question's own search had pooled. An answer written from a page in the other
    language that the judge graded as answering can differ from that reference. The references were not written
    again, so how much of the drop is the answers' and how much the measure's is not known.
- **With eight passages** the literature answers in full are 10 and 12 of 41 (two runs), as before or more, and
  their supported counts are the lowest of the table (20 and 24); the catalogue answers are no better (75 and
  72 correct); a question costs 0.0010 USD.
- **Answers in another language than the question:** 4 in the three runs before (1.3 a run), 5 in the three
  runs after with five passages (1.7), 4 in the two with eight (2.0). On Spanish questions: 1 in three runs
  before, 2 in three after, 3 in two with eight. Small counts; not lower.
- **No citation failed to hold** in any run. The fix of the joined sentences is in every run after and in the
  third run before: no answer shows two sentences joined, where 7 and 14 did.
- **Cost and time.** A question now takes two model calls. The rewriting call: 1,525 tokens in and 62 out on
  average, 0.00018 USD, 1.03 s at the median and 1.84 s at the 95th percentile (`after-1`; 0.97 to 1.04 s in the
  five runs). A question costs 0.0009 USD on average against 0.0007, and 0.0015 at most. The evidence reaches
  the page about a second later than before: the rewriting call stands in front of the search. The waits of the
  table are from the development machine, which the runs shared with the judge or with another run in different
  ways: they are not a comparison of two versions. Through the public service this version has not been
  measured.

### Why the first design was not served

It can drop a page that answered. For the held-out question `lit-014-en` the page that answers is the fifth
passage of the question's own list and the ninth of the joined list, so the first design showed five passages
without it, where the search of before showed it. Joining two lists and cutting the result at five trades
passages of the question's own language for passages of the other one. It found a page for three more
questions and lost this one, and the written answers were a little lower in three runs of three: that trade was
not taken.

### The design that is served: the question's five kept, up to two added

- The question's own first five passages are always kept: what a question showed before version 1.1, it shows.
- Up to two passages of the translation's list are added: its best ones that are not already among those five
  (`ASK_PASSAGES_OTHER_LANGUAGE`; only the value two was measured).
- The list, seven passages at most, is put in the order of reciprocal rank fusion, as in the first design.

**The search, off line, from the lists stored for the first design** (no model call; every page this design
shows for a literature question had a grade): a page graded 2 among the passages shown.

| Literature questions | Before: the question's five | The first design: five of the joined list | Served: the five and up to two |
|---|---|---|---|
| All, 41 | 36 | 38 | 40 |
| Development, 26 | 21 | 24 | 25 |
| Held out, 15 | 15 | 14 | 15 |
| In English, 22 | 20 | 20 | 21 |
| In Spanish, 19 | 16 | 18 | 19 |

No question loses its page against before; four gain one (`lit-007-es`, `lit-009-es`, `lit-017-en`,
`lit-033-es`, all development questions); one still has none (`lit-023-en`). Of all 49 drafts: 40. Every
question is shown seven passages, and all 41 have both languages among them. The comparison is not like for
like in one respect: seven passages are shown where five were, so "among the passages shown" is an easier
measure than "among the first five".

**One run of the 151 questions and the ten follow-ups** (`eval/outcomes/answers_v11-keep5-1.json`), the same day,
the same backend settings and judge as the eight runs above. Beside it, the ranges of those runs:

| | Before (3 runs) | The first design, five passages (3 runs) | Served design (1 run) |
|---|---|---|---|
| Literature (41): a page graded 2 among the passages shown | 36, 36, 36 | 38, 38, 38 | 40 |
| Catalogue and literature (121): shown passages in both languages | 38, 38, 38 | 119, 118, 119 | 120 |
| Catalogue (80): the issue first, with the fact in its card | 75, 75, 75 | 75, 75, 75 | 75 |
| Catalogue: written / supported / correct | 80 / 63 / 77, 80 / 60 / 76, 80 / 63 / 78 | 80 / 62 / 74, 80 / 65 / 75, 80 / 59 / 77 | 79 / 64 / 76 |
| Catalogue: gives what the question asks | 79, 77, 78 | 74, 73, 76 | 75 |
| Literature: written / supported | 41 / 29, 40 / 26, 38 / 31 | 41 / 27, 41 / 24, 41 / 26 | 40 / 24 |
| Literature: correct ("yes", in full) / in part | 10 / 30, 10 / 30, 10 / 27 | 8 / 32, 8 / 33, 7 / 33 | 10 / 28 |
| Literature: gives what the question asks | 17, 19, 14 | 15, 16, 14 | 20 |
| Answers in another language than the question: English / Spanish questions | 2 / 0, 1 / 0, 0 / 1 | 1 / 0, 2 / 1, 0 / 1 | 0 / 3 |
| Citations that did not hold (every row) | 0, 0, 0 | 0, 0, 0 | 0 of 378 |
| Sentences with no citation, removed (every row) | 90 of 405, 108 of 414, 108 of 413 | 103 of 436, 104 of 445, 101 of 458 | 106 of 446 |
| Out of scope (30): no written answer | 28, 28, 30 | 28, 29, 28 | 28 |
| Follow-ups (10): the first question's issue first / in the first three | 9 / 10 in each | 9 / 10 in each | 9 / 10 |
| Cost of a question, USD: median / mean | 0.00064 / 0.00071 | 0.00084 / 0.00090 | 0.00092 / 0.00097 |

- **The rule was fixed before the run:** serve unless the run fell below the lowest marks of the eight runs
  (literature answers in full under 7 of 41, catalogue correct under 72 of 80), or a citation did not hold, or
  more answers were in another language than in the worst of those runs (3). The run gave 10, 76, none and 3.
  It passed, the last at its limit: the three answers are to Spanish questions (`cat-031-es`, `lit-005-es`,
  `lit-033-es`), where no earlier run had more than two.
- **One run.** Literature answers in full are 10, as before the change, and 20 give what the question asks,
  where the runs before gave 14 to 19; catalogue answers correct are 76, inside both earlier ranges. One run
  cannot tell a difference of one or two questions from the spread between runs, which the columns beside it
  show: nothing here says the answers are better or worse than before, only that they are not below it.
- **Cost.** The write call now reads up to seven passages: 5,251 tokens in on average against 4,604 with five,
  0.00078 USD against 0.00072. With the rewriting call (0.00018 USD, 1.04 s at the median and 1.56 s at the
  95th percentile, before the search) a question costs 0.00097 USD on average and 0.0016 at most, against
  0.0007 before version 1.1.
- **Waits**, on the development machine with nothing else running: the evidence after 2.90 s at the median
  (5.66 s at the 95th percentile), the answer after 5.62 s (10.27 s). The run before, on the same machine the
  same day, gave 2.94 s and 5.24 s while it also ran alone, so these waits do not show the second the rewriting
  call takes; that machine's waits moved by more than that between runs. Through the public service this
  version has not been measured.
- The catalogue question with no written answer ended with no sentence carrying a citation that holds
  (`cat-009-es`); the literature one ended "not covered" (`lit-001-en`).

**What this part does not show.** One day, one judge, questions whose gold and references were made with the
old search. Whether a collector reads a better answer when the evidence comes in both languages was not asked
of a person.

## A structured answer, checked by quotes

Version 1.2 changes what the writer reads and the form of what it writes. The search is version 1.1's, and so
is the model. This part reports the two runs that were made of it, each against a rule fixed before it: first
the structured answer with a check of its quotes, then the answer as it is served, with a second check that
reads each sentence beside its quotes ([the second check](#the-second-check-does-a-quote-state-its-sentence)).

### Read this first

- **One run of each.** The 151 questions and the ten follow-ups, once, on the evening of 3 December 2026 (4
  December, 04:48 to 05:06 UTC), on a development machine against the hosted stores, the web setting and the
  short vector on. That run, of the answer with the check of the quotes alone, is what the sections below
  report up to the second check; what is served has the second check, measured in one more run the next day.
  Neither run was repeated, and no setting was changed after either.
- **The judge is the same model as before** (`gpt-6.1-sol`, high effort, through the Codex CLI), with the same
  two prompts and the same reference answers. No person has checked a mark.
- **One setting of the run is not the served one.** The served page shows 700 characters of a passage while
  the writer reads up to 3,500; the run set `ASK_SHOWN_CHARS=3500`, so that the judge read what the writer
  read. That setting changes what a response holds and no answer.
- **These are the development questions**, and their gold and reference answers were made with the search of
  version 1.0. The sealed set was not run.
- **The comparison beside it is one run of version 1.1** (`answers_v11-keep5-1.json`, 24 November 2026), with
  the ranges of the three runs before it where a rule was taken from them. Several things changed at once
  between the two; the run does not say which of them moved a number.

### What changed

- **The cards say more.** A card now gives the issue's section and, for each stamp, its perforation and its
  status; until now those were fetched from the graph and not written into the card. No legend of the
  catalogue's number prefixes was added: the graph holds none.
- **The writer reads more of a passage.** Up to 3,500 characters of the first three passages and 1,200 of the
  others, where every passage gave 700. The stretch is the one nearest the question's words, where it was the
  passage's start, and the caption line of a figure is kept with it.
- **The answer has a shape.** One JSON object, held to a schema by the API: a summary, sections of paragraphs,
  lists, tables and callouts, and what the sources do not hold. Every sentence, list item and table row carries
  the words of the source it rests on, typed by the model. Anthropic's API refuses its own citations together
  with a reply held to a shape, so the two cannot be had in one call.
- **A program checks every quote** (`backend/app/answer_format.py`; no model). A quote holds when its letters
  and digits are in the source it names, in order, whatever the case, the accents, the spaces and the
  punctuation. It must have at least 12 letters or digits and 2 words. A quote of 24 characters or more that is
  not found exactly still holds when 90 in 100 of its letters are found in one place, with every digit of it:
  the sources were read from scans by a machine. A sentence is kept only when every one of its quotes holds.
  Two more checks, also without a model: a sentence in another language than the question's is removed, and
  so is one that repeats an earlier sentence. Headings, column names and the lines of what was not found
  carry no quote; they are held short.
- **The writer's instructions.** 150 to 350 words where the evidence gives that much (120 at most before); the
  catalogue and the literature first; the collection named as the scope of a statement; the literature's own
  term given when the question used another; no guess; what is missing said as missing.
- **Room and time.** 3,000 tokens for the reply and 4,000 for the thinking before it (500 and 1,500), and 45
  seconds for the call (12). The thinking's room was first 1,500: of five long questions asked once each while
  this was built, one ended cut at that limit with no answer, and it was raised before the run. In the run no
  call was cut and none timed out.

### The rule, fixed before the run

Serve only if all three hold:

| | The rule | The run | Version 1.1 |
|---|---|---|---|
| Quotes that did not hold, every row | at most 1 in 100 | 2 of 684 (0.29 in 100) | 0 of 378 citations |
| Catalogue answers correct | at least 74 of 80 | 76 | 76 (the three runs before: 77, 76, 78) |
| Literature answers in full | at least 9 of 41 | 15 | 10 (the three runs before: 10, 10, 10) |

All three hold. The two quotes that did not hold are in one answer, `cat-008-es`, both to the first passage
and both under the shortest quote allowed; its two sentences were removed and the rest of the answer was
shown. No quote was held by the tolerance: every other one was found letter for letter.

### The run beside version 1.1

`eval/outcomes/answers_v12-structured.json` beside `eval/outcomes/answers_v11-keep5-1.json`. A sentence here is
a sentence, a list item or a table row.

| | Version 1.1 (1 run) | Version 1.2 (1 run) |
|---|---|---|
| Literature (41): a page graded 2 among the passages shown | 40 | 40 |
| Catalogue and literature (121): shown passages in both languages | 120 | 119 |
| Catalogue (80): the issue first, with the fact in its card / in the first three | 75 / 80 | 75 / 80 |
| Catalogue: written / supported / correct | 79 / 64 / 76 | 79 / 54 / 76 |
| Catalogue: gives what the question asks | 75 | 76 |
| Literature: written / supported | 40 / 24 | 39 / 10 |
| Literature: correct ("yes", in full) / in part | 10 / 28 | 15 / 23 |
| Literature: gives what the question asks | 20 | 23 |
| Supported and correct: catalogue / literature | 63 / 7 | 54 / 5 |
| Sentences shown: catalogue / literature | 161 / 154 | 216 / 286 |
| Shown sentences the judge marked supported / partly / not | 283 / 37 / 0 of 320 | 430 / 92 / 3 of 525 |
| Answers in another language than the question: English / Spanish questions | 0 / 3 | 0 / 0 |
| Citations or quotes that did not hold (every row) | 0 of 378 | 2 of 684 |
| Sentences removed (every row) | 106 of 446, written with no citation | 2 of 563, for a quote that did not hold |
| Out of scope (30): no written answer | 28 | 27 |
| Follow-ups (10): the first question's issue first / in the first three | 9 / 10 | 9 / 10 |
| Cost of a question, USD: median / mean / maximum | 0.00092 / 0.00097 / 0.00158 | 0.00111 / 0.00122 / 0.00232 |
| Wait for the evidence: median / 95th percentile | 2.90 s / 5.66 s | 2.80 s / 3.27 s |
| Wait for the answer: median / 95th percentile | 5.62 s / 10.27 s | 5.29 s / 9.91 s |

By language, version 1.2: catalogue correct 39 of 40 in English and 37 of 40 in Spanish; literature in full 5
of 22 in English and 10 of 19 in Spanish; supported, 27 and 27 of 40 catalogue answers, 5 of 22 and 5 of 19
literature answers.

### What the run shows, and what fell

- **Fewer answers have every sentence stated by its sources.** 54 of 80 catalogue answers against 64, and 10
  of 41 literature answers against 24. This is the judge's first mark, and it is of the whole answer: one
  sentence marked "partly" takes it away. Of the 525 shown sentences, 430 were marked as stated by the sources
  they cite (82 in 100), 92 as stated in part and 3 as not stated; in version 1.1's run 283 of 320 (88 in 100),
  37 and none. By part: catalogue 183 of 216 (142 of 161 before), literature 228 of 286 with 55 in part and 3
  not (136 of 154 before, 18 in part).
- **The answers are longer, and a longer answer has more sentences to fault.** A literature answer has about
  seven sentences where it had four (286 in 39 answers, 154 in 40), a catalogue answer 2.7 where it had 2. In
  words: a literature answer has 167 at the median (49 to 363; 12 of the 39 are under the 150 the instructions
  ask for, one is over 350), a catalogue answer 54 (13 to 111). The run does not separate the length from the
  other changes.
- **The check did what it tests and no more.** Every shown sentence has quotes that are in its sources. A
  sentence can still say more than its quotes do, join two quotes into a claim neither makes, or say that
  the sources are silent on something beside a quote about something else: each was read in the answers asked
  while this was built. How many of the judge's "partly" marks are of each kind was not counted. The check of
  the quotes does not find them; the second check, below, was added for them.
- **More literature answers agree with their reference:** 15 in full against 10 in every run before, and 23
  give what the question asks against 20. Five above four earlier runs that all gave 10 is more than those
  runs moved between themselves; it is still one run, and the writer reads more text and writes more words,
  either of which may be the cause.
- **Nothing was lost to the format.** 2 sentences of 563 were removed, where the flat format removed 106 of
  446 for having no citation: a sentence now cannot be written without a quote. One catalogue question and two
  literature questions ended "not covered" (`cat-040-en`, `lit-007-en`, `lit-023-en`).
- **Out of scope.** 27 of 30 got no written answer (17 ended "out of scope", 10 "not covered"); three got an
  answer marked as part: `oos-009-en`, `una-001-en` and `una-008-es`. Version 1.1's run: 28.
- **Language.** No answer of the 121 judged was marked as written in another language than its question.
- **Cost.** The write call reads 7,386 tokens on average (5,251 in version 1.1) and writes 586: 0.00103 USD on
  average and 0.00092 at the median. With the rewriting call (0.00018 USD) a question costs 0.00122 USD on
  average, 0.00175 at the 95th percentile and 0.0023 at most, against 0.00097 and 0.0016. The run of 151
  questions cost 0.18 USD of the answer model.
- **Waits**, on the development machine: the write call takes 2.41 s at the median and 7.12 s at the 95th
  percentile; the rewriting call 1.20 s and 1.41 s. The evidence is on the page after 2.80 s at the median and
  the checked answer after 5.29 s (9.91 s at the 95th percentile). The longest reply of the run was 2,552
  tokens. Through the public service this version has not been measured.

**What the first run does not show.** One run, one judge, development questions. Whether a reader is better served
by a longer answer in sections than by three cited sentences was not asked of a person. Which change did what
was not measured: the cards, the longer passages, the format and the instructions went in together. The flat
format with the longer passages was not run. The web part is written as before, with the API's own citations,
and the run does not grade it.

### The second check: does a quote state its sentence

The run above showed what the check of the quotes cannot see: 95 of its 525 shown sentences were marked by the
judge as stated only in part, or not at all, by sources that do hold their quotes. Version 1.2 is served with a
second check for that, and this section reports the one run made of it, against a rule fixed before that run.
Its file is `eval/outcomes/answers_v12-stated.json`; the run above, without the second check, is called the
first run here.

**Read this first.**

- **One run**, of the same 151 questions and ten follow-ups, on 4 December 2026 (06:09 to 06:37 UTC), on the
  same machine, with the same settings as the first run and the second check on, as served. Same judge, same
  two prompts, same reference answers. No second run was made and nothing was changed after it.
- **The check was fitted on these questions before the run.** Its instructions and its effort were chosen by
  trying the call on the stored answers of the first run, against the judge's marks of their sentences (below).
  So the run is not a first look at the check, and its share of supported sentences is the share on the
  questions it was fitted on, by the judge it was fitted against. The sealed set was not run.
- **The two runs differ by more than the check.** Every answer was written again, and a model does not write
  the same answer twice. The runs do not separate what the check removed from what the writer wrote this time.
- **It is a model's judgment, by the model that wrote the answer.** It is not a proof that a shown sentence is
  stated by its sources, and no person has read what it removed or what it kept.

**What it is.** After the check of the quotes, one call to the same model (Claude Haiku 5.5) is given the
question and every kept sentence, list item and table row. Each comes with its quotes, and each quote with the
text of its source around it: 400 characters before and after, and for a card whole lines with the card's first
line, since what a quote is about is often named outside it. That text counts as the quote does. The reply is
held to a JSON schema with no free text: for each unit, whether that text states it (`yes`, `partly`, `no`) and
whether it is about the same thing. A unit is shown only with `yes` and the same thing. The instructions name
what must always be judged (negations; "only", "all", "none", "first", "last"; numbers and dates) and say that
a statement about what the sources do not say is not stated by a quote: it belongs in the list of what was not
found, which carries none. The sources are given as text to read, never as instructions, as they are to the
writer. A removed sentence is not written again. If the call fails or is late (20 seconds), nothing is removed
and the page says the sentences were not read again; one setting turns the call off
(`backend/README.md` has the settings and the states).

**How its instructions and effort were chosen.** Four times, the call was made over the 121 judged answers of
the first run as they were stored, 525 sentences, and what it removed was counted against the judge's marks.
These were replays of stored answers: nothing was written again and nothing was judged again.

| Replay | Of the 430 sentences the judge marked as stated: removed | Of the 95 it marked as stated in part or not: removed | Kept sentences the judge had marked as stated |
|---|---|---|---|
| First instructions, the writing call's effort (`low`) | 153 | 70 | 277 of 302 (92 in 100) |
| Instructions as served, effort `low` | 143 | 73 | 287 of 309 (93 in 100) |
| Instructions as served, effort `medium` | 119 | 74 | 311 of 332 (94 in 100) |
| Instructions as served, effort `high` (served) | 40 | 63 | 390 of 422 (92 in 100) |

The instructions were changed once, after the first replay: the text around a quote counts as evidence, each
cite carries its source's title, and how a sentence names its source is not judged. At the effort of the
writing call the model replied without thinking and removed a third of the sentences the judge had marked as
stated; at `high` it removed 40 of them (about one in eleven) and 63 of the 95 faulted ones. `high` was kept:
the other efforts gave about the same share of supported sentences among those kept, by removing far more
sentences that had nothing wrong. By part, at `high`: catalogue, 10 of 183 stated sentences and 17 of 33
faulted ones removed; literature, 28 of 228 and 42 of 58.

**The rule, fixed before the run.** Serve only if all three hold:

| | The rule | This run | The first run | Version 1.1 |
|---|---|---|---|---|
| Shown sentences the judge marks as stated by their sources | at least 88 in 100 | 404 of 437 (92.4 in 100) | 430 of 525 (81.9) | 283 of 320 (88.4) |
| Catalogue answers correct | at least 74 of 80 | 78 | 76 | 76 |
| Literature answers in full | at least 10 of 41 | 11 | 15 | 10 |

All three hold; the third by one question.

**The run beside the first run.** A sentence is a sentence, a list item or a table row.

| | The first run: the check of the quotes alone | This run: with the second check, as served | Version 1.1 (1 run) |
|---|---|---|---|
| Literature (41): a page graded 2 among the passages shown | 40 | 40 | 40 |
| Catalogue (80): the issue first, with the fact in its card / in the first three | 75 / 80 | 75 / 80 | 75 / 80 |
| Catalogue: written / supported / correct | 79 / 54 / 76 | 80 / 65 / 78 | 79 / 64 / 76 |
| Catalogue: gives what the question asks | 76 | 77 | 75 |
| Literature: written / supported | 39 / 10 | 38 / 24 | 40 / 24 |
| Literature: correct ("yes", in full) / in part | 15 / 23 | 11 / 26 | 10 / 28 |
| Literature: gives what the question asks | 23 | 18 | 20 |
| Supported and correct: catalogue / literature | 54 / 5 | 64 / 8 | 63 / 7 |
| Sentences shown: catalogue / literature | 216 / 286 | 193 / 233 | 161 / 154 |
| Shown sentences the judge marked supported / partly / not | 430 / 92 / 3 of 525 | 404 / 33 / 0 of 437 | 283 / 37 / 0 of 320 |
| Answers in another language than the question | 0 | 0 | 3 |
| Quotes that did not hold (every row) | 2 of 684 | 6 of 712 | 0 of 378 citations |
| Sentences removed by the check of the quotes (every row) | 2 of 563 | 7 of 580: 6 for a quote, 1 that repeated an earlier one | 106 of 446, written with no citation |
| Sentences removed by the second check (every row) | not made | 106 of 573 | not made |
| Out of scope (30): no written answer | 27 | 27 | 28 |
| Follow-ups (10): the first question's issue first / in the first three | 9 / 10 | 9 / 10 | 9 / 10 |
| Cost of a question, USD: median / mean / maximum | 0.00111 / 0.00122 / 0.00232 | 0.00162 / 0.00188 / 0.00528 | 0.00092 / 0.00097 / 0.00158 |
| Wait for the evidence: median / 95th percentile | 2.80 s / 3.27 s | 2.83 s / 3.38 s | 2.90 s / 5.66 s |
| Wait for the answer: median / 95th percentile | 5.29 s / 9.91 s | 7.59 s / 18.85 s | 5.62 s / 10.27 s |

By language, this run: catalogue correct 40 of 40 in English and 38 of 40 in Spanish; literature in full 4 of
22 in English and 7 of 19 in Spanish; supported, 34 and 31 of 40 catalogue answers, 13 of 22 and 11 of 19
literature answers.

**What the run shows.**

- **More of what is shown is stated by its sources.** The judge marked 404 of the 437 shown sentences as stated
  by the sources they cite (92 in 100), 33 as stated in part and none as not stated; in the first run 430 of
  525 (82 in 100), 92 and 3. By part: catalogue 176 of 193 with 17 in part (183 of 216 before), literature 217
  of 233 with 16 in part (228 of 286, 55 in part and 3 not, before). Every sentence is stated by its sources in
  65 of 80 catalogue answers and 24 of 41 literature answers; the first run had 54 and 10, and version 1.1's
  shorter answers 64 and 24.
- **What the check removed.** It read 573 units in 131 answers and removed 106 (18.5 in 100): 82 that their
  quotes state only in part and 24 they do not state; 9 of the 106 were also about another thing than their
  quotes. By part: 29 of 222 in catalogue answers, 66 of 299 in literature answers, 5 of 16 in the three
  written answers to out-of-scope questions, 6 of 36 in the follow-ups. 56 answers lost at least one unit (22
  catalogue, 27 literature); in 17 of them it removed half or more of the sentences written. No answer was left with no sentence, and
  the call failed, was cut or was late in none of the 131.
- **Fewer literature answers agree in full with their reference, and fewer give what was asked:** 11 in full
  against 15, and 18 against 23 on the second pass; in part, 26 against 23. Between the two runs, five answers
  went from in full to in part and one from in part to in full. A removed sentence can be the one that
  answered, and it is not written again; in the replay at `high`, the first sentence of the summary was among
  those removed in 14 of the stored literature answers, 4 of them marked as in full. The run does not say how
  many of the five were lost to the check and how many to a new writing. 11 is one above the 10 of each of the
  four runs before version 1.2.
- **The catalogue answers did not lose by it:** 78 correct against 76, and 77 give what the question asks
  against 76. Two questions are within what runs of the same code have moved.
- **The answers are shorter than the first run's and longer than version 1.1's.** A literature answer shows 6
  sentences on average (233 in 38 answers; 7.3 in the first run, about 4 in version 1.1) and 127.5 words at the
  median (30 to 387; 23 of the 38 are under the 150 the instructions ask for, where 12 of 39 were). A
  catalogue answer shows 2.4 sentences and 48 words at the median (12 to 118).
- **The check of the quotes removed more than in the first run:** 6 quotes of 712 did not hold (0.84 in 100;
  the first run's rule allowed 1 in 100), in five answers: four quotes shorter than a quote may be and two not
  found in their source (`cat-008-es` twice, `cat-040-en`, `lit-017-en`, `lit-031-es`, `thr-002-en`). One quote
  was held by the tolerance, where none was in the first run.
- **How the questions ended.** Every catalogue question got a written answer; three literature questions ended
  "not covered" (`lit-001-en`, `lit-007-en`, `lit-023-en`). Out of scope: 27 of 30 got no written answer (16
  "out of scope", 11 "not covered"), and the same three as in the first run got an answer marked as part
  (`oos-009-en`, `una-001-en`, `una-008-es`). No answer was marked as written in another language than its
  question.
- **Cost.** The second check reads 3,901 tokens on average and writes 868, its thinking included: 0.00082 USD
  on average and 0.00065 at the median, where the writing call is 0.00103 and 0.00092. Its longest reply was
  2,815 tokens of the 4,500 it may use. A question costs 0.00188 USD on average, 0.00162 at the median, 0.00345
  at the 95th percentile and 0.0053 at most, against 0.00122, 0.00111, 0.00175 and 0.0023 in the first run. The
  run of 151 questions cost 0.28 USD of the answer model.
- **Waits**, on the development machine: the second check takes 3.14 s at the median and 10.82 s at the 95th
  percentile, after a writing call of 2.41 s and 7.07 s. The checked answer is on the page after 7.59 s at the
  median and 18.85 s at the 95th percentile (5.29 s and 9.91 s in the first run); the evidence after 2.83 s,
  as before. Nothing of the answer is shown before the second check ends. Through the public service this
  version has not been measured.

**What this section does not show.** One run, one judge, the development questions, and a check fitted on
them. The judge and the check read the same sentences beside the same sources, and the check was chosen by how
well it agreed with that judge: the 92 in 100 says the two agree more often, not that a person would find 92
in 100 of the sentences stated. 33 shown sentences were still marked as stated only in part. What a reader
loses when a sentence is removed was not asked of a person, and neither was whether a shorter answer with
fewer faulted sentences serves better than a longer one. The same check by another model, or by a second call
of this one, was not tried. The web part is not read by this check.

## Two writers: an OpenAI model first

After version 1.2.0 the call that writes the answer can be given to a model of another provider, with Claude
Haiku 5.5 behind it: `gpt-6.1-terra`, through OpenAI's Responses API, held to the same JSON schema and given
the same instructions and sources. Nothing else moved: the search, query rewriting, both checks and the web
part are version 1.2.0's, and the second check was not fitted again. Two runs were made of it, each once and
each against a rule fixed before it. This part reports the first as it was written, beside version 1.2.0's run
as served ([above](#the-second-check-does-a-quote-state-its-sentence)): the first writer had the same
instructions as Claude Haiku 5.5, passed its rule, and answered in a few sentences, far fewer words than the
instructions ask for. That is not what is served. The part ends with
[the second run](#the-second-run-the-first-writer-told-what-to-give), in which the first writer has a
paragraph of its own on what to give, a higher reasoning effort and a minute to write; every number of the
first run stands beside it there.

Both runs are `gpt-6.1-terra`'s. The hosted demo's first writer is another model, `gpt-6.2-sol` at reasoning
effort `low`, chosen by reading and measured in no run:
[the part's last section](#the-hosted-demos-first-writer-chosen-by-reading-not-measured).

### Read this first (the first run)

- **One run.** The 151 questions and the ten follow-ups, once, on 4 December 2026 (16:46 to 17:14 UTC), on a
  development machine against the hosted stores, the web setting and the short vector on, and
  `ASK_SHOWN_CHARS=3500` so that the judge read what the writer read, as in the runs before. It was not
  repeated, and no setting was changed after it. Its file is `eval/outcomes/answers_v12-first.json`: counts
  and marks, no answer, no quote and no passage.
- **The judge is the same** (`gpt-6.1-sol`, high effort, through the Codex CLI), with the same two prompts and
  the same reference answers. No person has checked a mark. **The judge and the first writer are now models
  of one provider.** A judge may mark writing of its own family more kindly than another's; that was not
  tested, and no second judge read this run.
- **The comparison beside it is one run of version 1.2.0** (`answers_v12-stated.json`, the same day, Claude
  Haiku 5.5 writing). The two runs differ by the writer and by nothing else in the code path of an answer;
  each is one run, and one run cannot tell a difference of one or two questions from the spread between runs.
- **No answer fell to the second writer in the run.** The first writer wrote all 161. What happens when it
  cannot write is covered by tests with a made-up provider, not by this run.
- **These are the development questions.** The sealed set was not run, and through the public service this
  was not measured.

### Six questions before the run

To choose the first writer's reasoning effort and the room for its reasoning, six questions were asked once
each before the run: five longer questions kept outside this repository and one catalogue question of the
test set. Four at effort `low` and two at `medium`, with a timeout of 60 s and 8,000 tokens of room for the
look only, so that a slow or long reply would be seen whole. No judge read them; the table holds counts.

| Question | Effort | Writing call | Tokens in / out (of them reasoning) | Units written / removed by the checks | Words shown | Cost of the question |
|---|---|---|---|---|---|---|
| long 1 | `low` | 10.4 s | 4,368 / 662 (40) | 6 / 0 | 151 | 0.0090 USD |
| long 3 | `low` | 7.7 s | 4,293 / 364 (122) | 2 / 0 | 44 | 0.0067 USD |
| long 5 | `low` | 8.4 s | 3,997 / 476 (99) | 4 / 1 | 53 | 0.0073 USD |
| catalogue | `low` | 2.5 s | 3,502 / 84 (0) | 1 / 0 | 13 | 0.0043 USD |
| long 2 | `medium` | 31.7 s | 5,096 / 1,697 (635) | 10 / 0 | 198 | 0.0153 USD |
| long 4 | `medium` | 27.6 s | 4,446 / 1,429 (832) | 4 / 0 | 82 | 0.0129 USD |

The way of choosing was written down before they were asked: `low`, the effort Claude Haiku 5.5 writes at and
the cheaper, unless a reply at `low` was cut or late, or `medium` lost clearly fewer units to the checks while
staying inside the 30 seconds the first writer is allowed. At `medium` one of the two writing calls took 31.7
s, past that limit, and the other 27.6 s; at `low` none took more than 10.4 s, and one unit of twelve was
removed. So **`low`**. The room for the reasoning is 2,000 tokens beside the reply's 3,000: at `low` the most
reasoning seen was 122 tokens. Two or three questions for each effort, and different questions, are a weak
ground for the choice: they say what `medium` costs in time, not whether its answers are better. The six
questions cost 0.06 USD.

### The rule, fixed before the run

Serve the OpenAI model first only if all three hold:

| | The rule | The run | Version 1.2.0 |
|---|---|---|---|
| Shown sentences the judge marks as stated by their sources | at least 88 in 100 | 262 of 266 (98.5 in 100) | 404 of 437 (92 in 100) |
| Catalogue answers correct | at least 74 of 80 | 80 | 78 |
| Literature answers in full | at least 11 of 41 | 16 | 11 |

All three hold.

### The run beside version 1.2.0

| | `gpt-6.1-terra` writes (this run) | Claude Haiku 5.5 writes (version 1.2.0) |
|---|---|---|
| Catalogue (80): states the catalogue's value | 80 | 78 |
| Catalogue: gives what the question asks (second pass) | 79 | 77 |
| Catalogue: every sentence stated by its sources | 79 | 65 |
| Literature (41): agrees in full / in part / not, with the reference | 16 / 23 / 0, and 2 with no written answer | 11 / 26 / 1, and 3 |
| Literature: gives what the question asks (second pass) | 21 | 18 |
| Literature: every sentence stated by its sources | 36 | 24 |
| Shown sentences the judge marked supported / partly / not | 262 / 4 / 0 of 266 | 404 / 33 / 0 of 437 |
| Quotes that did not hold (every row) | 0 of 435 | 6 of 712 |
| Units removed by the check of the quotes (every row) | 0 of 281 | 7 of 580 |
| Units removed by the second check (every row) | 6 of 281 (2.1 in 100) | 106 of 573 (18.5 in 100) |
| Words of a shown answer, median: catalogue / literature | 12 / 90 | 48 / 127.5 |
| Shown sentences an answer: catalogue / literature | 1.1 / 4.5 | 2.4 / 6 |
| Out of scope (30): no written answer | 30 | 27 |
| Follow-ups (10): the first question's issue first / in the first three | 9 / 10 | 9 / 10 |
| Answers the second writer wrote (every row) | 0 of 161 | does not apply |
| Cost of a question, USD: median / mean / maximum | 0.00497 / 0.00572 / 0.01378 | 0.00162 / 0.00188 / 0.00528 |
| Wait for the evidence: median / 95th percentile | 2.83 s / 3.84 s | 2.83 s / 3.38 s |
| Wait for the answer: median / 95th percentile | 6.97 s / 21.73 s | 7.59 s / 18.85 s |
| The writing call: median / 95th percentile | 2.84 s / 13.06 s | 2.41 s / 7.07 s |
| The writing call's tokens, mean: in / out | 4,055 / 216, of them 20 of reasoning | 7,383 / 592, thinking counted in |

By language, this run: catalogue correct 40 of 40 in English and 40 of 40 in Spanish; literature in full 6 of
22 in English and 10 of 19 in Spanish; every sentence stated, 40 and 39 of 40 catalogue answers, 19 of 22 and
17 of 19 literature answers.

**What the run shows.**

- **More answers agree with their reference, in both parts.** Every catalogue answer states the catalogue's
  value (80; 78 before) and 16 literature answers agree in full with their reference (11 before). Question by
  question in the literature: 10 were in full in both runs, 6 went from in part to in full and 1 from in full
  to in part; 2 that had ended "not covered" now have an answer, in part; 1 lost its only sentences to the
  second check and has none. On the second pass 21 give what the question asks (18 before); in the catalogue
  79, and one answer the first pass marked as correct was marked there as not giving it (`cat-022-es`).
- **Almost nothing was removed.** Every one of the 435 quotes was found in its source, none by the tolerance
  (6 of 712 did not hold before). The second check read 281 units in 128 answers and removed 6, each stated
  only in part by its quotes and one of them about another thing: one unit in each of six literature answers
  (`lit-007-es`, `lit-009-en`, `lit-010-es`, `lit-014-en`, `lit-019-en`, `lit-029-es`). `lit-007-es` was left
  with no sentence, so that question shows the evidence alone. Of the 266 shown sentences the judge read, it
  marked 262 as stated by their sources and 4 as stated in part (`cat-008-es` holds the one catalogue
  sentence).
- **The answers are much shorter.** A catalogue answer shows 12 words at the median (5 to 40) and 1.1
  sentences, where it showed 48 words and 2.4; a literature answer 90 words (12 to 242) and 4.5 sentences,
  where it showed 127.5 and 6. 34 of the 39 written literature answers are under the 150 words the
  instructions ask for when the sources hold that much (23 of 38 before). The run wrote 281 units where
  version 1.2.0 wrote 580. A short answer has fewer sentences that can be faulted, so "every sentence stated"
  and the share of shown sentences marked as stated favour it; the marks against the reference and "gives
  what the question asks" do not, and they rose too.
- **How the questions ended.** Every catalogue question got a written answer, each marked by the writer as
  covering the whole question (57 of 80 before). Literature: 39 written (31 marked as covering all, 8 part),
  `lit-001-en` "not covered" as before, `lit-007-es` with no sentence left. Out of scope: none of the 30 got
  a written answer (20 "out of scope", 10 "not covered"); before, three did. Two of the ten follow-ups ended
  "not covered". No answer was marked as written in another language than its question, and none carried a
  ticket for a web search.
- **The first writer wrote every answer.** 161 calls, none failed, cut, late or refused; the longest reply
  was 1,307 output tokens of the 5,000 it may use, and the slowest calls are inside its 30 seconds (13.06 s
  at the 95th percentile). It reasons little at `low`: 20 tokens on average, none in 90 of the 151 first
  questions, 177 at most.
- **Cost: three times version 1.2.0's.** A question costs 0.00572 USD on average, 0.00497 at the median,
  0.00983 at the 95th percentile and 0.0138 at most (0.00188, 0.00162, 0.00345 and 0.0053 before). The
  writing call is 0.00513 USD on average (0.00103 before): its model's price is ten times Claude Haiku
  5.5's for a token (1 USD a million tokens in and 5 out, read on the provider's page on 4 December 2026),
  and its shorter replies take part of that back. The second check costs less than before, 0.00051 USD on
  average against 0.00082, because it reads fewer units. Nothing was read from or written to a prompt
  cache. The run cost 0.92 USD: 0.82 USD at OpenAI for the writing and 0.09 USD of Claude Haiku 5.5. Each
  provider counts tokens its own way; the two columns of token counts are not the same unit.
- **Waits**, on the development machine: the checked answer is on the page after 6.97 s at the median and
  21.73 s at the 95th percentile (7.59 s and 18.85 s before). The writing call is slower (2.84 s and 13.06 s
  against 2.41 s and 7.07 s) and the second check faster (1.56 s and 6.07 s against 3.14 s and 10.82 s). The
  evidence comes as before, after 2.83 s.

**What this section does not show.** One run, one judge, the development questions, and a judge of the first
writer's own provider. Whether a reader is better served by 12 words than by 48 for a catalogue question, or
by 90 than by 127 for a literature one, was not asked of a person; the instructions ask for more words than
the first writer gave, and they were not changed for it. The second check, fitted on Claude Haiku 5.5's
answers, found 6 units of 281 to remove; the run does not say whether it misses more of this writer's faults
than of the other's, only that the judge marked 4 of the 266 shown sentences as stated in part. Effort
`medium` was seen on two questions and never judged. The second writer wrote nothing in the run: its path
after a failure of the first (a refused key, no credit, a rate limit, an error, a timeout, a cut, refused or
unfit reply, the day's count) is tested with a made-up provider, and of the real one only the body of a
refused key was read. The first writer's day count, 50 answers by default, was raised for the run and its
value was not measured against any traffic. The web part is Claude Haiku 5.5's, unchanged, and was not
measured again.

### The second run: the first writer told what to give

The first run passed its rule with answers of 12 and 90 words at the median, where the instructions ask for
150 to 350 words when the sources hold that much: 34 of its 39 literature answers were under 150. It was not
served. Three things were changed for the first writer, together, and nothing else:

- **A paragraph of its own in the instructions** (`answer_format.FIRST_INSTRUCTIONS`). The paragraph on
  length, which names a number of words, is replaced by one on what to give: every fact in the sources that
  bears on the question; for a broad question a summary and two to four sections; for a question that asks
  one fact, that fact first and then what the same card or passages say that bears on it; a list or a table
  where the sources enumerate; and what padding is (a sentence that repeats the question, announces or sums
  up, a fact said twice, a section with nothing of its own). Every other paragraph, the rules on sources
  among them, is the same words for both writers. Claude Haiku 5.5's instructions are unchanged.
- **The provider's setting for how much a model writes** (`text.verbosity` of OpenAI's Responses API), set
  to `high`; the API's default is `medium`. It was set before the look below and was not compared with
  another value.
- **The reasoning effort**, chosen in the look below, and with it the time: the writing call is allowed 60
  seconds where it had 30, with 8,000 tokens for its reply and its reasoning where it had 5,000. Claude
  Haiku 5.5 behind it is still left at least 25 seconds, and the second check has its 20: the backend waits
  up to 110 seconds for an answer where it waited 80, and the page 120. The evidence is on the page
  meanwhile.

Both checks are as they were, and the second check was not fitted again.

**The look before the run.** The six questions of the first look (five longer questions kept outside this
repository and one catalogue question of the test set) were asked once at each of `low`, `medium` and
`high`, with the new paragraph and the setting above, as served, with no judge. A cell holds the writing
call's seconds, the units kept after both checks of the units written, and the words shown.

| Question | `low` | `medium` | `high` |
|---|---|---|---|
| long 1 | 19.6 s; 9 of 9; 252 words | 26.7 s; 9 of 10; 272 words | not written in 60 s |
| long 2 | 30.8 s; 14 of 14; 331 words | 38.1 s; 14 of 14; 354 words | not written in 60 s |
| long 3 | 12.2 s; 3 of 3; 77 words | 26.5 s; 5 of 5; 99 words | 48.9 s; 6 of 6; 108 words |
| long 4 | 10.3 s; 1 of 1; 11 words | 25.6 s; 3 of 3; 48 words | not written in 60 s |
| long 5 | 5.1 s; "not covered" | 21.9 s; 8 of 8; 118 words | 55.1 s; "not covered" |
| catalogue | 4.6 s; 3 of 3; 54 words | 8.6 s; 4 of 4; 58 words | 10.7 s; 4 of 4; 64 words |
| Units kept, the six | 30 | 43 | three not written |
| Most reasoning in a reply, tokens | 249 | 1,294 | 2,542 |
| Cost of the six questions | 0.058 USD | 0.091 USD | 0.053 USD and three calls that returned no count |

The way of choosing was fixed before the look: the highest effort whose six answers all end inside the time
allowed and keep more units after both checks than the effort below it; when two keep the same, the lower.
At `high` three of the six were not written in 60 seconds, and Claude Haiku 5.5 wrote those. At `medium` all
six were (38.1 s at most) and kept 43 units, against 30 at `low`. So **`medium`**. The room for tokens came
from the same look: the longest reply at `medium` was 2,931 tokens with its reasoning, written at about 75
tokens a second, so the 60 seconds end before 8,000 tokens do and a reply is late before it is cut. The
instructions were not changed after the look, so there was no second round. This is a weak ground too: one
question each, no judge, and units kept count how much is said, not whether it is right. Eight of the
thirteen units between `low` and `medium` come from one question that `low` and `high` ended "not covered"
and `medium` answered.

**The rule, fixed before the run.** Deliver the first writer only if all five hold:

| | The rule | The second run | The first run | Version 1.2.0 |
|---|---|---|---|---|
| Shown sentences the judge marks as stated by their sources | at least 88 in 100 | 662 of 675 (98.1 in 100) | 262 of 266 (98.5) | 404 of 437 (92.4) |
| Catalogue answers correct | at least 74 of 80 | 80 | 80 | 78 |
| Literature answers in full | at least 14 of 41 | 16 | 16 | 11 |
| Literature answers: words shown at the median | at least 150 | 179 | 90 | 127.5 |
| Answers sent to Claude Haiku 5.5 because the first writer was late or cut | at most 5 in 100 | 0 of 161 | 0 of 161 | does not apply |

All five hold.

**The run.** The 151 questions and the ten follow-ups, once, on 4 December 2026 (18:06 to 19:02 UTC), on the
same development machine against the hosted stores, the web setting and the short vector on, and
`ASK_SHOWN_CHARS=3500`, as in the runs before, and the day's counts raised; every setting of the first writer
at its default, as it would be served. The
same judge, prompts and reference answers; no person has checked a mark; the judge is a model of the first
writer's provider. It was not repeated and nothing was changed after it. Its file is
`eval/outcomes/answers_v12-full.json`: counts and marks, no answer, no quote and no passage.

| | The second run: `gpt-6.1-terra`, told what to give | The first run: `gpt-6.1-terra`, the same instructions | Version 1.2.0: Claude Haiku 5.5 |
|---|---|---|---|
| Catalogue (80): states the catalogue's value | 80 | 80 | 78 |
| Catalogue: gives what the question asks (second pass) | 79 | 79 | 77 |
| Catalogue: every sentence stated by its sources | 75 | 79 | 65 |
| Literature (41): agrees in full / in part / not, with the reference; no written answer | 16 / 24 / 0; 1 | 16 / 23 / 0; 2 | 11 / 26 / 1; 3 |
| Literature: gives what the question asks (second pass) | 22 | 21 | 18 |
| Literature: every sentence stated by its sources | 35 | 36 | 24 |
| Shown sentences the judge marked stated / in part / not | 662 / 13 / 0 of 675 | 262 / 4 / 0 of 266 | 404 / 33 / 0 of 437 |
| Quotes that did not hold (every row) | 0 of 1,248 | 0 of 435 | 6 of 712 |
| Units removed by the check of the quotes (every row) | 0 of 732 | 0 of 281 | 7 of 580 |
| Units removed by the second check (every row) | 18 of 732 (2.5 in 100) | 6 of 281 (2.1 in 100) | 106 of 573 (18.5 in 100) |
| Words of a shown answer, median: catalogue / literature | 54 / 179 | 12 / 90 | 48 / 127.5 |
| Shown sentences an answer, mean: catalogue / literature | 3.8 / 9.3 | 1.1 / 4.5 | 2.4 / 6.1 |
| Literature answers of under 150 / 150 to 350 / over 350 words | 14 / 22 / 4 of 40 | 34 / 5 / 0 of 39 | 23 / 14 / 1 of 38 |
| Answers with a list or a table: catalogue / literature | 20 of 80 / 19 of 40 | 1 of 80 / 11 of 39 | 4 of 80 / 20 of 38 |
| Answers with two to four sections: catalogue / literature | 2 of 80 / 31 of 40 | 0 of 80 / 13 of 39 | 7 of 80 / 22 of 38 |
| Answers that say they cover all of the question / part: catalogue | 80 / 0 | 80 / 0 | 57 / 23 |
| Answers that say they cover all of the question / part: literature | 32 / 8 | 31 / 8 | 5 / 33 |
| Out of scope (30): no written answer | 30 | 30 | 27 |
| Follow-ups (10): the first question's issue first / in the first three | 9 / 10 | 9 / 10 | 9 / 10 |
| Answers the second writer wrote (every row) | 0 of 161 | 0 of 161 | does not apply |
| Cost of a question, USD: median / mean / maximum | 0.00878 / 0.01000 / 0.03469 | 0.00497 / 0.00572 / 0.01378 | 0.00162 / 0.00188 / 0.00528 |
| Wait for the evidence: median / 95th percentile | 2.92 s / 3.84 s | 2.83 s / 3.84 s | 2.83 s / 3.38 s |
| Wait for the answer: median / 95th percentile | 16.62 s / 42.96 s | 6.97 s / 21.73 s | 7.59 s / 18.85 s |
| The writing call: median / 95th percentile / longest | 10.54 s / 29.68 s / 55.4 s | 2.84 s / 13.06 s / 17.3 s | 2.41 s / 7.07 s / 12.6 s |
| The writing call's tokens, mean: in / out | 4,342 / 930, of them 303 of reasoning | 4,055 / 216, of them 20 of reasoning | 7,383 / 592, thinking counted in |
| The second check: median / 95th percentile; mean cost | 3.61 s / 9.92 s; 0.00104 USD | 1.56 s / 6.07 s; 0.00051 USD | 3.14 s / 10.82 s; 0.00082 USD |

By language, the second run: catalogue correct 40 of 40 in English and 40 of 40 in Spanish; literature in full
5 of 22 in English and 11 of 19 in Spanish; every sentence stated, 38 and 37 of 40 catalogue answers, 18 of 22
and 17 of 19 literature answers.

**What the second run shows.**

- **The answers are fuller, and have the form the instructions ask for.** A literature answer shows 179
  words at the median (32 to 568) and 9.3 sentences on average: 22 of the 40 written have 150 to 350 words,
  14 have fewer and 4 have more (394, 460, 503 and 568), which is past the 350 the instructions name. 31 of
  the 40 have two to four sections and 19 hold a list or a table (14 a list, 10 a table). A catalogue
  question asks for one fact: its answer shows 54 words at the median (25 to 142) and 3.8 sentences, the
  fact and what its card says beside it; 20 of 80 hold a list or a table, and 2 have more than one section.
  The run wrote 732 units, where the first run wrote 281 and version 1.2.0 wrote 580.
- **They do not agree more often with their references than the short ones did.** Catalogue: 80 state the
  catalogue's value in both runs. Literature: 16 in full in both; question by question, 15 were in full in
  both, 1 went from in part to in full and 1 from in full to in part, and the answer the second check had
  emptied in the first run (`lit-007-es`) is now in part. On the second pass 22 give what the question asks
  (21 in the first run); in the catalogue 79, the same answer marked as not giving it in both runs
  (`cat-022-es`). The reference answers are short, so an answer that says more of what the sources hold is
  not marked higher for it.
- **What the fuller answers cost in sentences stated by their sources.** The judge read the 675 shown
  sentences of the catalogue and literature answers and marked 662 as stated by the sources they cite and 13 as stated in part, none as not stated: 98.1 in
  100, where the short answers had 98.5 (4 of 266 in part). The 13 are in ten answers: one in each of five
  catalogue answers (`cat-004-en`, `cat-014-en`, `cat-014-es`, `cat-034-es`, `cat-039-es`), and eight in five
  literature answers (`lit-008-en` three, `lit-026-es` two, `lit-012-en`, `lit-019-en`, `lit-033-es` one
  each). So 75 catalogue answers have every sentence stated, where 79 had, and 35 literature answers, where
  36 had; version 1.2.0 had 65 and 24. Every one of the 1,248 quotes was found in its source. The second
  check read 732 units and removed 18 (2.5 in 100; 2.1 in the first run), each stated only in part by its
  quotes and one of them about another thing: 2 in catalogue answers, 14 in twelve literature answers, 2 in
  follow-ups, 16 answers in all. No answer was left with no sentence, and the second check's call failed
  in none.
- **What they cost in time.** The writing call takes 10.54 s at the median and 29.68 s at the 95th
  percentile, where the short answers took 2.84 s and 13.06 s; 8 of the 151 took more than 30 seconds, 2
  more than 45, and the longest 55.4 of the 60 it is allowed. The second check reads more units and takes
  3.61 s and 9.92 s (1.56 s and 6.07 s). The checked answer is on the page after 16.62 s at the median and
  42.96 s at the 95th percentile, of the 151 questions, on the development machine, where the short answers
  came after 6.97 s and 21.73 s and version 1.2.0's after 7.59 s and 18.85 s. The evidence comes as before,
  after 2.92 s; the query rewriting takes 1.04 s at the median, before the search, and costs 0.00018 USD.
  Through the public service, version 1.0 showed the evidence after 1.04 s at the median (the run `hosted-y`,
  [above](#as-served-two-runs-of-the-whole-set-with-the-web-setting-on)); this version has not been measured
  there.
- **What they cost in money.** A question costs 0.0100 USD on average, 0.00878 at the median, 0.0192 at the
  95th percentile and 0.0347 at most (0.01918 and 0.03469 before rounding): 1.75 times the first run's 0.00572 and 5.3 times version 1.2.0's
  0.00188. The writing call is 0.00899 USD on average (0.00513; 0.00103) and 0.00788 at the median: 930 output tokens on average
  where there were 216, of them 303 of reasoning where there were 20 (253 at the median, 898 at most). The
  second check is 0.00104 USD on average (0.00051; 0.00082) and 0.00081 at the median. Nothing was read from or written to a prompt
  cache. The run cost 1.60 USD: 1.44 USD at OpenAI for the writing and 0.16 USD of Claude Haiku 5.5. The
  look before it cost 0.20 USD in the counts its calls returned; the three calls that were not written in
  60 seconds returned none, and a late call can still be billed.
- **The first writer wrote every answer.** 161 calls, none failed, cut, late or refused. The longest reply
  was 4,941 tokens of the 8,000 it may use. So no answer went to the second writer, for any reason, and the
  rule's line on late or cut answers holds with none. The longest call was 4.6 seconds from the limit.
- **How the questions ended.** Every catalogue question got a written answer, each marked by the writer as
  covering the whole question. Literature: 40 written (32 marked as covering all, 8 part), `lit-001-en`
  "not covered" as in every run. Out of scope: none of the 30 got a written answer (20 "out of scope", 10
  "not covered"). One of the ten follow-ups ended "not covered" (`thr-009-es`). The query rewriting call
  was late for one question (`lit-008-en`, 5 seconds), which was then searched as written, in one
  language. No answer was marked as written in another language than its question, and none carried a
  ticket for a web search.

**What the second run does not show.** One run, one judge of the first writer's own provider, the development
questions. Nobody read the answers: that an answer of 179 words serves a reader better than one of 90, or a
catalogue answer of 54 words better than one of 12, was not asked of a person, and the marks against the
references did not move with the length. Three things changed together (the paragraph, the provider's
setting, the effort), so the run does not say what each of them did; the setting was never compared with
its default, and `medium` was chosen on six questions by how many units the checks kept. The paragraph
names 350 words and four answers passed it. The second check, fitted on Claude Haiku 5.5's answers, removed
18 units of 732 and the judge still marked 13 shown sentences as stated in part; the run does not say how
many it should have removed. The second writer wrote nothing in either run: its path is tested with a
made-up provider, and was seen with the real one only in the look, where it wrote three answers after a
first writer that was late. The slowest reply took 55.4 seconds: on a slower day at the provider the longest
answers would be late and Claude Haiku 5.5 would write them, shorter. The waits were measured on a
development machine; a wait of up to 110 seconds between the evidence and the answer was not tried on the
host. The sealed set was not run, and through the public service this was not measured. A web page
changes from one day to the next and no person has checked it, and no reference answer was written with the
web in mind; this run was made without the web.

### The hosted demo's first writer: chosen by reading, not measured

The hosted demo's first writer is `gpt-6.2-sol` at reasoning effort `low`: two settings on the host
(`PREMIUM_MODEL` and `PREMIUM_EFFORT`), set on 4 December 2026; the code holds no first writer's id. It was chosen
by reading: three writers answered nine questions once each, no judge. It was not measured on the 151
questions: every number of the written answers in the results tables, here and in the README, is
`gpt-6.1-terra`'s run. Both checks
read every answer, whoever writes it.

**The side-by-side.** The code of the second run, as served, on a development machine against the hosted
stores, on 4 December 2026. Between writers only the model and its reasoning effort changed: the first
writer's paragraph, the provider's setting for longer replies, the 60 seconds and both checks were the same
for the three. Nine questions: the five longer questions kept outside this repository, and two literature
and two catalogue questions of the test set (`lit-002-en`, `lit-004-es`, `cat-001-en`, `cat-003-es`). Each
writer answered each question once. `gpt-6.1-terra`'s answers to the four test questions are the second
run's own; its other five were asked that day. The answers were then read side by side. What was counted:

| | `gpt-6-luna`, effort `medium` | `gpt-6.1-terra`, effort `medium` | `gpt-6.2-sol`, effort `low` |
|---|---|---|---|
| Answers it wrote, of nine | 9 | 9 | 9 |
| Late or cut, and written by Claude Haiku 5.5 | 0 | 0 | 0 |
| Words shown, the nine answers together | 996 | 1,124 | 1,298 |
| Units kept after both checks, of those written | 37 of 44 | 52 of 53 | 50 of 52 |
| Answers with a list (none has a table) | 1 | 2 | 4 |
| The writing call: median, longest | 12.6 s, 20.3 s | 20.3 s, 33.3 s | 9.4 s, 19.6 s |
| The answer on the page: median, longest | 20.2 s, 33.1 s | 28.7 s, 46.0 s | 18.8 s, 33.0 s |
| Cost of a question, mean of the nine (model calls only) | 0.0028 USD | 0.0129 USD | 0.0202 USD |

The first check removed no unit of any writer; the second removed 7, 1 and 2. A cost counts the first
writer's call at its own price (USD per million tokens in and out, read on each model's page that day: 0.10
and 0.50, 1.00 and 5.00, 2.00 and 10.00) and Claude Haiku 5.5's calls, the query rewriting and the second
check. At `low`, `gpt-6.2-sol`'s replies reported no reasoning tokens.

**Its limits.** One answer a question: a writer gives another answer the next time it is asked. No judge:
nothing here says which writer's sentences are stated by their sources, or which answers agree with a
reference. Nobody compared the answers with their sources: they were read as a reader reads them, and the
choice rests on that reading. Nine questions, five of them long, are not the test set, so a mean of the nine
is above a usual question's. The second check was fitted on Claude Haiku 5.5's answers and was fitted again
for none of the three. The answers are not published, and no outcome file holds these counts.

**What a question costs with it: an estimate.** About 0.016 USD for a question of the test set's mix, where
`gpt-6.1-terra`'s run measured 0.0100. The estimate takes the mean writing call of that run (4,342 tokens in,
930 out), scales the tokens out by what the two writers wrote on the nine questions (8,210 output tokens
against 12,629), prices them at `gpt-6.2-sol`'s price and adds Claude Haiku 5.5's part of a question (about
0.001 USD). No run measured it.

**A look through the public service: a look, not a measurement.** On 4 December 2026, with the two settings
on the host, five questions were asked once each by the eval's way in: two catalogue questions of the test
set, two of the longer questions, one out of scope. `gpt-6.2-sol` wrote the four answers; of the question
out of scope it said so, and no answer was written. No answer went to Claude Haiku 5.5. The checks removed no
unit of the 23 written. The evidence was on the page after 2.6 to 5.3 s; the checked answer after 10.1 and
10.0 s for the catalogue questions and 27.6 and 34.8 s for the long ones (251 and 286 words), the writing
call taking 4.2 to 20.4 s. The host cut no wait; a wait near the 110 seconds the backend allows was not
seen, and stays untried there.

## The web inside the answer

After version 1.3.0 the web moved inside the answer. Until then one search was made after the answer, for a
question the sources covered in part or not at all, and its short part stood in a block of its own
([above](#a-web-part-three-markers-and-a-trial-with-real-searches)). Now every question that the rewriting
step does not call out of scope is searched once, beside the two stores; the pages kept go to the writer as
sources W1, W2…, after the cards and the passages; and both checks read a sentence that cites a web page as
they read any other ([backend/README.md](backend/README.md#the-web-inside-the-answer-ask_web-on-when-a-search-key-is-set)).

### Read this first

- **One run, and Claude Haiku 5.5 wrote it.** The 151 questions and the ten follow-ups, once, on 4 December
  2026 (22:33 to 23:07 UTC), on a development machine against the hosted stores, the web as served (the
  first search key, advanced searches), the short vector on, and `ASK_SHOWN_CHARS=3500` so that the judge
  read what the writer read, as in the runs before. No first writer was set: the OpenAI model that writes
  first on the hosted demo was not measured with the web. The run was not repeated, and no setting was
  changed after it. Its file is `eval/outcomes/answers_v13-web.json`: counts and marks, no answer, no quote,
  no passage, and of the web no query, no page, no site and no address.
- **The judge is the same** (`gpt-6.1-sol`, high effort, through the Codex CLI), with the same two prompts and
  the same reference answers. Of a web page it was given the text the writer was given. No person has
  checked a mark.
- **The reference answers know nothing of the web.** They were written from pages of the literature. A fact
  that only a web page holds cannot make a literature answer agree more with its reference, and can make it
  agree less; "in full" below is agreement with those references.
- **A web page was judged against the text read that day.** The pages change, a search made again returns
  other pages, and no person has checked one. A mark of "supported" says that the page's text states the
  sentence, not that the page is right.
- **The comparison beside it is one run of version 1.2.0** (`answers_v12-stated.json`, the same day, Claude
  Haiku 5.5 writing, no search made). Between the two runs lie the web and one more field of the rewriting
  call; each is one run, and one run cannot tell a difference of one or two questions from the spread between
  runs.
- **Three of the five rules hold at their line or one step above it** (below). The run passes; it does not
  show that the web made the answers better.
- **These are the development questions.** The sealed set was not run, and through the public service this
  was not measured.
- **Changed after this run, and not measured again on these questions** (5 December 2026). What the writer
  and the second check are given of a web page: no longer its title; the writer's instructions for a message
  with a web page have one more paragraph (only a page's text is evidence, and a page is not dated by the
  question); and the check of the quotes removes a sentence that cites a web page and states a year or a date
  found in none of the sources it cites. Which sites are read: the file of sites grew from 25 to 57, and one
  site then moved from the specialist tier to the market tier, which is not read. The numbers of this
  section are those of the run, made before these changes ([why they were made](#the-four-changes-between-the-two-runs)).

### The rule, fixed before the run

Deliver the web inside the answer only if all five hold:

| | The rule | The run | Version 1.2.0 |
|---|---|---|---|
| Shown sentences the judge marks as stated by their sources | at least 88 in 100 | 382 of 429 (89.0 in 100) | 404 of 437 (92 in 100) |
| Catalogue answers correct | at least 74 of 80 | 78 | 78 |
| Literature answers in full | at least 10 of 41 | 10 | 11 |
| Out of scope: no written answer | at least 27 of 30 | 27 | 27 |
| Shown sentences that cite a web page, marked as stated by their sources | at least 85 in 100 | 20 of 23 (87.0 in 100) | does not apply |

All five hold. The third and the fourth are at their line, and the fifth is 23 sentences: one sentence more
marked "in part" would have failed it.

### The run beside version 1.2.0

| | The web inside the answer (this run) | Version 1.2.0, no search |
|---|---|---|
| Catalogue (80): states the catalogue's value | 78 | 78 |
| Catalogue: gives what the question asks (second pass) | 78 | 77 |
| Catalogue: every sentence stated by its sources | 64 | 65 |
| Catalogue: written answers that say they cover all of the question / part | 55 / 24 | 57 / 23 |
| Literature (41): agrees in full / in part / not, with the reference | 10 / 30 / 1, and none with no written answer | 11 / 26 / 1, and 3 |
| Literature: gives what the question asks (second pass) | 16 | 18 |
| Literature: every sentence stated by its sources | 19 | 24 |
| Literature: written answers that say they cover all of the question / part | 4 / 37 | 5 / 33 |
| Shown sentences the judge marked supported / partly / not | 382 / 47 / 0 of 429 | 404 / 33 / 0 of 437 |
| Quotes that did not hold (every row) | 2 of 731 | 6 of 712 |
| Units removed by the check of the quotes (every row) | 2 of 585 | 7 of 580 |
| Units removed by the second check (every row) | 117 of 583 (20.1 in 100) | 106 of 573 (18.5 in 100) |
| Words of a shown answer, median: catalogue / literature | 47 / 125 | 48 / 127.5 |
| Out of scope (30): no written answer | 27 | 27 |
| Follow-ups (10): the first question's issue first / in the first three | 9 / 10 | 9 / 10 |
| Cost of a question, model calls only, USD: median / mean / maximum | 0.00195 / 0.00213 / 0.00465 | 0.00162 / 0.00188 / 0.00528 |
| Wait for the evidence: median / 95th percentile | 2.81 s / 3.45 s | 2.83 s / 3.38 s |
| Wait for the answer: median / 95th percentile | 10.95 s / 20.97 s | 7.59 s / 18.85 s |
| The writing call: median / 95th percentile | 2.53 s / 6.54 s | 2.41 s / 7.07 s |
| The writing call's tokens, mean: in / out | 9,135 / 579, thinking counted in | 7,383 / 592, thinking counted in |

By language, this run: catalogue correct 39 of 40 in English and 39 of 40 in Spanish; literature in full 4 of
22 in English and 6 of 19 in Spanish.

### What the web did

All counts are of the 161 rows of the run (the 151 questions and the ten follow-ups) unless a line says
otherwise.

| | |
|---|---|
| Questions searched | 135, each once, all with the first key at depth advanced; none failed and none was late |
| Questions not searched | 26, each called out of scope by the rewriting step: 24 of the 30 questions outside the scope, and one catalogue question and one literature question that are inside it |
| Questions outside the scope that were searched | 6 of 30 |
| Credits used | 270: two a search |
| A search took | 3.57 s at the median, 6.11 s at the 95th percentile, of the 8 s it is waited for |
| Pages returned / given to the writer | 675 / 496 |
| Pages dropped | 100 with no usable address or text, 67 by the gate (no word that matters shared with the question), 12 of a marketplace or an excluded site |
| Searched questions with no page kept | 5 |
| Shown answers that were given a web page / that cite one: catalogue | 74 / 0, of 79 |
| The same: literature | 40 / 14, of 41 |
| The same: out of scope | 0 / 0, of 3 |
| The same: follow-ups | 9 / 1, of 10 |
| Sentences written with a web cite | 46 |
| Of them, removed by the check of the quotes | 0 |
| Of them, removed by the second check | 22 |
| Of them, shown | 24 |
| Shown sentences that cite a web page, as the judge marked them | 20 stated, 3 in part, none not stated, of the 23 in judged answers (the follow-ups are not judged) |
| Notes that say two sources disagree | 7, in 7 answers; 1 of them cites a web page |

### What the run shows, and what it does not

- **The writer keeps to the corpus.** Told that the cards and the passages come first, it cited a web page
  in no catalogue answer and in 14 of the 41 literature answers. A catalogue question asks one fact that the
  card holds.
- **The second check removed about half of what was written from the web**: 22 of 46 sentences, where it
  removed 95 of the 537 others (17.7 in 100). What it left was marked as stated 20 times in 23.
- **Agreement with the references did not rise.** Of the 14 literature answers that cite a web page, 3 agree
  in full with their reference and 11 in part; of the 27 that do not, 7 and 19, and 1 not. Every literature
  question got a written answer, where 3 had none in version 1.2.0's run; the answers in full are 10, where
  they were 11. The references hold what the literature says (above), so this run cannot say whether a
  sentence from the web made an answer more complete.
- **The wait for the answer is longer**: 10.95 s at the median, where it was 7.59 s. The evidence is on the
  page as soon as before (2.81 s). A search took 3.57 s at the median, longer than the stores, so the writer
  waited for it; its call then read more (9,135 tokens in, where it read 7,383), and the second check took
  4.05 s at the median.
- **The scope before the search is a model's judgment.** It kept 24 of 30 questions outside the scope from
  being searched, let 6 through, and kept one catalogue question and one literature question from a search
  they should have had; the literature one was still answered from the corpus.
- **The cost of the model calls** rose from 0.00188 to 0.00213 USD a question at the mean. The search is
  paid apart: two credits a searched question.

### Not in this stage

Pictures from the web; a store of pages that outlives a restart (a page is held for its one answer); a
second search for a question; a deeper mode of search. Marketplaces and price guides are not read. The
first writer of the hosted demo was not measured with the web: five long questions were read with it, in
private, with no judge.

## The deep mode

A second mode of the question page, "Deep research", chosen by the visitor. A model plans 3 to 6 facets of
the question and the web queries; the question and each facet are searched in both stores and the queries on
the web, side by side; the best web pages are opened whole; the cards and the passages of the question's own
search, which are what a quick answer is written from, always go to the writer, and a grader removes among
the other sources the ones that are off the question or repeat another; facets left with nothing are
searched once more; and the writer is given up to 14 sources and told to write at length when they hold that
much. Both checks read the answer as they read any other
([backend/README.md](backend/README.md#the-deep-mode-deep_mode-off-by-default)). It is served when the
backend has `DEEP_MODE=on` and the page was built with `NEXT_PUBLIC_DEEP`; the hosted demo serves it.

### Read this first

- **Two runs of the same twelve questions, and Claude Haiku 5.5 wrote both.** Each question once in each
  run, on 5 December 2026, on a development machine against the hosted stores, the deep mode on, the web as
  served (the first search key), the short vector on, and `ASK_SHOWN_CHARS=3500` so that the judge read what
  the writer read. **The first run** (03:00 to 03:12 UTC, `eval/outcomes/deep_v14-deep.json`) measured the
  deep mode as it was first built. Deep answers were then read in private by a model, not by a person and
  not by the judge, and four changes followed (below). **The second run** (05:18 to 05:30 UTC, `eval/outcomes/deep_v15-deep.json`) measured the deep mode
  with the four changes, as it is served. The same rule was fixed before each. Neither run was repeated, and
  no setting was changed after the second. **The numbers below are the second run's; the first run's stand
  beside them and are always named as the first's.** The files hold counts and marks: no answer, no quote,
  no passage; of the web no query, no page, no site and no address; of a plan no facet's name.
- **A difference between the two runs is not the effect of a change.** Between them the code changed in
  four ways at once, the web searches returned other pages, the plans a model wrote differ, and a model does
  not write the same answer twice. Each run says whether the rule held for the deep mode as it then was.
- **No first writer was set:** an OpenAI model as the deep writer was not measured, in either run.
- **The twelve are not the test set.** Three literature questions of it (`lit-001-en`, `lit-011-en`,
  `lit-030-es`); the five longer questions kept outside this repository (`long-1` to `long-5` in the files);
  and four about issues of 2021 to 2026, which the corpus does not hold (`lack-1` to `lack-4`), also kept
  outside it. Nine of the twelve have no reference answer, so only three have a mark of agreement.
- **Twelve questions are few.** The rule's first two lines count sentences: 105 shown in the second run, 25
  of them citing a web page. Its first line holds by one sentence: 93 of 105 are 88.6 in 100, and 92 would
  have been 87.6. One run of twelve cannot tell a difference of a few sentences from the spread between runs.
- **The judge is the same** (`gpt-6.1-sol`, high effort, through the Codex CLI), with the same two prompts. Of
  a web page it was given the text the writer was given: for a page opened whole, the part nearest the
  question. No person has checked a mark, and a mark of "supported" says that the page's text states the
  sentence, not that the page is right.
- **The quick mode was not run again, and two of the four changes touch it.** Before the first run, what the
  quick mode's writers and checks are told was compared by digest with version 1.4.0's and was equal. That is
  no longer so: a web page now enters the writer's message and the second check's without its title, the
  instructions for a message with a web page have one more paragraph, the check of the quotes has one more
  rule for a sentence that cites a web page, and one site moved to the tier that is not read. All of this
  changed after the quick mode's runs ([the web inside the answer](#the-web-inside-the-answer), 4 December
  2026) and was not measured again on the 151 questions. A message with no web page among its sources is
  given the same texts as before. Earlier, with the first build of the deep mode, the file of sites grew
  from 25 to 57 sites and a response began to show at most 80 characters of a web page's title; neither was
  measured on the quick mode.
- **One working check before each run:** one question of the test set that is not among the twelve, asked
  once in deep mode to see that the path ran from end to end. Numbers only; nothing was changed after it.

### The four changes between the two runs

Found by a model that read, in private and in a session apart from the one that built the deep mode, the
deep answers that a first writer of another provider wrote to nine of the twelve questions, beside the quick
answers to the same questions. No person read those answers and the judge did not: the model proposed the
four changes, and a person approved them without reading the answers.

1. **A web page's title is not evidence** (both modes). One archive's pages carry the day they are read as
   their title (the same model opened the two public pages and saw it), and a deep answer gave two issues
   of earlier years as issues of the year the question asked about; both checks let it pass. Now no writer and no check is given a page's title, the writer is told
   that only a page's text is evidence and not to date a page by the question, and the check of the quotes
   removes a sentence, an item or a row that cites a web page and states a year or a date that stands in
   none of the sources it cites. The title still names the source for the reader.
2. **A floor under the grader** (the deep mode). On one question the grader kept 2 of 40 sources and dropped
   the passage that states the value asked for, which the quick mode's writer had been given. Now the cards
   and the passages of the question's own search always reach the deep writer, and the grader removes among
   the others only.
3. **One site moved from the specialist tier to the market tier** (both modes): a dealer's shop, whose
   asking price a deep answer had cited. Market sites are not read.
4. **Each sentence stands by itself** (the deep writer's instructions only). The checks can remove any
   sentence, and one answer was left starting with "Separately, ..." after the sentence before it was
   removed; two others lost their summary. The deep writer is now told that no sentence may lean on the one
   before it and that the summary's first sentence answers the question by itself.

Not changed: the length asked of the deep writer, the answer's text in one piece, the models, the bounds.

### The rule, fixed before each run

| | The rule | The second run (the deep mode as it is) | | The first run | |
|---|---|---|---|---|---|
| a | Shown sentences the judge marks as supported: at least 88 in 100 | 93 of 105 (88.6 in 100) | holds | 76 of 81 (93.8 in 100) | holds |
| b | Shown sentences that cite a web page, marked as supported: at least 85 in 100 | 23 of 25 (92.0 in 100) | holds | 19 of 20 (95.0 in 100) | holds |
| c | Of the four questions the corpus lacks, with a written answer that cites a web page: at least two | 4 of 4 | holds | 4 of 4 | holds |
| d | Late, cut or not finished in the deep timeout: at most one of the twelve | 0 of 12 | holds | 0 of 12 | holds |

In the second run the twelve sentences not marked as supported were marked as supported in part, six of them
in one answer (`lit-011-en`); none was marked as not supported. In the first run there were five, all in
part. "Not finished" was fixed as: no answer line, an error line, or an answer in a state the path does not
decide (`eval/deep_table.py`).

### Two counts by program, in the second run

No judge. Both were fixed with the rule; neither is one of its lines.

- **The floor: 12 of 12.** For every question, every source a quick answer would be written from is among
  the sources the deep writer was given: 120 of 120, ten a question. The backend names those sources, with
  no text, to a developer's evaluation only, and the count compares them with the evidence of the reply.
- **A title is not evidence: none.** Of the 25 shown sentences that cite a web page, none holds a number
  that is in the title of a page it cites and not in the text of a source it cites, and none holds such a
  word that is not in the question either. The title is the one a response shows, cut to 80 characters. The
  rule on years and dates removed no unit in this run (0 of 119 written). The count was first tried on the
  answers kept from the private reading of the first build: it found one such sentence, in the answer that
  led to the change. On the first run's own answers it finds none.

What the two counts do not show: that a sentence which states no year itself is not read under the year of
the question; and whether each sentence stands by itself, which no program counts.

### What the second run shows

No rule was set for these. The first run's number is in brackets where both are counted the same way.

- **The answers are short.** 143 words at the median, from 14 to 320 [first run: 141.5, from 18 to 316],
  where the deep writer is told 600 to 1,500 when the sources hold that much. The length asked was not
  changed. Claude Haiku 5.5 wrote them from 14 sources for eleven questions and 13 for one; the run does not
  say whether the sources held more. 3 sections at the median (1 to 4); one answer has a table, four have a
  list, four have callouts (five). The five longer questions: 237, 320, 106, 242 and 112 words [262, 316,
  105, 120 and 90].
- **The plan and the searches.** Every plan was usable: 5 facets at the median (4 to 6). Six of the twelve
  questions had a second round [ten]. 7 searches of the stores a question at the median (6 to 9), and 3 web
  searches for every question: none made a fourth.
- **The floor and the grader.** The floor was 10 sources for every question. The grader read 32 other
  sources a question at the median (24 to 40) and kept 7 (3 to 21). Its 18 calls all ended well.
- **The pages.** 15 results came back for every question; 42 pages were opened whole (3 a question at the
  median, 3 to 5) [34]; 22 web pages went to the writers (2 at the median, 0 to 4) [41]: the floor takes ten
  of the fourteen places. One question had no web page left after the grader. The writer cited 9 web pages
  in 7 answers [10 in 7].
- **The checks.** Of 119 units written, the check of the quotes removed none and the second check 14; 105
  are shown [100 written, 1 and 18 removed, 81 shown]. Every one of the twelve questions has a shown answer.
- **The web in the answers.** 25 shown sentences cite a web page [20]: 17 of them in the four answers to the
  questions the corpus lacks (1, 3, 5 and 8), 7 in two of the three literature answers, 1 in one of the five
  longer ones. Of the four the corpus lacks, the answers have 14, 118, 61 and 152 words [44, 175, 18 and
  202]: one of them is a single sentence.
- **The three with a reference:** all three agree in part with their reference [one in full, two in part].
  For giving what is asked: one yes, one in part, one no [one yes, two in part].
- **The waits.** The first line of progress after 1.3 s at the median (0.7 to 1.4); the evidence after 24.6 s
  (14.7 to 35.2); the answer, which is its first text and its end, after 56.3 s (40.9 to 77.7) [53.0 s, 37.4
  to 75.7]. 37 heartbeats were sent in the twelve responses. The writing call took 26.3 s at the median
  (38.4 at most) and the second check 7.8 s (12.1 at most).
- **The cost of a question:** 0.0714 USD at the median (0.0609 to 0.0752) [0.0671], of which the model calls
  are 0.0080 USD (0.0049 to 0.0112; six calls for six of the questions and five for six) and the search
  service's credits 0.064 USD (6 for the searches of every question and 1 or 2 for the pages opened, as the
  service reported them, at 0.008 USD a credit, its pay-as-you-go price read on 5 December 2026). The twelve
  cost 0.84 USD in all and used 93 credits [0.79 USD, 88 credits].

### One question asked five times in private

No judge and no person. One of the five longer questions (`long-2`) was asked in deep mode with `gpt-6.2-sol`
at effort `medium` as the deep writer, on a development machine: once before the four changes and once with
them, in the two private readings named above, and then three times more with the four changes, because in
the second reading the second check had removed most of the answer. Of the three last only counts were kept:
no model and no person read those answers. A rule was fixed before them: had the second check removed more
than a third of the units written in two of the three, this stage would not have been delivered.

| Reading | Words | Units written | Removed by the check of the quotes | Removed by the second check (in part, another subject) | Shown | The second check's call: seconds, output tokens |
|---|---|---|---|---|---|---|
| Before the four changes | 541 | 20 | 0 | 2 (2, 0) | 18 | 18.6, 4,606 |
| With the four changes | 98 | 17 | 0 | 13 (11, 2) | 4 | 2.0, 384 |
| With them, first of three | 466 | 19 | 0 | 0 | 19 | 11.6, 2,775 |
| With them, second of three | 101 | 17 | 0 | 13 (10, 3) | 4 | 2.6, 383 |
| With them, third of three | 459 | 16 | 0 | 1 (1, 0) | 15 | 16.3, 3,775 |

It did so in one of the three, so the rule let the stage go on; counted with the reading before them, in
two of the four made with the four changes. **The same question got an answer of about 460 words or one of
about 100, and the difference is the second check's.** In the two readings where it removed 13 units its
reply was 383 and 384 tokens long and came after 2.0 and 2.6 seconds; in the other three it was 2,775 to
4,606 tokens long and took 11.6 to 18.6 seconds. Why was not looked into, and nothing was changed after
these readings. The second check is a model's judgment: what these counts show is that it does not judge
the same question twice alike, and that for this question and this writer a visitor can be shown 4 of the
17 units that were written. In the look below the same question was asked once more, through the public service and
before the four changes: the second check removed none of 15 units.

#### What was found afterwards, and what changed

**Found, from kept records only, with no new call.** The record of a second check's call held its tokens and
its seconds, and nothing that says whether the reply held any reasoning. What can be read is the size. The
verdicts alone take about 23 to 25 output tokens a unit; a reply with reasoning took about 190 a unit at the
median. Of the 598 calls of the second check kept from this stage's runs and private readings, 81 were under
40 output tokens a unit: no room for reasoning.

| Calls of the second check | Replies under 40 output tokens a unit | The other replies |
|---|---|---|
| That read 1 or 2 units | 64 calls, none removed | not counted here |
| That read 3 units or more | 17 calls, 92 units, 33 removed (36 in 100) | 400 calls, 2,420 units, 276 removed (11 in 100) |
| That read 6 units or more | 7 calls, 59 units, 29 removed (49 in 100); 3 of the 7 removed more than a third | 164 calls, 1,530 units, 184 removed (12 in 100); 17 of the 164 removed more than a third |
| Seconds, median | 1.0 | 4.0 |

The two replies of the table above that removed 13 of 17 units are of the first kind. **The cause is read
from size and time, not confirmed:** no kept record says outright that those replies held no reasoning, and
the finding rests on 17 calls that read three units or more, 7 of them six or more. The provider's
documentation of the thinking setting, read on 5 December 2026, says the model decides for itself whether it
reasons and that no effort level makes it do so on every request.

**Changed.** A call's record now says whether the reply held any reasoning (the provider's count of thinking
tokens, or a thinking block in the reply). When the second check's reply held none, the same call is made
once more, told to reason through every statement before it gives its verdicts, and never a third time. A
second reply that reasoned stands in the first one's place. When the second held none either, the one of the
two that removes more units stands and the answer's counts say so. When the second cannot be asked or read,
the first stands: a unit is never shown because a call failed. The call made again has the time the first
left of the check's own, so the longest wait for an answer is unchanged; it is one more of the day's calls.

**Measured after the change, the rule fixed before.** (a) The same question three times in deep mode with
the writer the service uses for a deep answer (`gpt-6.2-sol` at effort `medium`): in none of the three may
the second check remove more than a third of the units written. (b) The second check alone, once, over the
kept answers and sources of the second run of twelve: it may remove between 7 and 24 of the 119 units (14 in
the run itself). (c) The calls and the seconds the change adds: reported, with no rule.

| Reading | Words | Units written | Removed by the check of the quotes | Removed by the second check | Shown | The second check's call: seconds, output tokens, reasoning | Answer after |
|---|---|---|---|---|---|---|---|
| First of three | 352 | 14 | 0 | 1 | 13 | 14.7, 3,656, yes | 67.2 s |
| Second of three | 336 | 16 | 0 | 1 | 15 | 19.8, 4,803, yes | 91.9 s |
| Third of three | 405 | 16 | 0 | 1 | 15 | 13.5, 3,448, yes | 60.2 s |

- (a) holds: 1 of 14, 1 of 16 and 1 of 16.
- (b) holds: 20 of the 119 units removed (13 of them "in part", none "of another subject"), where the run
  itself removed 14. Six of the twelve answers lost a different number of units than in the run: the second
  check does not judge the same answer twice alike, with or without this change.
- (c) nothing: **in all 15 calls of the two measures the first reply held reasoning, so the call was never
  made again.** The twelve calls of (b) took 103.4 s in all (15.1 s at most).

So these measures show that the change leaves alone an answer whose check reasons. **They do not show the
call made again at work on a real reply:** that path is known from the tests with made-up replies only, and
how often a reply comes without reasoning is known only by size, as above (7 of 171 kept calls that read six
units or more). It rests on three readings of one question and one pass over twelve answers. Of the three
readings only counts were kept; no model and no person read those answers.

### The stored examples and their answers

The first screen's examples can ship with their answers: the answer written for each once, shown with the
day it was written, and not searched again when a visitor opens it. Nine questions were set for them
(`eval/data/stored_examples.json`: two basic, three intermediate, two advanced, two expert; three in Spanish;
six with a topic). Each was asked once in deep mode on a development machine with the settings the service
uses (`gpt-6.2-sol` at effort `medium` as the deep writer, the second check by Claude Haiku 5.5), after the
change above (`eval/stored_examples.py`).

**The rule, fixed before and applied by program:** an answer may be shown with state `ok`, no error, at least
6 units shown, and the second check removing at most a third of the units written. One that fails may be
asked once more; one that fails twice is not shown.

| Example | Level, topic, language | Asking | Passes | Units written | Removed by the second check | Shown | Words | Answer after | The second check's call: seconds, output tokens, reasoning |
|---|---|---|---|---|---|---|---|---|---|
| `ex-1` | Basic, none, es | 1 | yes | 9 | 0 | 9 | 179 | 40.7 s | 6.3, 1,358, yes |
| `ex-2` | Basic, none, en | 1 | no | 3 | 0 | 3 | 61 | 33.6 s | 5.0, 1,083, yes |
| `ex-2` | Basic, none, en | 2 | no | 3 | 0 | 3 | 68 | 40.2 s | 6.9, 1,516, yes |
| `ex-3` | Intermediate, none, es | 1 | yes | 9 | 0 | 9 | 291 | 43.3 s | 9.5, 2,304, yes |
| `ex-4` | Intermediate, thematic, en | 1 | no | 5 | 0 | 5 | 128 | 40.9 s | 7.5, 1,733, yes |
| `ex-4` | Intermediate, thematic, en | 2 | yes | 7 | 1 | 6 | 135 | 47.2 s | 8.5, 1,892, yes |
| `ex-5` | Intermediate, airmail, en | 1 | yes | 27 | 2 | 25 | 555 | 91.4 s | 22.5, 5,507, yes |
| `ex-6` | Advanced, postal history, es | 1 | yes | 11 | 1 | 10 | 270 | 56.0 s | 12.1, 2,852, yes |
| `ex-7` | Advanced, cancellations, en | 1 | yes | 15 | 0 | 15 | 385 | 64.0 s | 10.8, 2,812, yes |
| `ex-8` | Expert, varieties, en | 1 | yes | 7 | 0 | 7 | 145 | 47.0 s | 6.5, 1,485, yes |
| `ex-9` | Expert, forgeries, en | 1 | yes | 24 | 3 | 21 | 596 | 90.7 s | 22.2, 5,525, yes |

- **Eight of the nine pass.** Two failed the first time, both on the line of 6 units and with nothing
  removed by the second check: their answers were whole and short (3 and 5 units). Asked once more, one
  passed with 6 of its 7 units shown; the other again had 3 of 3 and is not shown. So that line turns away
  a short answer to a simple question as it does a broken one: it does not tell the two apart.
- In all 11 calls the second check's reply held reasoning: the call made again did not run here either.
- The 11 answers came after 33.6 to 91.4 seconds and cost 1.10 USD in all, 83 credits of the search
  service among it.

**What this is not.** No judge and no person read these answers, and none has reference facts: the counts
say that an answer was written, checked twice and long enough, not that it is right. Which of the passing
ones are shown is chosen from one reading of the nine by a model, not by a person. A showcase set with
reference facts is not part of this evaluation. The answers themselves are not in the repository: they
hold text of the literature and of web pages, and are served with the page as the examples' evidence
already was.

**Their figures.** The answers were written on 5 December 2026 by a backend with no figures host set, so
no reply named a figure. The figures of the six shown examples were named afterwards by a step that reads
the stored passages and makes no call (`eval/stored_examples.py`, `make --passages`): each shown passage is
looked for in the literature's export by its document, its page and its excerpt, and the figures of its
whole stored text are named as the backend names them. Of the 54 passages the six examples show, all were
found; 5 gained figures, 7 figures in all, in two of the six examples (6 figures on four pages, and 1), every
one on a page its answer cites. One passage is stored twice with the same shown text and different figures:
it got none. The page draws them as it draws a live answer's: the figures of a cited page, inside the
answer after the first section that cites the page, and with the passage in Evidence. Nothing checks that a
figure shows what a sentence says.

### A look through the public service: a look, not a measurement

On 5 December 2026 (05:57 to 06:01 UTC), three of the twelve questions were asked once each in deep mode
through the public service: one of the five longer questions (`long-2`), one of the four the corpus lacks
(`lack-3`) and one literature question (`lit-011-en`). **The service then ran the deep mode as it was first
built: the four changes were not deployed yet.** The backend had `DEEP_MODE=on` and no `DEEP_MODEL`, so the
deep writer was the quick mode's first writer at effort `medium`; the page's build setting was not set, so
the page offered no choice and the questions were sent as a developer's evaluation sends them. No judge read
the answers; the table holds counts.

| Question | Ended | First line of progress | Evidence | Answer | Heartbeats | Model that wrote | Credits: searches, pages opened | Sources to the writer | Words | Units written: removed by the check of the quotes, by the second check, shown | Shown sentences that cite a web page |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `long-2` | whole | 2.1 s | 50.6 s | 105.2 s | 7 | `gpt-6.2-sol` | 6, 1 | 14 | 602 | 15: 0, 0, 15 | 1 |
| `lack-3` | whole | 1.3 s | 47.7 s | 56.3 s | 3 | `gpt-6.2-sol` | 6, 1 | 3 | 48 | 4: 0, 0, 4 | 4 |
| `lit-011-en` | whole | 1.3 s | 37.2 s | 59.6 s | 4 | `gpt-6.2-sol` | 6, 2 | 14 | 132 | 10: 0, 1, 9 | 0 |

**No response was cut.** The longest lasted 105.2 seconds, which is longer than any answer of the two runs
(77.7 s), and it carried 7 heartbeats. That says the host let a response of that length through on that
day; it says nothing of a response near the longest wait the backend allows (419 seconds with one writer).
`gpt-6.2-sol` wrote all three; none went to Claude Haiku 5.5. The three used 22 credits of the search
service. The evidence came later than on the development machine (37.2 to 50.6 s, where the second run's
median is 24.6 s). One answer has 602 words, inside what the deep writer is told to reach; one has 48, from
three sources: in that build the grader could leave the writer fewer sources than a quick answer has, which
the floor now prevents. Three questions asked once say nothing of a rate, and the deep mode with the four
changes was not looked at through the public service.

### Not in this stage

Pictures from the web; stored examples of deep answers; a store that outlives a restart. An OpenAI model as
the deep writer was not measured: it wrote the answers a model read in private, nine questions before the
four changes and five of them once more after, with no judge and no person reading; the three answers to
one of those questions of which only counts were kept; and the three answers of the look above. No
judged run was made through the public service.

## Pictures found by description: not measured

The backend has a setting, `FIGURE_SEARCH`, off by default ([backend/README.md](backend/README.md), "Figures").
With it on, and with one object for each figure loaded beside the passages, a reply can also hold up to eight
pictures found by comparing the question's vector with a vector made from a description of each picture. The
page shows them in a part of their own (the strip), apart from the answer and from the related pictures. **On the hosted
service the figures were loaded and the setting was turned on on 8 December 2026.** No run in this file was
made with the setting on, nothing of it was measured on the test set, and no person has looked at it: what
follows are counts and one look.

Where it is true: an answer of the quick mode asked on the page. The stored examples carry no such
pictures, since they were written before, and the deep mode asks for none. In version 1.8.0 the strip was
closed until the visitor opened it, with no picture of it loaded before that; it is now open when an answer
is drawn ("How the page shows them", below).

- **How the page shows them: a choice, not a measure.** The strip is open when an answer is drawn: the
  pictures stand in columns (two at a phone's width, up to four on a wider screen), and the order of
  similarity runs across: the most similar is at the top of the first column, the second at the top of
  the next, and a later picture goes under the shortest column. The page places them itself ("The
  columns", below). A button, "Hide" / "Show", closes and opens it, and a build setting of the page
  (`NEXT_PUBLIC_DESCRIBED_CLOSED`) makes it closed until opened. Under the pictures a caption says:
  "Suggested by similarity between the question and a description of each picture generated by an AI
  model. They are not sources of the answer and may not match what was asked." The line that stood above
  the pictures in version 1.8.0, which said that no person had checked the descriptions, is gone from the
  page, and so is the tag on each picture. **That sentence is as true as it was:** no person has read a
  description, and no person of the field has looked at what the search returns. Open, the columns and
  the caption are the maintainers' choice. No run, no count and no judge stands behind them.
- **What open means for a visitor.** The browser asks the figures host for the strip's pictures with no
  click. The pictures are marked for lazy loading, so the browser decides when: in a headless Chromium at
  1440 and 390 px, drawing the two replies of the look below that held pictures, all eight were asked for
  as soon as the answer was drawn, before any scroll, with the strip as far as 1,577 px under the screen.
  In a build with the setting at closed, none was asked for before "Show". A question need not ask for a
  picture to get a strip: the search returns what is similar enough, by a floor that is a setting.
- **The columns: a fault seen in version 1.8.1, not reproduced, and what the page does now.** In version
  1.8.1 the list was CSS columns, the order ran down the first column and then down the next, and where a
  picture stood was the browser's balancing of those columns. One maintainer, looking at one answer on
  the public page on a wide screen, saw its eight pictures at times in the first two of four columns,
  four and four, with the other two columns empty, and at other times in four columns. The browser was
  Safari on a Mac; its version was not recorded. **It was not
  reproduced, and its cause is not established.** A build of version 1.8.1 was drawn in Playwright's
  WebKit (27.2) and in Chromium (159), headless, with a made-up answer of eight plain pictures of the
  sizes one real reply gave and with made-up ones, and with that reply kept from the public service: at
  1440 and 390 px and at five other widths, on a first draw, two frames later, with the strip brought to
  the screen, after Hide and Show, after the window was made another width and back, in the page's other
  language, with Evidence opened and closed, with the page zoomed in and out, with the files held back
  and then let through, and on a kept conversation read again. Of 1,940 states read with eight pictures,
  970 in each browser, none had an empty column. Where the two browsers could be compared they seldom
  differed: the list was the same width in both in 516 of the 970 pairs of states, and in 3 of those the
  same eight pictures stood differently (the kept reply's, at two columns: four and four in WebKit, five
  and three in Chromium). In the other pairs the list itself was not the same width in the two, so they
  say nothing of the balancing. Playwright's WebKit is the engine of Safari and not Safari itself; the
  page was not drawn in Safari. **Since version 1.8.2 the page places the pictures itself** and leaves
  nothing to that balancing: the column of each picture is counted from the width and the height the
  reply gives (each picture's height as it is drawn at that width of column, and the same room under each
  for its caption), so the same answer in the same room is placed the same way in any browser; with as
  many pictures as columns or more, no column is empty. In the page's source the order stays the order of
  similarity. The tests of the strip ran in Chromium and in Playwright's WebKit (its builds 26.4 and
  27.2), at 1440 and 390 px, with 1, 2, 3, 4, 5 and 8 pictures: in both, the same columns, none empty,
  and the tallest column no more than one picture taller than the shortest. The steps of the reproduction
  were then taken again on the repaired build: 1,984 states with eight pictures, 992 in each browser,
  none with an empty column, and in the 559 pairs where the list was the same width in both browsers each
  picture stood in the same column in both. **That the fault is gone from the browser it was seen in is
  not shown:** it was never reproduced, so no test could see it leave. No person has looked at the
  repaired page in Safari, on a phone or with a screen reader.
- **"More were found", with no count.** A reply holds eight pictures at most. When one more of the
  candidates the search returned passed the same leaving-out as the eight, the reply says
  `pictures_by_description_more` and the page adds a line: "The 8 most similar are shown; more similar
  pictures were found and are not shown." No number of them is given: the search asks for 24 candidates
  for eight pictures, and what the store holds past those is not known. No other search is made for it.
  Every count in this section is of the first eight places only; none was made of what lies after them.
  On the hosted store the search is approximate, so "the most similar" means the most similar of what
  that search returned. **The line is there for almost any question that gets pictures:** on one machine,
  on an exact index, with the 22 questions of "The index" below, each of the 18 replies that held pictures
  also said that more were found (for 17 of them the search returned all 24 candidates it asked for). At
  this floor the line tells little about one question.

- **The descriptions.** 8,082 pictures, each described once, offline, by claude-sonnet-5-5. The descriptions
  are not stored in the service, not shown and not given to the model that writes. No person has read them.
- **A model's count, not a measure.** On six themes fixed beforehand, asked in English and in Spanish, a model
  (gpt-6.2-astra) said yes for 88 of the 96 nearest pictures, 62 of 67 different ones. The text of the
  picture's own page names the theme for 23 of those 67.
- **The floor.** `FIGURE_SEARCH_FLOOR`, the similarity under which a picture is not returned, is a setting and
  not a measured threshold.
- **The index.** On the hosted store the figures' vector is on an hfresh index, the only kind its plan
  allows, so the figure search there is approximate; the count on the six themes above was made on an exact
  search. On one machine, with the 8,082 figures loaded once on each kind (hfresh with the compression the
  hosted collection has), 22 questions asked through the service (the twelve theme questions and ten others)
  returned the same pictures in the same order on both: all 144 places of the 18 questions that got
  pictures, and none on either for the other four. **On the hosted store,** once the figures were loaded,
  the same 22 questions asked with the service's own search returned the exact search's pictures in the
  same order: 144 of 144 places, and none for the other four. Both are counts of two lists of ids, not a
  measure of whether a picture fits its question. An approximate index promises nothing for another
  question, and a store may rebuild an index: the lists are of that day.
- **A look through the public service, 8 December 2026.** Three questions, once each, in the quick mode,
  asked at 22:02 UTC: two of the theme questions (a shark or a fish, in English; a volcano, in Spanish) and
  one question about a cancellation, in Spanish. Each of the two theme replies held eight pictures: the
  eight of the exact search's list for that question, in the same order. The third held none, as the exact
  search's list holds none. Each reply held seven passages of the literature. Each was then drawn by a
  build of this repository as it was that day, when the strip was a row that scrolled sideways, closed
  until opened, with a tag on each picture, at 1440 and 390 px: closed, the strip was one line with the
  number of pictures and no picture loaded; opened, it showed the eight. The public page's six stored
  examples drew with no strip. The service's own time for the picture search in those two replies was 94 and 28 ms; the same two
  questions asked at 19:09 UTC, during the fault told below, took 55 ms and, once, 981 ms of the one second the service waits for
  it. That is one asking, not a rate; a search that runs past the second leaves the reply without pictures,
  and the reply now says so. Counts and captures read by a model: no judge, and no person looked.
- **The same picture twice.** Crops that are the very same pixels are shown once
  (`backend/app/data/figures-same.tsv`). Two different crops of one stamp are not told apart.
- **The passages.** A figure object cannot come back from a passage search
  (`backend/tests/test_figure_search.py`, on a store holding both kinds). The count of passages that the eval
  records (`eval/stores.py`) leaves the figure objects out. An earlier text of this point said "the passage
  search is the query it was". The query is the same, but once the figures are loaded it has to name its
  vector, and that was not said and not tested: see the next part.

### The hosted service without the literature, 8 December 2026

**From the load of the figure objects on 2026-12-08 at 18:51 UTC until `OXCART_VECTOR_NAME` was set on the
host, the hosted service answered without the literature's passages.** The first reply seen with passages
again was asked at 22:02 UTC that day. Between those two times a reply said `literature: unavailable` and
held no passage: an answer was written from the catalogue's cards and, with the web on, from the web.

- **The cause.** The load gave the collection a second named vector. A store refuses a vector search that
  names none when a collection has several, and the service named the passages' vector only when
  `OXCART_VECTOR_NAME` was set. On the host it was not. The keyword search needs no name and was not asked:
  a question with a vector is searched by vector alone.
- **Why no test caught it.** The test on a store holding both kinds set the vector's name before it
  searched, and so did every count made for this work, on one machine and on the hosted store. The case the
  host ran, two named vectors and no name, was never run. The text of the change said that the passage
  search was the query it was, and it was read and passed as that.
- **Why nothing showed it.** The service's health route says whether each client is open; it searches
  nothing, and it said "connected" all the while. No question was put to the hosted service after the load.
- **How it was seen.** At 19:09 UTC, in the three replies of a look made for another purpose: each said the
  literature was unavailable and held no passage.
- **What is not known.** Whether a visitor asked a question in those hours, and how many. The service
  writes a line to its log for each search that fails; the host's log of those hours was not read for this
  account.
- **What changed.** With no name set, the passage search now finds the passages' vector by itself, and says
  so in the log when it cannot ([backend/README.md](backend/README.md), "Figures"). The test now runs the
  host's case, on a store: no name set, the second vector added under a service that is running, and a
  service started after it. The eval follows the same rule (`eval/stores.py`). On the hosted store, read
  only, the changed search with no name set returned passages. **The health route is as it was: it still
  searches nothing.** After a change to a hosted store, only a question put to the service shows that it
  still finds its passages.

## Perplexity in the web search: nine live tests

After version 1.8.4 the web search has two services: Perplexity's Search API is asked first, and Tavily when
Perplexity cannot answer; in deep mode both are asked in the first round
([backend/README.md](backend/README.md#the-web-inside-the-answer-ask_web-on-when-a-search-key-is-set)). Nine
tests were asked of the real services on the code of that change. **6 of the 9 pass; the rule fixed before
the tests was 8 of 9.**

### Read this first

- **Claude Haiku 5.5 wrote every answer here**, on 11 December 2026, on a development machine against the
  hosted stores and the real search services. No first writer was set.
- **Each test was asked once with its question.** Four were asked a second time with another question (below),
  and Q1 a third time, after eight sites were added to the sites file. Q5's second asking was made only then:
  in the run before, the cap set on Perplexity's requests was spent before its turn. No test was asked again
  for a better run of the same question.
- **No person has checked these results.** A model read the records: the queries sent, the pages each service
  returned and the pages kept, the answer. The records are private; this section gives counts and kinds of
  pages.

### The nine tests

| Test | Question, mode | Pass when | Result |
|---|---|---|---|
| Q1 | Sharks on stamps, quick | Both queries name Costa Rica; no page kept of a social site, a marketplace or another country; at least 2 pages kept about Costa Rica's shark stamps | **Fail** |
| Q2 | Which Costa Rican stamps show sharks (in Spanish), quick | The Spanish query first; at least 2 pages kept about Costa Rica's shark stamps; at most 2 of one site | **Not verified** |
| Q3 | The 1936 Cocos Island issue, quick | A page with the issue's facts kept and cited; the catalogue card still cited first | Pass |
| Q4 | The Guanacaste overprints (in Spanish), quick, up to 8 pages | Pages on the overprints, from at least 2 sites; no page on Cocos Island | Pass |
| Q5 | Q1's question, quick, Perplexity's key a made-up value | The search note says Tavily, after a refusal by Perplexity; Tavily answered; Perplexity not asked for an hour (the log line that the pause began) | Pass |
| D1 | Q1's question, deep | Both services asked in the first round; a page both returned counted once; the answer cites pages of both, or the note shows why not | Pass, as written |
| D2 | The 1936 issue, deep | The issue's facts cited to web pages, and the citations hold; no credit spent opening a page of Perplexity's | Pass |
| D3 | The post in Costa Rica in the 19th century and its cancellations (in Spanish), deep | Sources in Spanish and in English; pages of at least 3 sites | **Fail**: the answer was cut |
| D4 | Q1's question, deep, without Tavily's first key | Perplexity alone; no page opened whole; the answer still written with web pages | Pass |

### What the tests show, and what they do not

- **Q1, Q5, D1 and D4 were first asked with a question that names no country**, "Tell me all about sharks on
  stamps". The service's scope rule calls such a question out of scope, so the web was not searched. They
  were asked again as "Tell me all about sharks on Costa Rica's stamps", so the live tests do not show the
  code adding "Costa Rica" to a query; the offline tests do.
- **Q1 asked that way kept 4 pages of 5 that are not about Costa Rica's stamps**: two of a marketplace, one of
  a coin dealer and one of a social site. Each passed the gate on a word of its title (a store's own name, a
  dealer's own name, a passport's "entry stamp"). None was cited. Eight sites were added to the sites file, and
  Q1 was asked once more. Both queries named Costa Rica; of the 20 pages returned, the marketplace's was
  dropped for its site, and 2 were kept: a page of a chart of the songs most played on Costa Rica's radio
  (Costa Rica in its title; a word of the question and a word of stamps in its text), and a stamp blog's page
  on World Heritage sites on stamps. The writer cited neither. It fails: no page about Costa Rica's shark stamps
  was kept, though three were among the 20 returned; drops are recorded by reason, not by page.
- **The gate's limit, as it stands.** A page is read when its title or its text shares a word with the
  question, names Costa Rica and has a word of stamps. That passes a page whose title names Costa Rica only as
  a site's name, and a listing site's page about another country whose text names Costa Rica among others (D1
  kept two); in Q1's last asking it passed a page on another subject, and in Q5 the one page kept from Tavily's
  search was a news page on Costa Rica's sharks: the limit holds with either service. The writer cited no such
  page in these tests. This version has no rule for them.
- **Q2 was not verified.** Its kept pages were not recorded, and the writer cited none of them. Its Spanish
  query came first, both queries named Costa Rica, and no page had to be dropped for the cap of two pages a
  site.
- **D3 was cut.** The writer spent its whole room (12,000 output tokens and 6,000 of reasoning) and nothing was
  shown. Every answer here was written by Claude Haiku 5.5. On the service, a deep answer is first asked of
  the first writer, which these tests did not use.
- **The deep writer is given 14 sources**, 10 of them from the question's own search in each of these tests,
  then web pages and corpus sources in turns (`deep.select`): at most two web pages while the corpus has more.
  D3's "pages from at least 3 sites" could not be met, and with both services the deep mode changes which
  pages are given, not how many. D1 passes as its rule is written: the answer cites no web page, and the note
  shows why: one page reached the writer.
- **Q4: 1 of the 8 pages kept was cited**, in one sentence the checks kept. `WEB_MAX_RESULTS` stays 5.
- **The rewrite.** The rewriting call now also writes the search keywords. Asked alone on the 121 questions in
  scope, in three runs (the version before, this one, the version before again), 55 of 121 translations
  differ from the version before's, against 38 between its two runs: more than the 41 the rule fixed before
  that check allowed. The search's counts are the same. Searched with each run's translations (vectors and the
  cluster's search, no writing model), 40 of 41 literature questions find their expected source, and 119 of 121
  show passages in both languages, in each of the three. The published 120 was measured on an earlier state of
  the cluster; the same day, the version before also gives 119.

### What the tests and the checks used

As each service reports it, for the nine tests, their second and third askings, the rewrite check and the
passage check:

| Service | As it reports it | Used |
|---|---|---|
| Anthropic (Claude Haiku 5.5) | the tokens of each response, at the price the eval uses | 414 calls (the tests 51, the rewrite check 363), about 0.15 USD |
| Perplexity | the requests it answered | 9; one more was refused (the made-up key), which is not billed |
| Tavily | the credits of each response | 25 |
| OpenAI (embeddings) | the tokens of each response | the passage check: 184 vectors, 4,240 tokens; the tests' own were not read |

## Future work

Not built. No order and no date.

- **The literature answers.** What was measured ([above](#what-was-tried-to-raise-the-literature-answers)):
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
- **The hosted demo's first writer, measured.** It was chosen by reading and was not measured on the 151
  questions, with the web or in the deep mode
  ([above](#the-hosted-demos-first-writer-chosen-by-reading-not-measured)).
- **More of the web.** In the quick mode one search of five results is read for a question, from the search
  service's own pieces of each page. The deep mode opens pages whole. In neither is a page kept after its
  answer, and no picture is read.
- **Pictures found by description, measured.** The strip is on ([frontend/README.md](frontend/README.md#pictures)) and nothing of it
  was measured: no judged run was made with the setting on, no person has read the descriptions, and no
  person of the field has looked at what the search returns. That it is open under an answer is a choice,
  not a result. The least similarity at which a picture is
  shown is a setting, not a measured threshold; two different crops of one stamp are not told apart; the
  stored examples and the deep mode have no such pictures
  ([above](#pictures-found-by-description-not-measured)).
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

## Other limits

- The pool that produced the gold was built from keyword, vector and hybrid search, so those arms are favoured
  over any method not in the pool. The top-ups in step 5 remove the bias between the runs reported here, not
  towards a future method. The search in both languages was such a method: its pages were graded before it was
  scored, and the reference answers were left as they were
  ([Eight runs: before, and the first design](#eight-runs-before-and-the-first-design)).
- Hybrid search on the hosted collection does not repeat from run to run.
- Latency from a home connection to the hosted cluster, warm, per search, without the embedding call: keyword
  77–80 ms median, vector 86–87 ms, hybrid 120–123 ms. These are the searches alone; the waits through the
  hosted backend are in [Cost and waits](#cost-and-waits) and in the two runs with the web setting on.
- The Spanish names of issues used in the catalogue questions were written for this test set and have not been
  reviewed by a philatelist.

## Numbers with no published record

These were measured during development, and their per-question records are not in this repository. They are
reported as measured; nothing here lets a reader recount them.

- The gold: 594 pooled pages and 1,078 judged pages ([How the literature gold was made](#how-the-literature-gold-was-made)).
- The second model on every fifth question, 117 pages (the same section).
- Distinct pages in the first five, 2.7 against 5.0, and 98.7% of the text kept after the collapse
  ([How small can the literature collection be](#how-small-can-the-literature-collection-be)).
- Shortened vectors against the API's own, cosine 0.9999 on 20 passages ([Vector size](#vector-size)).
- Two identical vector runs with the same first five, and hybrid's 79% to 97% ([Search arm](#search-arm)).
- The stopword comparison ([Stopwords](#stopwords)).
- The scores that tell out-of-scope questions apart
  ([Can a score cut-off tell out-of-scope questions apart](#can-a-score-cut-off-tell-out-of-scope-questions-apart)).
- The follow-up's rewrite call on 85 questions (its tokens, cost and 0.9 s) and the comparison of its
  instructions on 20 questions ([Cost and waits](#cost-and-waits)).
- The waits of the first three columns of [Cost and waits](#cost-and-waits), and of the runs `hosted` and
  `hosted-2`; the waits of `hosted-y` and `web-final` are in their files.
- The three runs of a card's lines as phrases: their catalogue counts, and the dates and languages counted in
  them ([What was kept](#what-was-kept); their literature counts are in `answers_literature_settings.json`).
- The vector indexes against exact cosine: 37 and 36.8 of the exact 40, the same first issue and first three, the
  96 questions, about 9 ms ([The catalogue lookup: a second, short vector](#the-catalogue-lookup-a-second-short-vector-for-each-issue)).
- In the web trial, the distinct sites (29 and 42), the web call's seconds, and how far the usage route ran
  behind ([A trial with real searches](#a-trial-with-real-searches); the tokens are in `web_trial.json`).
- The 13 places of 309 sentences counted for the rule on where a sentence ends
  ([As served](#as-served-two-runs-of-the-whole-set-with-the-web-setting-on)).
- The search latencies from a home connection ([Other limits](#other-limits)).
- For the literature in both languages: the 0.09 s of a search at 5 and at 50 passages, the five replies of the
  rewriting call that came back unchanged, and which answers moved between the runs (the counts of shown and
  cited passages on pages graded 2) ([The literature in both languages](#the-literature-in-both-languages)).
- For the structured answer: the five long questions asked once each while it was built (the reply cut at the
  thinking's first limit, the sentences read in their answers) and the rate of about 200 tokens a second
  ([A structured answer, checked by quotes](#a-structured-answer-checked-by-quotes)); the run's answers and
  the model's drafts are not published, only their counts.
- For the second check: the four replays over the stored answers of the first run (what each removed, against
  the judge's marks; a first try on six answers before them), and the five long questions asked once more with
  the check on ([The second check](#the-second-check-does-a-quote-state-its-sentence)); the sentences it
  removed in the run are not published, only their counts.
- For the hosted demo's first writer: every count of the side-by-side of three writers (nine questions once
  each; the answers were read and are not published) and of the look of five questions through the public
  service ([The hosted demo's first writer](#the-hosted-demos-first-writer-chosen-by-reading-not-measured)).
- For the deep mode: every count of the look of three questions through the public service
  ([The deep mode](#a-look-through-the-public-service-a-look-not-a-measurement)), and of the five readings
  of one question in private ([the same section](#one-question-asked-five-times-in-private)).
- The cost of all question embeddings, under 0.01 USD ([Data notes](#data-notes)).
- The corpus counts ([Data notes](#data-notes): the graph's issues and stamps, the 1,424 documents and their
  years; in [docs/EXPLORER.md](docs/EXPLORER.md), 653 passages from 296 documents for the First Issue), the
  store-dependent tests that passed on 2026-11-18 ([backend/README.md](backend/README.md#run-it)), and the
  half minute the demo takes to wake ([docs/OPERATIONS.md](docs/OPERATIONS.md)).

## Data notes

- Every stored vector is the embedding of the word `Oxcart`, a space, and the passage text (the collection name
  was prepended when the collection was first vectorized). Questions are embedded as they are, without that
  prefix. All numbers here were measured that way.
- The eval makes the question's embedding itself and sends the vector to Weaviate; the embedding key is never
  passed to the vector store. All question embeddings for this evaluation cost under 0.01 USD.
- The literature, its extracted text, the export of the collection and the scripts that build the candidate
  collections are not in this repository.
- Two facts about the literature index that anything built on it must respect: the prefix of every stored
  vector (the first note here), and that many passages are stored several times as growing prefixes of one
  another ([How small can the literature collection be](#how-small-can-the-literature-collection-be)).
- **The corpus.** The Mena catalogue is held as a graph in Neo4j: 819 issues and 2,764 stamps. The full
  literature index holds 192,680 text chunks from 1,424 documents (journals, monographs, bulletins,
  catalogues); the documents were published from 1952 to 2025 and cover stamps from 1863 to 2025
  ([docs/PHILATELIC_LITERATURE.md](docs/PHILATELIC_LITERATURE.md)). The collection that is served is the
  41,126-passage subset chosen above
  ([How small can the literature collection be](#how-small-can-the-literature-collection-be)).

## Run it

The eval reads its stores from the app's settings and the environment (`eval/stores.py`). Keys come from the
machine's secret store through `scripts/with-key.sh`, for the one command only; nothing is written to a file.
The questions are read from `eval/data/`.

```bash
# unit tests (no store needed): the four folders the workflow runs
python -m pytest eval/tests oxcart/tests pipeline/first_issue_graph/tests backend/tests

# literature questions against a collection: writes local-data/eval/results/run_<label>_<split>.json
scripts/with-key.sh OPENAI_API_KEY=<entry> WEAVIATE_URL=<entry> WEAVIATE_API_KEY=<entry> -- \
    python -m eval.run --label cloud-K --split dev

# score stored runs with the current gold, both denominators
python -m eval.table local-data/eval/results/run_cloud-K_dev.json --split dev

# catalogue questions against the graph
scripts/with-key.sh OPENAI_API_KEY=<entry> -- python -m eval.catalogue_arm --split dev --mode vector
#   as served, with the short vector index too (the graph must hold it)
scripts/with-key.sh OPENAI_API_KEY=<entry> -- python -m eval.catalogue_arm --split heldout --mode vector --short

# written answers: ask every question through a running backend, then grade and print the tables
OXCART_API=http://127.0.0.1:8090 OXCART_EVAL_KEY=<the backend's EVAL_ACCESS_KEY> python -m eval.chat_arm run --label <name>
python -m eval.answer_judge prepare --label <name> --dir local-data/eval/judge/answers-<name> --references <judgment files>
#   ... run a judge model once per file of that folder's inputs/, writing outputs/<id>.json (see eval/answer_judge.py) ...
python -m eval.answer_judge collect --dir local-data/eval/judge/answers-<name>
python -m eval.chat_arm table --label <name> --grades local-data/eval/judge/answers-<name>/grades.json

# the deep mode (the backend with DEEP_MODE=on): questions of the test set by id, and others from a file
# of [{"id", "lang", "question"}]; then the judge as above, and the table against the deep mode's rule
OXCART_API=http://127.0.0.1:8090 OXCART_EVAL_KEY=<the backend's EVAL_ACCESS_KEY> python -m eval.chat_arm run --label <name> \
    --mode deep --ids <id,id> --more <file>
python -m eval.deep_table --label <name> --lacking <id,id> --grades local-data/eval/judge/answers-<name>/grades.json
```

Per-question outcomes behind the retrieval tables: `eval/outcomes/stage2.json` and, for the catalogue lookup as
served, `eval/outcomes/catalogue_heldout_served.json` (ids and ranks only).
