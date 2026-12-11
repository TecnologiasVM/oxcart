import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ANSWER, CALLS, STRUCTURED, ask, box, mock, newest, noOverflow, panel, seed } from "./helpers";
import { keepDeep, keepProgress, keepWebSearch, tidyWritten } from "../lib/ask";
import type { WrittenAnswer } from "../lib/ask";

/*
 * The two modes (the backend's DEEP_MODE, this build's NEXT_PUBLIC_DEEP) and the lines of progress of both, with
 * the backend mocked in the browser. No network, no window. Every text, name, host and address is made up.
 *
 * What is held here: the choice by the box, quick by default; a question asked in the deep mode says so in its
 * request and a quick one names no mode; while an answer is made the page shows the steps the service names,
 * each with seconds; a deep answer carries its tag and "How this answer was made" names the mode, the parts of
 * the question, the searches, the pages opened and the model; a refusal of the deep mode, a deep answer that
 * failed and a connection that ended early each offer the same question in the quick mode; the privacy
 * paragraph says what goes to which provider in the deep mode. All of it is text, never markup.
 *
 * Which build: built with NEXT_PUBLIC_DEEP on (CI, playwright.config.ts) the choice is on the page; built and
 * run with NEXT_PUBLIC_DEEP empty it is not, and no request ever names a mode.
 */
const on = (raw: string | undefined) => ["1", "true", "yes", "on"].includes((raw ?? "").trim().toLowerCase());
const DEEP_BUILD = on(process.env.NEXT_PUBLIC_DEEP ?? "1");

const NOTE = {
  search: "advanced", why: null, returned: 15, read: 3, dropped: { unusable: 1, site: 2, gate: 4 }, credits: 6, seconds: 4.2,
  searches: 3, opened: 2, extract_credits: 2,
};
const STEPS_DONE = {
  plan: "ok", facets: ["The printing", "The <i>varieties</i>", "Its use"], rounds: 1, corpus_searches: 4, opened: 2,
  floor: 8, graded: 31, grader: "ok", kept: 22, to_writer: 14, search_credits: 6, extract_credits: 2,
};
const DEEP_ANSWER = { ...STRUCTURED, mode: "deep", deep: STEPS_DONE, web_search: NOTE, writer: { model: "claude-haiku-5-5" } };
const DEEP_CALLS = [
  { purpose: "rewrite", state: "ok", input_tokens: 300, output_tokens: 40, seconds: 0.8 },
  { purpose: "plan", state: "ok", input_tokens: 400, output_tokens: 300, seconds: 2.1 },
  { purpose: "grade", state: "ok", input_tokens: 9000, output_tokens: 500, seconds: 5.5 },
  { purpose: "write", state: "ok", input_tokens: 21000, output_tokens: 5200, seconds: 41.0 },
  { purpose: "verify", state: "ok", input_tokens: 9000, output_tokens: 900, seconds: 12.0 },
];
const progress = (step: string, state: string, seconds: number, more: object = {}) => ({ type: "progress", step, state, seconds, ...more });
const BEFORE_THE_EVIDENCE = [
  progress("plan", "start", 0.3), progress("plan", "done", 2.4, { facets: 3 }),
  progress("corpus", "start", 2.4), progress("web", "start", 2.4), progress("corpus", "done", 5.1), progress("web", "done", 6.8),
  progress("reading", "start", 6.9), { type: "heartbeat", seconds: 16.9 }, progress("reading", "done", 21.2),
];
const AFTER_IT = [
  progress("writing", "start", 21.3), { type: "heartbeat", seconds: 31.3 }, progress("writing", "done", 62.0),
  progress("checking", "start", 62.0), progress("checking", "done", 74.5, { removed: 2 }),
];
const text = (lines: object[]) => lines.map((line) => JSON.stringify(line)).join("\n") + "\n";
const DEEP_LINES = text([...BEFORE_THE_EVIDENCE, { type: "evidence", rewritten: false, evidence: ANSWER }, ...AFTER_IT,
  { type: "answer", answer: DEEP_ANSWER, calls: DEEP_CALLS }]);

