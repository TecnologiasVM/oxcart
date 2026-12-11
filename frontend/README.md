# Oxcart — Frontend

The page, in Next.js (App Router), React and TypeScript. Two parts:

- **The question page** (`/`) and **How it works** (`/how-it-works`): the hosted site. A question box, the
  evidence (catalogue cards and passages), the written answer with its sources, the Evidence panel, and the
  conversations, kept in the browser only. The page is built as a static site for the host (`npm run build:hosted`).
- **The First Issue explorer** (`/research`): a local research tool over the 1863 First Issue graph; the hosted
  site does not ship it. See [docs/EXPLORER.md](../docs/EXPLORER.md).

## Pictures of the page

<p align="center">
  <img src="https://figures.oxcart.chat/readme/oxcart-1.6-first-screen.png" width="100%" alt="The first screen on a desktop: the bar, the title, the question box with the privacy link, the deep research switch and the button that sends inside it, stored example questions, and a plate of twenty stamps cropped from the scanned literature">
  <br><em>The first screen: the question box with its tools inside, stored examples, and a plate of stamps from the literature the service searches.</em>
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

## What the page does and does not do

- **It calls no language model and holds no key.** Every answer comes from the backend (`POST /api/chat`), which
  writes it ([backend/README.md](../backend/README.md)). The page draws what the model wrote as text only: no
  markup and no link comes from it.
- **A structured answer is built from its layout, not from its text.** The backend's reply arranges the
  answer's sentences by index into a summary, sections and four kinds of block (paragraph, list, table, note),
  and a list of what was not found. `lib/ask.ts` keeps a layout only when the page can draw all of it
  (`keepLayout`); `app/components/ask/TurnView.tsx` builds the headings, lists and tables as React elements
  from it. There is no `dangerouslySetInnerHTML` and no markdown library; a layout that is not valid gives the
  same sentences as one paragraph. A table stands in its own region, which scrolls sideways on a narrow screen
  and takes the keyboard. A source's mark says its id (`C1` a card, `L3` a passage) and opens Evidence at that
  source. Evidence shows 700 characters of a passage, and says so when the answer was written from more.
- **No vector or embedding field is shown.** The backend strips them; `lib/api.ts` strips any key matching
  `/embed|vector/i` again on the client (`stripVectors`).