/** The chat route answered with these lines; what each request carried is kept in the returned list. */
async function chatGives(page: Page, body: (sent: Record<string, unknown>) => string | { status: number; json: object }) {
  const sent: Record<string, unknown>[] = [];
  await page.route("**/api/chat", (route) => {
    const data = route.request().postDataJSON() as Record<string, unknown>;
    sent.push(data);
    const reply = body(data);
    if (typeof reply === "string") return route.fulfill({ contentType: "application/x-ndjson", body: reply });
    return route.fulfill({ status: reply.status, json: reply.json, headers: reply.status === 429 ? { "Retry-After": "30" } : {} });
  });
  return sent;
}

/** The chat route answered by a stream the test drives: each call of window.__next() sends the next piece. */
async function stepped(page: Page, pieces: string[]) {
  await page.addInitScript((parts) => {
    const real = window.fetch.bind(window);
    const w = window as unknown as { __next?: () => void };
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.endsWith("/api/chat")) return real(input, init);
      const enc = new TextEncoder();
      const left = [...parts];
      const body = new ReadableStream({
        start(c) {
          w.__next = () => {
            const piece = left.shift();
            if (piece !== undefined) c.enqueue(enc.encode(piece));
            if (!left.length) c.close();
          };
        },
      });
      return new Response(body, { status: 200, headers: { "Content-Type": "application/x-ndjson" } });
    };
  }, pieces);
}
/** The next piece: once the page has made its request (the human check comes first), which is when the stream exists. */
async function next(page: Page) {
  await page.waitForFunction(() => typeof (window as unknown as { __next?: () => void }).__next === "function");
  await page.evaluate(() => (window as unknown as { __next: () => void }).__next());
}

test.describe("a build that offers the deep mode", () => {
  test.skip(!DEEP_BUILD, "built with NEXT_PUBLIC_DEEP off: the test of the off build runs instead");

  test("deep research is a switch by the box, off by default; a question says its mode, and the switch turns itself off once a deep one is sent", async ({ page }) => {
    await mock(page);
    const sent = await chatGives(page, (data) => (data.mode === "deep" ? DEEP_LINES : text([
      { type: "evidence", rewritten: false, evidence: ANSWER }, { type: "answer", answer: STRUCTURED, calls: CALLS }])));
    await page.goto("/");
    const choice = page.getByRole("switch", { name: "Deep research" });
    await expect(choice).toBeVisible();
    await expect(choice).toHaveAttribute("aria-checked", "false");
    await expect(page.getByTestId("mode-hint")).toHaveCount(0);
    // on the first screen, turning it on says under the box what it does and what it costs; off, the words go
    await choice.click();
    await expect(choice).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("mode-hint")).toContainText("counts as several questions");
    // on, it is outlined in navy on a tint: never filled, the button that sends stays the only filled control
    const look = await choice.evaluate((el) => {
      const c = getComputedStyle(el);
      return [c.borderTopColor, c.color, c.backgroundColor];
    });
    expect(look).toEqual(["rgb(30, 58, 107)", "rgb(30, 58, 107)", "rgba(30, 58, 107, 0.07)"]);
    await choice.click();
    await expect(page.getByTestId("mode-hint")).toHaveCount(0);
    await ask(page, "A made-up question?");
    await expect(newest(page).getByTestId("written-answer")).toBeVisible();
    await expect(newest(page).getByTestId("deep-tag")).toHaveCount(0);
    await expect(newest(page).getByTestId("quick-tag")).toHaveText("Quick");            // the question keeps its mode in its label
    expect(sent[0]).toEqual({ question: "A made-up question?", thread: [] });          // no mode: the request of every version

    // the switch is by the box of the thread too; on, one line under it says what a deep question takes
    await expect(page.getByTestId("deep-note")).toHaveCount(0);
    await choice.click();
    await expect(page.getByTestId("deep-note")).toHaveText("About 1 min, sometimes 2 · counts as several of the day's questions");
    const note = (await page.getByTestId("deep-note").boundingBox())!;
    const sw = (await choice.boundingBox())!;
    expect(note.y).toBeGreaterThanOrEqual(sw.y + sw.height - 1);                       // under the switch it explains
    await ask(page, "Another made-up question?");
    await expect(newest(page).getByTestId("deep-tag")).toHaveText("Deep research");
    await expect(newest(page).getByTestId("written-answer")).toBeVisible();
    expect(sent[1].mode).toBe("deep");
    // one deep question was asked for: the next one is quick again unless the visitor says otherwise
    await expect(choice).toHaveAttribute("aria-checked", "false");
    await expect(page.getByTestId("deep-note")).toHaveCount(0);
    await ask(page, "A third made-up question?");
    await expect(page.getByTestId("turn")).toHaveCount(3);
    await expect(newest(page).getByTestId("written-answer")).toBeVisible();
    expect(sent[2].mode).toBeUndefined();
    await noOverflow(page, "the thread with the choice of mode");
    await page.setViewportSize({ width: 360, height: 740 });
    await noOverflow(page, "the choice of mode on a phone");
  });

  test("while a deep answer is made the page shows each step the service names, with seconds", async ({ page }) => {
    await mock(page);
    await stepped(page, [
      text(BEFORE_THE_EVIDENCE.slice(0, 2)), text(BEFORE_THE_EVIDENCE.slice(2, 4)), text(BEFORE_THE_EVIDENCE.slice(4)),
      text([{ type: "evidence", rewritten: false, evidence: ANSWER }, ...AFTER_IT.slice(0, 1)]),
      text([...AFTER_IT.slice(1), { type: "answer", answer: DEEP_ANSWER, calls: DEEP_CALLS }]),
    ]);
    await page.goto("/");
    await page.getByTestId("deep-switch").click();
    await ask(page, "A made-up question?");
    const turn = newest(page);
    await expect(turn.getByTestId("deep-tag")).toBeVisible();          // the tag is there before any line comes
    await next(page);
    const steps = turn.getByTestId("step");
    await expect(steps).toHaveCount(1);
    await expect(steps.first()).toHaveText("Question planned 2 s");
    await next(page);
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(1)).toHaveAttribute("data-state", "start");
    await expect(steps.nth(1)).toContainText("Searching the catalogue and the literature…");
    await expect(steps.nth(2)).toContainText("Searching the web…");
    await expect(turn.getByTestId("step-seconds").first()).toHaveText(/^\d+ s$/);
    await next(page);
    await expect(steps).toHaveCount(4);
    await expect(steps.nth(1)).toHaveText("Catalogue and literature searched 5 s");
    await expect(steps.nth(3)).toHaveText("Pages read, sources chosen 21 s");
    await expect(turn.getByTestId("evidence-button")).toHaveCount(0);  // no evidence yet: the sources are being chosen
    await next(page);
    // the evidence is here: its button is, and the steps go on under "Answer"
    await expect(turn.getByTestId("evidence-button")).toBeVisible();
    await expect(turn.getByTestId("writing").getByTestId("step")).toHaveCount(5);
    await expect(turn.getByTestId("writing").getByTestId("step").last()).toContainText("Writing the answer…");
    await next(page);
    await expect(turn.getByTestId("written-answer")).toBeVisible();
    await expect(turn.getByTestId("steps")).toHaveCount(0);            // the answer took their place, in one piece
    await expect(turn.getByTestId("answer-summary")).toContainText("The test issue was placed on sale on 20 September 1889.");
  });

  test("a quick answer shows its steps too, and is the answer it was", async ({ page }) => {
    await mock(page);
    const early = [progress("corpus", "start", 0.2), progress("corpus", "done", 2.6, { cards: 1, passages: 1 }), progress("web", "start", 0.3),
      progress("web", "done", 2.7, { pages: 0 }), { type: "evidence", rewritten: false, evidence: ANSWER }, progress("writing", "start", 2.7)];
    await stepped(page, [text(early), text([progress("writing", "done", 9.0), progress("checking", "start", 9.0), { type: "heartbeat", seconds: 19.0 },
      progress("checking", "done", 13.4), { type: "answer", answer: STRUCTURED, calls: CALLS }])]);
    await page.goto("/");
    await ask(page, "A made-up question?");
    await next(page);
    const steps = newest(page).getByTestId("writing").getByTestId("step");
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(0)).toHaveText("Catalogue and literature searched 3 s");
    await expect(steps.nth(1)).toHaveText("Web searched 3 s");
    await expect(steps.nth(2)).toContainText("Writing the answer…");
    await next(page);
    await expect(newest(page).getByTestId("written-answer")).toBeVisible();
    await expect(newest(page).getByTestId("deep-tag")).toHaveCount(0);
  });

  test("How this answer was made names the mode, the parts of the question, the searches, the pages opened and the model", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mock(page);
    await chatGives(page, () => DEEP_LINES);
    await page.goto("/");
    await page.getByTestId("deep-switch").click();
    await ask(page, "A made-up question?");
    await newest(page).getByTestId("evidence-button").click();
    await page.getByTestId("tab-made").click();
    const made = panel(page);
    await expect(made.getByTestId("made-mode")).toHaveText("Mode: deep research.");
    // the names of the parts are a model's text: drawn as text, never as markup
    await expect(made.getByTestId("deep-facets")).toHaveText("The printing · The <i>varieties</i> · Its use");
    await expect(made.getByTestId("deep-facets").locator("i")).toHaveCount(0);
    await expect(made.getByTestId("deep-searches")).toHaveText("4 searches of the catalogue and the literature; 3 web searches.");
    await expect(made.getByTestId("deep-rounds")).toHaveCount(0);
    await expect(made.getByTestId("web-ran")).toHaveText("3 web searches ran, with queries made from the question.");
    await expect(made.getByTestId("web-pages")).toHaveText("15 pages returned; 3 given to the model that writes.");
    await expect(made.getByTestId("web-opened")).toHaveText("2 pages opened whole.");
    await expect(made.getByTestId("deep-floor")).toHaveText(
      "The 8 sources found by the question's own search, the ones a quick answer is written from, always go to the model that writes.");
    await expect(made.getByTestId("deep-graded")).toHaveText(
      "31 more sources read by a model that drops what is off the question or repeated; 22 kept; 14 given to the model that writes in all.");
    await expect(made.getByTestId("deep-not-graded")).toHaveCount(0);
    await expect(made.getByTestId("written-by")).toHaveText("Written by Claude Haiku 5.5.");
    // the steps stand in the order they were taken
    expect(await made.locator("ol.made > li").evaluateAll((all) => all.map((el) => el.querySelector("h4")?.textContent))).toEqual(
      ["Query rewriting", "Planned", "Searched", "Web searched", "Sources read and chosen", "Written", "Citations checked"]);
    await noOverflow(page, "how a deep answer was made");
  });

  test("a deep answer read back from this browser keeps its tag and its steps; a quick one says quick", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const noPlan = { ...DEEP_ANSWER, deep: { ...STEPS_DONE, plan: "timeout", facets: [], rounds: 2, grader: "timeout" } };
    await seed(page, [{ question: "A first made-up question?", written: STRUCTURED }, { question: "A made-up question?", written: noPlan, calls: DEEP_CALLS }]);
    await mock(page);
    await page.goto("/");
    await expect(newest(page).getByTestId("deep-tag")).toBeVisible();
    await expect(page.getByTestId("turn").first().getByTestId("deep-tag")).toHaveCount(0);
    await newest(page).getByTestId("evidence-button").click();
    await page.getByTestId("tab-made").click();
    await expect(panel(page).getByTestId("deep-no-plan")).toHaveText("No plan could be made, so the question was searched as it was asked.");
    await expect(panel(page).getByTestId("deep-rounds")).toHaveText("The parts with nothing found were searched once more.");
    await expect(panel(page).getByTestId("deep-not-graded")).toBeVisible();
    await page.getByTestId("turn").first().getByTestId("evidence-button").click();
    await page.getByTestId("tab-made").click();
    await expect(panel(page).getByTestId("made-mode")).toHaveText("Mode: quick.");
    await expect(panel(page).getByTestId("step-plan")).toHaveCount(0);
  });

  for (const [code, message] of [
    ["deep_busy", "Deep research is busy with other questions right now. Try again in a minute, or ask in quick mode."],
    ["deep_visitor_daily_limit", "You have reached today's limit of deep research questions. You can still ask in quick mode."],
    ["deep_limit", "A deep research question counts as several questions, and your limit has no room for it now. You can ask in quick mode."],
  ]) {
    test(`a deep question refused with ${code} says so and offers the quick mode, which answers`, async ({ page }) => {
      await mock(page);
      const sent = await chatGives(page, (data) => (data.mode === "deep"
        ? { status: 429, json: { error: code, message: "A message of the backend." } }
        : text([{ type: "evidence", rewritten: false, evidence: ANSWER }, { type: "answer", answer: STRUCTURED, calls: CALLS }])));
      await page.goto("/");
      await page.getByTestId("deep-switch").click();
      await ask(page, "A made-up question?");
      await expect(newest(page).getByTestId("turn-error")).toHaveText(`!${message}`);
      await expect(box(page)).toBeEnabled();                             // a deep limit does not close the box
      await newest(page).getByTestId("ask-quick").click();
      await expect(newest(page).getByTestId("written-answer")).toBeVisible();
      await expect(page.getByTestId("turn")).toHaveCount(1);             // the refused turn gave way to the asked one
      expect(sent.map((data) => data.mode)).toEqual(["deep", undefined]);
      await expect(page.getByTestId("deep-switch")).toHaveAttribute("aria-checked", "false");   // it turned itself off when the deep question was sent
    });
  }

  test("a deep answer that failed, an error line and a connection that ended early each say so and offer the quick mode", async ({ page }) => {
    await mock(page);
    let reply = text([...BEFORE_THE_EVIDENCE.slice(0, 2), { type: "answer", answer: { state: "failed", mode: "deep" }, calls: [] }]);
    await chatGives(page, () => reply);
    await page.goto("/");
    await page.getByTestId("deep-switch").click();
    await ask(page, "A made-up question?");
    await expect(newest(page).getByTestId("turn-error")).toContainText("The deep research could not be finished this time.");
    await expect(newest(page).getByTestId("ask-quick")).toBeVisible();
    // the stores did not answer: the refusal every question gets, with no offer of another mode
    reply = text([...BEFORE_THE_EVIDENCE.slice(0, 3), { type: "error", error: "stores_unavailable", message: "A message of the backend." }]);
    await page.getByTestId("deep-switch").click();                       // it turned itself off when the last one was sent
    await ask(page, "A made-up question?");
    await expect(newest(page).getByTestId("turn-error")).toContainText("Neither the catalogue nor the literature could be reached.");
    await expect(newest(page).getByTestId("ask-quick")).toHaveCount(0);
    // the stream ended after some steps, with no evidence and no answer: a host can cut a long request
    reply = text(BEFORE_THE_EVIDENCE.slice(0, 5));
    await page.getByTestId("deep-switch").click();
    await ask(page, "A made-up question?");
    await expect(newest(page).getByTestId("turn-error")).toContainText("The connection ended before the deep research was finished.");
    await expect(newest(page).getByTestId("ask-quick")).toBeVisible();
    await expect(box(page)).toHaveValue("A made-up question?");          // the question is back in the box
  });

  test("a deep stream that ends after its evidence keeps the evidence and says no answer was written", async ({ page }) => {
    await mock(page);
    await chatGives(page, () => text([...BEFORE_THE_EVIDENCE, { type: "evidence", rewritten: false, evidence: ANSWER }, ...AFTER_IT.slice(0, 2)]));
    await page.goto("/");
    await page.getByTestId("deep-switch").click();
    await ask(page, "A made-up question?");
    await expect(newest(page).getByTestId("no-written-answer")).toBeVisible();
    await expect(newest(page).getByTestId("evidence-button")).toBeVisible();
    await expect(newest(page).getByTestId("steps")).toHaveCount(0);
  });

  test("the words of the choice, the steps and the refusal are in Spanish on the Spanish page", async ({ page }) => {
    await mock(page);
    await stepped(page, [text(BEFORE_THE_EVIDENCE.slice(0, 3)), text([{ type: "heartbeat", seconds: 12.4 }])]);
    await page.goto("/");
    await page.getByTestId("lang-toggle").click();
    const choice = page.getByRole("switch", { name: "Investigación profunda" });
    await expect(choice).toHaveAttribute("aria-checked", "false");
    await choice.click();
    await expect(page.getByTestId("mode-hint")).toContainText("cuenta como varias preguntas");
    await ask(page, "¿Una pregunta inventada?");
    await next(page);
    await expect(newest(page).getByTestId("deep-tag")).toHaveText("Investigación profunda");
    await expect(newest(page).getByTestId("step").first()).toHaveText("Pregunta planificada 2 s");
    await expect(newest(page).getByTestId("step").nth(1)).toContainText("Buscando en el catálogo y la literatura…");
    await next(page);
    // that piece was the last: the stream ended with no evidence
    await expect(newest(page).getByTestId("turn-error")).toContainText("La conexión terminó antes de que acabara la investigación profunda.");
    await expect(newest(page).getByTestId("ask-quick")).toHaveText("Preguntar en modo rápido");
  });

  test("the privacy paragraph and How it works say what the deep mode sends to which provider", async ({ page }) => {
    await mock(page);
    await page.goto("/");
    await page.getByTestId("privacy-link").click();
    const full = page.getByTestId("privacy-full");
    await expect(full).toContainText("In deep research mode, a model at Anthropic first writes a plan from your question as it was searched");
    await expect(full).toContainText("Only those queries (without a plan, the quick mode's) go to Perplexity and to Tavily, and to Tavily the addresses of the pages to open whole");
    await expect(full).toContainText("nothing that identifies you");
    await page.goto("/how-it-works");
    await expect(page.getByTestId("how-deep")).toContainText("Deep research: a second mode, turned on by a switch in the question box, for one question at a time.");
    await expect(page.getByTestId("how-privacy")).toContainText("In deep research mode");
  });
});