- **A passage is shown in its own language; nothing is translated.**
- **When the model says the evidence does not cover the question, the page says so and shows the evidence.**
- **A web page among an answer's sources** (the backend's web inside the answer,
  [backend/README.md](../backend/README.md#the-web-inside-the-answer-ask_web-on-when-a-search-key-is-set)): a
  web source has a chip of its own with the site's name; it opens the page's title, a link and the text that
  was read, under the line "Web pages: read by AI, not checked by a person".

## Stack

- Next.js (App Router) + React + TypeScript.
- Cytoscape.js core (not a React wrapper), for the explorer's graph, mounted client-side in
  `app/components/GraphView.tsx`. The Evidence panel's graph needs no library: `lib/answer-graph.ts` says what
  it holds, as a tree, and `app/components/ask/EvidencePanel.tsx` draws it as boxes laid out by the stylesheet,
  joined by SVG wires measured from the boxes' own positions, and again as a nested list.
- Design system: **ink-cobalt-paper v2.0** — editorial, reductionist, flat. Palette tokens in
  `app/globals.css`; Cytoscape node styling in `lib/cytoscape-style.ts`.

## Run

```bash
npm ci               # install the locked dependencies
npm run dev          # http://localhost:3000, this machine only (expects backend on :8090)
npm run dev:lan      # same, reachable from other devices (set ALLOWED_DEV_ORIGINS)
npm run build
npm run start        # production build, this machine only (start:lan for all interfaces)
```

No env file is needed by default: the browser calls relative `/api/*` and Next.js proxies
those calls to the backend at `127.0.0.1:8090` (see `next.config.ts`). `.env.example`
lists the optional overrides.

## Routes

| Route               | File                             | Purpose                                         |
| ------------------- | -------------------------------- | ----------------------------------------------- |
| `/`                 | `app/page.tsx`                   | The question page (`app/components/Chat.tsx`).  |
| `/how-it-works`     | `app/how-it-works/page.tsx`      | How it works, and how it was measured.          |
| `/research`         | `app/research/page.tsx`          | First Issue overview (health, totals, roster).  |
| `/research/explore` | `app/research/explore/page.tsx`  | Interactive graph + node detail.                |
| `/research/query`   | `app/research/query/page.tsx`    | Grounded retrieval evidence + subgraph.         |
| `/research/mena`    | `app/research/mena/page.tsx`     | Mena catalogue, Surface Mail issues by year.    |

The header and footer are presentation-only components (`app/components/AppHeader.tsx`,
`AppFooter.tsx`); data fetching lives in `lib/api.ts` and the view components.

## Backend contract

The question page (`lib/ask.ts`, `lib/web.ts`): `GET /api/health`, `POST /api/session` (the human check, on the
hosted site), `POST /api/ask`, `POST /api/chat`, `POST /api/chat/web` (the web part).
The explorer (`lib/types.ts` + `lib/api.ts`): `GET /api/overview`, `/api/graph`, `/api/graph/stamp/{cno}`,
`/api/node?node_id=`, `/api/examples`, `/api/mena/*`, and `POST /api/query`.

## The screen

One stylesheet (`app/globals.css`) and the repository's own font files. The page scrolls as a document; the bar
stays at the top (64 px, 56 px on a phone) and the question box at the foot.

- **The question box holds its tools:** the privacy link (on the first screen; in a conversation it stands at the
  foot of the conversations), the deep switch in a build that has it, and the button that sends. Empty, the box
  and the bar leave 765 px to read at 1858 x 958 and 677 px at 390 x 844 (`tests-e2e/screen.spec.ts` holds them
  to 750 and 650). The box grows with a long question up to 40 % of the visual viewport, which is what a phone's
  keyboard leaves in sight, and then scrolls inside.
- **Enter sends and Shift+Enter is a new line** where there is a keyboard and a mouse. Where the keyboard is on
  the screen (`(hover: none) and (pointer: coarse)`), Enter is a new line and only the button sends.
- **A side panel is beside the thread where that leaves the thread 560 px or more.** Where it would not, the
  panel covers the thread from the bar down, and the thread is `inert` until it closes (Esc, or its own button). The
  conversations stand beside from 1000 px, Evidence from 1200 px, and both together from 1540 px. Nothing ever
  floats over a thread that can still be reached. Up to 760 px the page's links are in the conversations
  panel, which is then the menu; the language is in the bar at every width, and nowhere else. Up to 900 px
  the bar's two buttons are signs with their names kept for a screen reader.
- **Stop.** While an answer is being made, "Stop" stands where the button that sends does, with a border and
  no fill. Pressed, the request is cancelled (`chat`'s `stop` signal, `lib/ask.ts`), the question stays in the
  thread with the step it was at and one line that says when it was stopped, and a link puts it back in the
  box. A stopped question is not kept in the browser, and the next question takes its place. The line promises
  nothing about the day's questions: the backend gives none back. The backend sees the closed response and
  begins no further step: the model call or the searches under way end by themselves, and no later search,
  opened page, grader, writer or check is asked for. A quick question's response begins with its evidence, so
  one stopped before that has made its rewriting call and its searches, the web search among them, and its
  answer is then not written. A stopped question counts against the visitor's limits as the question it was:
  nothing is given back. Tested with a made-up connection that closes; not looked at through the public
  service.
- **What is pressed is at least 44 x 44 px,** a source's mark inside the text excepted. The focus ring is 2 px,
  offset 2 px.
- **The page's foot** is under the frame, in the page's language: it is met at the end of the page, never
  between the thread and the box.

Not tested on a device: the cap of the box against a real phone's keyboard, and a real touch keyboard's Enter.
The browser tests emulate both.

## Pictures

The question page draws pictures from one figures host, named at build time by
`NEXT_PUBLIC_FIGURES_BASE` (https; unset, no picture is drawn). `lib/figures.ts` builds every address
as `<base>/<id>.png` from an id of 20 hex characters; nothing else in a response or a stored turn
becomes an address.

- **Figures of the cited pages.** The backend names a passage's figures by id, pixel size and class
  (`backend/README.md`, "Figures"). Inside the newest answer, one group per cited page: after the text of
  the first section that cites the page, or after the summary when no section does or the answer is one
  paragraph. Each figure once, no picture taller than 200 px; inside Evidence, at their own size under
  their passage. An older answer counts them. Nothing checks that a figure shows what a sentence says:
  a group stands where its page is cited, and says so.
- **Related pictures.** Under the newest answer, one strip of the figures of pages that were found and
  that the answer does not cite, under a heading that says so. At most eight, none taller than 120 px,
  each a button to its passage in Evidence; the strip scrolls sideways inside itself. A page is cited
  when any passage of it is, and a figure a cited page has is never in the strip. None found: no strip.
  Each picture says by itself that it is apart from the answer's sources: the dashed outline Evidence's
  graph uses for what was found and not cited, and a small tag on the picture, "not cited", which is in
  its button's name too. A cited page's figures, in the sections, carry neither.
  **On by default, with a switch:** a page built with `NEXT_PUBLIC_RELATED` set to `0`, `false`, `no` or
  `off` draws no strip and leaves no text of one; unset, the strip is drawn. No person of the field has
  looked at the strip, so it can be turned off without a change of code. The figures inside the sections
  have no setting. The browser tests run with it unset; one test (`tests-e2e/figures.spec.ts`) is for a
  build with it off, built and run with `NEXT_PUBLIC_RELATED=0`.
- **Pictures found by description.** Only when a reply holds `pictures_by_description`, which the backend
  sends with its `FIGURE_SEARCH` setting on (off by default; `backend/README.md`, "Figures"): a part of its
  own under the newest answer, after the related pictures and apart from them. These are not figures of
  pages the search found: the backend found them by comparing the question with a description that a model
  wrote of each picture, and the page is given no word of a description. At most eight, each once, never a
  picture that a passage of the evidence carries. No such key in the reply: nothing is drawn and none of
  its words (`tests-e2e/described.spec.ts`).
  - **The heading, the number and a button.** "Pictures found by description", how many pictures it holds,
    and a button in the page's own button style with a word, "Hide" when it is open and "Show" when it is
    closed ("Ocultar" / "Mostrar"), 44 px high at least, that says by itself whether it is expanded.
  - **Open when an answer is drawn, unless the build says closed.** A page built with
    `NEXT_PUBLIC_DESCRIBED_CLOSED` on (`1`, `true`, `yes`, `on`) draws it closed until the visitor presses
    "Show"; unset, it is open, as on a kept conversation that is opened again. The button closes and opens
    it in either build. Open is the maintainers' choice: no person of the field has looked at what this
    search returns, a question need not ask for a picture to get some, and nothing was measured. The
    browser tests run with the setting unset; one test is for a build with it on, built and run with
    `NEXT_PUBLIC_DESCRIBED_CLOSED=1`.
  - **When its pictures are asked of the figures host.** Open, the pictures are in the page, marked for
    lazy loading (`loading="lazy"`): the browser asks for them with no click, when it decides. In the
    tests' Chromium that is as soon as the answer is drawn, also with the strip well under the screen.
    Closed, they are not in the page and none is asked for.
  - **Columns, placed by the page.** The pictures stand in columns: two at a phone's width, up to four on a
    wider screen (as many columns of 160 px as there is room for), never a sideways scroll and no other
    view. The page places each picture itself (`describedPlaces`, `lib/figures.ts`; `DescribedColumns`,
    `TurnView.tsx`): the most similar is at the top of the first column, the second at the top of the
    next, and so across; a later picture goes under the column that is the shortest so far, the leftmost
    when several are. A column's height is counted from the width and the height the reply gives: each
    picture's height as it is drawn at that width of column, and the same room under each for its frame
    and one line of caption. So the same answer in the same room is placed the same way in any browser,
    whatever its fonts do. The order in the page's source stays the order of similarity: that is what a
    screen reader and the keyboard meet. Each picture's room is kept from the width and the height the
    reply gives, so nothing moves when a file arrives: how far down its column a picture stands is
    measured from the boxes as they are laid out, never from a file. A picture is never drawn wider than
    its column, taller than 320 px, or larger than its own pixels: a small crop stays small.
  - **Why the page places them.** In version 1.8.1 the list was CSS columns, and where a picture stood was
    the browser's balancing of them. One maintainer, looking at one answer on the public page, saw its
    eight pictures at times in the first two of four columns, with the other two empty. That was not
    reproduced in Playwright's WebKit or in Chromium and its cause is not established (`EVALUATION.md`,
    "Pictures found by description"). The page now leaves nothing to that balancing.
  - **Where it was drawn.** The browser tests run in headless Chromium, in CI too. With
    `OXCART_TEST_WEBKIT=1` the tests of this strip also run in Playwright's WebKit, which has to be
    installed first (`npx playwright install webkit`); CI does not. For version 1.8.2 they were run in
    both (WebKit 26.4 and 27.2). Playwright's WebKit is the engine of Safari and not Safari itself: no
    person has looked at the strip in Safari, on a phone or with a screen reader.
  - **Each picture** stands with its document and its page and nothing else, inside the dashed outline of
    what is not cited. It is not a button: no passage was found with it. No tag is drawn on it; its name
    for a screen reader still begins with "by description".
  - **Under the pictures, in small text.** When more pictures passed than are shown (the reply's
    `pictures_by_description_more`, or a list longer than the page draws): "The 8 most similar are shown;
    more similar pictures were found and are not shown.", with the number that is shown and no count of
    the others, which is not known. Then the caption: "Suggested by similarity between the question and a
    description of each picture generated by an AI model. They are not sources of the answer and may not
    match what was asked." The page no longer says that no person has checked the descriptions. That is
    still so (`EVALUATION.md`, "Pictures found by description").
- **The first screen's plate.** `<base>/first-screen.json`, a list of `{digest, width, height}` in order,
  read at run time: the set is changed on the host, with no build. Missing, malformed, or not there within
  two seconds: no plate, and the first screen is as it was.

- **The stored examples with their answers.** `<base>/stored-answers.json`, read once at build time by
  `scripts/store-examples.mjs` (a GET, no key): each chosen example with its evidence, the answer written
  for it once, the day it was asked, its level and its topic. The build writes what the page reads of it
  to `public/stored-examples.json`, which git ignores. A stored example then opens with its answer and its
  marks (stored answer and its day, level, topic, deep research), a question typed after it follows it,
  and "Ask it now, with a fresh search" asks it alone. A web page a stored answer cites is shown in
  Evidence with its title, its site, its link and the words quoted from it, and without the page's text,
  which the file does not hold; an e-mail address in a stored text reads `[e-mail]`. A stored passage
  carries its figures as a response's passage does, and they are drawn the same way. Absent or of another
  shape: the build's log says so, and the examples keep their evidence only, refreshed from the backend
  as before (`NEXT_PUBLIC_API_BASE` and `EXAMPLES_EVAL_KEY`). How the file is made: `docs/OPERATIONS.md`.

The browser tests route the host `https://figures.invalid`: build with
`NEXT_PUBLIC_FIGURES_BASE=https://figures.invalid` before `npx playwright test` against a built site.

## The web part

With the build setting `NEXT_PUBLIC_WEB` on (`1`, `true`, `yes`, `on`), an answer whose sources cover part of the
question, or none of it, can get a part written from a web search (`lib/web.ts`; backend: `backend/README.md`,
"The web step"). The chat reply then carries a ticket; once the answer is on screen the page sends the question as
it was searched, the answer's text and the ticket to `POST /api/chat/web`, once, and draws what comes back last in
the turn: the block, the line "A web search found nothing to add." under "not covered", or nothing. Titles, hosts
and sentences are text; an address becomes a link only after the page checks it again (https, no user name), with
`rel="noopener noreferrer"`, in a new tab. The web part is kept with its turn; its ticket is not, so a turn read
back from storage never asks again. A follow-up never sends it. The privacy text (the "Privacy" link) names the
web search services, Perplexity and Tavily, only in such a build.

Off (the default) a ticket is ignored, no request is made, and the page is what it was. The browser tests are built
with `NEXT_PUBLIC_WEB=1` (CI, `playwright.config.ts`); build and run them with `NEXT_PUBLIC_WEB=` (empty) to test
the off build: `tests-e2e/web.spec.ts` then runs its off tests and skips the others.

## The deep mode

With the build setting `NEXT_PUBLIC_DEEP` on (`1`, `true`, `yes`, `on`) the question box has a switch, "Deep
research", in both languages (`QuestionBox`, `app/components/ask/parts.tsx`). It is off at every load and turns itself
off once a deep question is sent: a deep question is asked for one at a time. A deep question sends
`"mode": "deep"` with the usual body of `POST /api/chat` (`lib/ask.ts`) and is marked "Deep research" in the
thread; a quick one sends no mode and, in such a build, is marked "Quick". Off (the default) there is no switch,
no mark, no request names a mode, and nothing else of the page changes: the whole of `tests-e2e/` but the deep
tests passes on a build with it empty.

- **The line under the switch** says "About 1 min, sometimes 2" and that the question counts as several of the
  day's. The time rests on fifteen deep answers and no more: the twelve questions of the second run, asked once
  each (40.9 to 77.7 s, 56.3 s at the median), and three asked once through the public service (56.3, 59.6 and
  105.2 s); [EVALUATION.md](../EVALUATION.md#the-deep-mode) has both. The page does not say how many questions a
  deep one counts as: that is a setting of the backend.

- **The steps and the seconds, in both modes.** The response's lines of progress (`plan`, `corpus`, `web`,
  `reading`, `writing`, `checking`) are drawn as a list while the answer is made, each with its state and the
  seconds from the start (`Steps`); a heartbeat keeps the wait alive and draws nothing. A response without such
  lines (an older backend) shows the wait as before. The steps are not kept with a turn.
- **The answer's text is drawn in one piece,** when the answer line arrives: after both checks.
- **"How it was made"** names the mode and, for a deep answer, the facets (as text), the searches of the stores and
  of the web, the pages opened, the sources of the question's own search (which always go to the writer: the ones
  a quick answer is written from), the other sources graded and kept, and the model that wrote it. These are kept
  with the turn; what does not have the shape the page expects is dropped when it is read back (`keepDeep`; an
  answer kept from before the floor has no such count and is shown as it was).
- **A refusal offers the quick mode.** Every refusal of a deep question has a code that starts with `deep_`; under
  its message the page shows a button that asks the same question in quick mode. The same when a deep answer
  failed or the response ended before its answer (`deep_failed`, `deep_cut`).
- **The waits.** A deep question's first line is waited for 90 s, any later line 45 s, and the whole response 540 s.
- **The privacy text** (the "Privacy" link) says what goes to which provider in deep mode, and "How it works" has
  a paragraph on it, only in such a build.

The browser tests are built with `NEXT_PUBLIC_DEEP=1` (CI, `playwright.config.ts`); build and run them with
`NEXT_PUBLIC_DEEP=` (empty) to test the off build: `tests-e2e/deep.spec.ts` then runs its off test and skips the others of that file.

## Marks on an answer

With the build setting `NEXT_PUBLIC_FEEDBACK` on (`1`, `true`, `yes`, `on`) every written answer, live or
stored, the newest and the older ones, has two buttons under it: thumbs up and thumbs down. Beside them,
before any click, one line says what sending stores. Without the setting there is no button, nothing is
sent, and the privacy paragraph and "How it works" say nothing of marks.

- **Thumbs up sends at once. Thumbs down sends nothing**: it opens six reasons to tick (a fact is wrong; the
  source does not say it; something important is missing; a picture is wrong or unrelated; not what I asked;
  other) and a note of at most 500 characters, and "Send" sends. A new mark on the same answer replaces the
  first. A send that fails says so, and says that nothing was stored.