test.describe("a build without the deep mode", () => {
  test.skip(DEEP_BUILD, "built with NEXT_PUBLIC_DEEP on: run with NEXT_PUBLIC_DEEP empty, after a build with it empty");

  test("no switch is drawn, no request names a mode, nothing of the deep mode is said, and nothing else changes", async ({ page }) => {
    await mock(page);
    const sent = await chatGives(page, () => text([{ type: "evidence", rewritten: false, evidence: ANSWER }, { type: "answer", answer: STRUCTURED, calls: CALLS }]));
    await page.goto("/");
    await expect(page.getByTestId("deep-switch")).toHaveCount(0);
    await expect(page.getByRole("switch")).toHaveCount(0);
    // the box is the same box: the privacy link at the left of its row, the button that sends at the right
    await expect(page.getByTestId("send")).toBeVisible();
    await page.getByTestId("privacy-link").click();
    await expect(page.getByTestId("privacy-full")).not.toContainText("deep research");
    await page.getByTestId("privacy-close").click();
    await ask(page, "A made-up question?");
    await expect(newest(page).getByTestId("written-answer")).toBeVisible();
    expect(sent[0]).toEqual({ question: "A made-up question?", thread: [] });
    await expect(page.getByTestId("deep-switch")).toHaveCount(0);
    await expect(page.getByTestId("deep-note")).toHaveCount(0);
    // with one mode there is none to name: the question's label says "Your question" and no more
    await expect(newest(page).getByTestId("quick-tag")).toHaveCount(0);
    await expect(newest(page).locator(".turn__q .label")).toHaveText("Your question");
    await newest(page).getByTestId("evidence-button").click();
    await page.getByTestId("tab-made").click();
    await expect(panel(page).getByTestId("made-mode")).toHaveCount(0);
    await page.goto("/how-it-works");
    await expect(page.getByTestId("how-deep")).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- what the page keeps of a reply (any build)
test("what the deep steps did is kept only when it is of its shape", () => {
  expect(keepDeep(STEPS_DONE)).toEqual({
    plan: "ok", facets: STEPS_DONE.facets, rounds: 1, corpus_searches: 4, opened: 2, graded: 31, kept: 22, to_writer: 14, grader: "ok", floor: 8 });
  // an answer kept from before the floor has none, and one that is not a count is not kept
  expect(keepDeep({ ...STEPS_DONE, floor: undefined })).not.toHaveProperty("floor");
  expect(keepDeep({ ...STEPS_DONE, floor: "8" })).not.toHaveProperty("floor");
  expect(keepDeep({ ...STEPS_DONE, grader: undefined })).not.toHaveProperty("grader");
  for (const bad of [null, "deep", { ...STEPS_DONE, facets: "three" }, { ...STEPS_DONE, facets: [1, 2, 3] }, { ...STEPS_DONE, plan: "<b>ok</b>" },
    { ...STEPS_DONE, facets: Array(7).fill("A part") }, { ...STEPS_DONE, facets: ["x".repeat(81)] }, { ...STEPS_DONE, graded: -1 },
    { ...STEPS_DONE, kept: "22" }, { ...STEPS_DONE, rounds: 1.5 }]) {
    expect(keepDeep(bad)).toBeNull();
  }
});

test("a line of progress is kept only when it names a step the page knows", () => {
  expect(keepProgress({ type: "progress", step: "plan", state: "done", seconds: 2.4, facets: 3 })).toEqual({ step: "plan", state: "done", seconds: 2.4 });
  expect(keepProgress({ step: "writing", state: "start", seconds: "soon" })).toEqual({ step: "writing", state: "start", seconds: 0 });
  for (const bad of [null, {}, { step: "dreaming", state: "start", seconds: 1 }, { step: "plan", state: "half", seconds: 1 }, { step: 3, state: "done" }]) {
    expect(keepProgress(bad)).toBeNull();
  }
});

test("a written answer keeps the deep mode's word and note only when they are what the backend sends", () => {
  const kept = tidyWritten(DEEP_ANSWER as unknown as WrittenAnswer);
  expect(kept.mode).toBe("deep");
  expect(kept.deep?.facets).toEqual(STEPS_DONE.facets);
  expect(kept.web_search).toMatchObject({ searches: 3, opened: 2 });
  expect(kept.web_search).not.toHaveProperty("extract_credits");
  expect(keepWebSearch({ ...NOTE, searches: -1, opened: "two" })).toEqual({ search: "advanced", why: null, returned: 15, read: 3,
    dropped: { unusable: 1, site: 2, gate: 4, repeated: 0, per_site: 0 } });
  // the services that searched, when the backend names them
  expect(keepWebSearch({ ...NOTE, providers: ["tavily", "perplexity"] })?.providers).toEqual(["tavily", "perplexity"]);
  // another word for the mode is not kept, and a note without the mode is not either
  expect(tidyWritten({ ...DEEP_ANSWER, mode: "deeper" } as unknown as WrittenAnswer)).not.toHaveProperty("mode");
  expect(tidyWritten({ ...DEEP_ANSWER, mode: "deeper" } as unknown as WrittenAnswer)).not.toHaveProperty("deep");
  expect(tidyWritten({ ...STRUCTURED, deep: STEPS_DONE } as unknown as WrittenAnswer)).not.toHaveProperty("deep");
  expect(tidyWritten({ ...DEEP_ANSWER, deep: { ...STEPS_DONE, facets: "three" } } as unknown as WrittenAnswer)).not.toHaveProperty("deep");
});