- **Where it goes.** `POST /feedback` on the page's own origin, without credentials: a function of the page's
  host (`functions/feedback.ts`, a Cloudflare Pages Function) that stores one row in a database bound to the
  host's project. The backend is not asked and keeps nothing, so a mark works while the backend sleeps.
- **What is sent, and stored** (`lib/feedback.ts`, `feedbackBody`): the question; the answer as shown (its
  sentences, each with the ids of its sources, and what each id names: an issue's id, a document and page, a
  web page's address); its mode, its writer and its language; whether it is a stored example; whether the
  question followed another in its conversation (yes or no: a follow-up's row is otherwise misread, and no
  text of the other question or answer is sent); the mark, the reasons, the note; the commit the page was
  built from. The function adds the day. Nothing else: no
  address, no session, no cookie, nothing of the conversation around the answer, no text of the evidence.
  E-mail addresses in every stored text are replaced by `[e-mail]` first.
- **The key.** The page makes a random value for one answer and keeps it with the turn in the browser, so that
  a changed mark replaces the first. It names an answer, not a visitor: two answers' keys have nothing in common.
- **The limits, with no secret:** the request must name the page's own origin; the body is at most 32,000
  bytes and each part has its size; a UTC day takes 300 new rows and the table 5,000. They bound what the
  store can be made to hold. They do not prove that a person sent a mark: a program that names the origin
  can send one.
- **No model is trained on the marks**, and none is given a note unread: a note is a stranger's text. The
  page never reads a row back and never shows a note. The maintainers read the marked answers to make test
  questions and fixes (`docs/OPERATIONS.md`, "Marks on answers").
- **The static site.** The hosted build writes `out/_routes.json`, which hands `/feedback` and nothing else
  to a function; the host's `_headers` file does not reach a function's response, so the function sets its
  own headers. The page's content security policy already allows a request to its own origin.

The browser tests are built with `NEXT_PUBLIC_FEEDBACK=1` and mock the route (`tests-e2e/feedback.spec.ts`);
the function is tested with made-up requests against SQLite in memory, made from the table's own file
(`tests-e2e/feedback-function.spec.ts`). Not tested: the function on the host, with its real database.

## Tests

```bash
npx playwright install chromium   # one-time browser download
npx playwright test               # the question page's tests in tests-e2e/, the backend mocked; CI runs these
npx playwright test --config=playwright.shadow.config.ts   # the explorer's tests in tests/ (needs both servers running)
```
