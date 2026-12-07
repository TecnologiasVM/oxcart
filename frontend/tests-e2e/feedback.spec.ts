import { test, expect, Page } from "@playwright/test";
import { feedbackOn } from "../lib/feedback";
import { ANSWER, ISSUE, STRUCTURED, WRITTEN, ask, mock, newest, noOverflow, seed } from "./helpers";

/*
 * The marks on an answer: thumbs up, thumbs down with its reasons and its note, the line that says what sending
 * stores, what is sent, and a send that fails. The route the marks go to (the function of the page's host,
 * functions/feedback.ts, tested in feedback-function.spec.ts) is mocked here: nothing is stored anywhere.
 * Every question, answer and note is made up.
 *
 * The site under test must be built with NEXT_PUBLIC_FEEDBACK on (the CI workflow and playwright.config.ts set
 * it). A build without it is tested by building and running the tests with NEXT_PUBLIC_FEEDBACK empty.
 */
const FEEDBACK_BUILD = feedbackOn(process.env.NEXT_PUBLIC_FEEDBACK ?? "1");
const SAY = "Sending a mark stores this question and this answer as shown, with your mark and the day, and nothing about you. The maintainers read marked answers; no model is trained on them.";

type Got = { url: string; method: string; body: Record<string, unknown>; headers: Record<string, string> };
/** The function's route, mocked: every mark sent is kept for the test, and answered as told. */
async function store(page: Page, answer: () => { status: number; json?: object } = () => ({ status: 200, json: { ok: true, replaced: false } })) {
  const got: Got[] = [];
  await page.route("**/feedback", (route) => {
    const request = route.request();
    got.push({ url: request.url(), method: request.method(), body: JSON.parse(request.postData() ?? "{}"), headers: request.headers() });
    const said = answer();
    return route.fulfill({ status: said.status, json: said.json ?? { ok: false, error: "made_up" } });
  });
  return got;
}
const marks = (page: Page) => newest(page).getByTestId("feedback");

test.describe("a build that offers the marks", () => {
  test.skip(!FEEDBACK_BUILD, "built with NEXT_PUBLIC_FEEDBACK off: the test of the off build runs instead");

  test("thumbs up and thumbs down stand under a live answer, with the line that says what sending stores, and nothing is sent before a click", async ({ page }) => {
    await mock(page, { written: WRITTEN });
    const got = await store(page);
    await page.goto("/");
    // the privacy text says it, before any question
    await page.getByTestId("privacy-link").click();
    await expect(page.getByTestId("privacy-full")).toContainText("A mark on an answer (thumbs up or down) is stored only when you send one");
    await expect(page.getByTestId("privacy-full")).toContainText("not by the server that answers, which still keeps nothing");
    await expect(page.getByTestId("privacy-full")).toContainText("No model is trained on it");
    await page.getByTestId("privacy-close").click();
    await ask(page, "When was the test issue placed on sale?");
    await expect(marks(page)).toBeVisible();
    await expect(marks(page).getByTestId("feedback-up")).toHaveText("Useful");
    await expect(marks(page).getByTestId("feedback-down")).toHaveText("Something is wrong");
    await expect(marks(page).getByTestId("feedback-say")).toHaveText(SAY);
    // under the answer: after its Evidence button
    const button = (await newest(page).getByTestId("evidence-button").boundingBox())!;
    expect((await marks(page).boundingBox())!.y).toBeGreaterThanOrEqual(button.y + button.height);
    for (const name of ["feedback-up", "feedback-down"]) {
      const b = (await marks(page).getByTestId(name).boundingBox())!;
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
      await expect(marks(page).getByTestId(name)).toHaveAttribute("aria-pressed", "false");
    }
    await page.waitForTimeout(300);
    expect(got).toEqual([]);
    for (const width of [360, 820, 1100, 1280, 1440, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      await noOverflow(page, `marks, ${width}`);
    }
  });

  test("thumbs up sends at once: the question, the answer as shown with its sources' ids, and nothing else", async ({ page }) => {
    await mock(page, { written: WRITTEN });
    const got = await store(page);
    const chats: string[] = [];
    page.on("request", (r) => /\/api\/(chat|ask)$/.test(r.url()) && chats.push(r.url()));
    await page.goto("/");
    await ask(page, "When was the test issue placed on sale?");
    await expect(marks(page)).toBeVisible();
    const before = chats.length;
    await marks(page).getByTestId("feedback-up").click();
    await expect(marks(page).getByTestId("feedback-state")).toHaveText("Sent. Thank you. A new mark on this answer replaces this one.");
    await expect(marks(page).getByTestId("feedback-up")).toHaveAttribute("aria-pressed", "true");
    await expect(marks(page).getByTestId("feedback-down")).toHaveAttribute("aria-pressed", "false");
    expect(got).toHaveLength(1);
    expect(got[0].method).toBe("POST");
    expect(new URL(got[0].url).origin).toBe(new URL(page.url()).origin);        // the page's own origin, never the backend
    expect(new URL(got[0].url).pathname).toBe("/feedback");
    const { key, ...body } = got[0].body;
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(body).toEqual({
      mark: "up", reasons: [], note: "", question: "When was the test issue placed on sale?", lang: "", mode: "quick", writer: "", stored: false, stored_day: "", follow_up: false,
      answer: {
        sentences: [
          { text: "The test issue was placed on sale on 20 September 1889.", sources: ["1"] },
          { text: "A test document says the same.", sources: ["2"] },
        ],
        sources: [{ id: "1", kind: "issue", ref: ISSUE.issue_id }, { id: "2", kind: "passage", ref: "A TEST DOCUMENT, page 12" }],
      },
      commit: "",
    });
    // no cookie, no session, no text of the evidence
    expect(got[0].headers.cookie).toBeUndefined();
    expect(Object.keys(got[0].headers).filter((h) => /session|authorization|oxcart/i.test(h))).toEqual([]);
    expect(JSON.stringify(got[0].body)).not.toContain(ANSWER.passages[0].text);
    expect(chats.length).toBe(before);                                           // a mark asks nothing of the backend
    // kept with the turn in this browser: after a reload the button shows the mark, and nothing is sent again
    await page.reload();
    await expect(marks(page).getByTestId("feedback-up")).toHaveAttribute("aria-pressed", "true");
    await expect(marks(page).getByTestId("feedback-state")).toBeEmpty();
    expect(got).toHaveLength(1);
  });

  test("thumbs down opens six reasons and a note of at most 500 characters, sends on Send, and a changed mark carries the same key", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mock(page, { written: STRUCTURED });
    const got = await store(page);
    await page.goto("/");
    await ask(page, "When was the test issue placed on sale?");
    const down = marks(page).getByTestId("feedback-down");
    await expect(down).toHaveAttribute("aria-expanded", "false");
    await down.focus();
    await page.keyboard.press("Enter");
    const form = marks(page).getByTestId("feedback-form");
    await expect(form).toBeVisible();
    await expect(down).toHaveAttribute("aria-expanded", "true");
    expect(got).toEqual([]);                                                     // opening the reasons sends nothing
    await expect(form.locator("legend")).toHaveText("What is wrong? Tick any that apply.");
    await expect(form.locator("label.fb__reason")).toHaveText([
      "A fact is wrong", "The source does not say it", "Something important is missing", "A picture is wrong or unrelated", "Not what I asked", "Other",
    ]);
    for (const box of await form.locator("label.fb__reason").evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
    await form.getByLabel("The source does not say it").check();
    await form.getByLabel("A picture is wrong or unrelated").check();
    const note = form.getByTestId("feedback-note");
    await expect(note).toHaveAttribute("maxlength", "500");
    await note.fill("n".repeat(700));
    await expect(note).toHaveValue("n".repeat(500));
    await expect(form.getByTestId("feedback-left")).toHaveText("0 characters left");
    await note.fill("The second made-up sentence is not on the page it cites.");
    await form.getByTestId("feedback-send").click();
    await expect(marks(page).getByTestId("feedback-state")).toHaveText(/^Sent\./);
    await expect(form).toHaveCount(0);
    await expect(down).toBeFocused();
    await expect(down).toHaveAttribute("aria-pressed", "true");
    expect(got).toHaveLength(1);
    expect(got[0].body).toMatchObject({
      mark: "down", reasons: ["source_does_not_say", "picture_wrong"], note: "The second made-up sentence is not on the page it cites.", mode: "quick", stored: false,
    });
    // a structured answer's marks are its sources' ids
    const answer = got[0].body.answer as { sentences: { text: string; sources: string[] }[]; sources: { id: string; kind: string; ref: string }[] };
    expect(answer.sentences).toHaveLength(STRUCTURED.sentences.length);
    expect(answer.sentences[4]).toEqual({ text: "The second made-up stamp is red.", sources: ["C1", "L1"] });
    expect(answer.sources).toEqual([{ id: "C1", kind: "issue", ref: ISSUE.issue_id }, { id: "L1", kind: "passage", ref: "A TEST DOCUMENT, page 12" }]);
    // the form opens again as it was sent; Cancel sends nothing and gives focus back
    await down.click();
    await expect(form.getByLabel("The source does not say it")).toBeChecked();
    await expect(form.getByTestId("feedback-note")).toHaveValue("The second made-up sentence is not on the page it cites.");
    await form.getByTestId("feedback-cancel").click();
    await expect(form).toHaveCount(0);
    await expect(down).toBeFocused();
    expect(got).toHaveLength(1);
    // a changed mark: the same key, so the store replaces the first
    await marks(page).getByTestId("feedback-up").click();
    await expect(marks(page).getByTestId("feedback-up")).toHaveAttribute("aria-pressed", "true");
    await expect(down).toHaveAttribute("aria-pressed", "false");
    expect(got).toHaveLength(2);
    expect(got[1].body).toMatchObject({ key: got[0].body.key, mark: "up", reasons: [], note: "" });
    for (const width of [360, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await down.click();
      await expect(form).toBeVisible();
      await noOverflow(page, `the reasons, ${width}`);
      await form.getByTestId("feedback-cancel").click();
    }
  });

  test("a send that fails is said plainly, nothing is kept, and the next try goes through", async ({ page }) => {
    await mock(page, { written: WRITTEN });
    let status = 503;
    const got = await store(page, () => (status === 200 ? { status, json: { ok: true, replaced: false } } : { status }));
    await page.goto("/");
    await ask(page, "When was the test issue placed on sale?");
    await marks(page).getByTestId("feedback-up").click();
    const state = marks(page).getByTestId("feedback-state");
    await expect(state).toHaveText("The mark could not be sent. Nothing was stored.");
    await expect(state).toHaveAttribute("role", "alert");
    await expect(marks(page).getByTestId("feedback-up")).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => JSON.parse(window.localStorage.getItem("oxcart-conversations")!).conversations[0].turns[0].feedback)).toBeUndefined();
    // the store takes no more today
    status = 429;
    await marks(page).getByTestId("feedback-up").click();
    await expect(state).toHaveText("No more marks are taken today. Nothing was stored.");
    // a thumbs down that fails keeps its form open, with what was typed
    status = 500;
    await marks(page).getByTestId("feedback-down").click();
    await marks(page).getByLabel("Other").check();
    await marks(page).getByTestId("feedback-note").fill("A made-up note.");
    await marks(page).getByTestId("feedback-send").click();
    await expect(state).toHaveText("The mark could not be sent. Nothing was stored.");
    await expect(marks(page).getByTestId("feedback-note")).toHaveValue("A made-up note.");
    // the route unreachable is the same failure
    await page.unroute("**/feedback");
    await page.route("**/feedback", (route) => route.abort());
    await marks(page).getByTestId("feedback-send").click();
    await expect(state).toHaveText("The mark could not be sent. Nothing was stored.");
    await page.unroute("**/feedback");
    const again = await store(page);
    await marks(page).getByTestId("feedback-send").click();
    await expect(state).toHaveText(/^Sent\./);
    await expect(state).toHaveAttribute("role", "status");
    // every try of this answer carried one key
    expect(new Set([...got, ...again].map((g) => g.body.key)).size).toBe(1);
    expect(again[0].body).toMatchObject({ mark: "down", reasons: ["other"], note: "A made-up note." });
  });

  test("a stored example's answer and an older answer have the marks too; a turn with no written answer has none", async ({ page }) => {
    const question = "A stored example question with an answer?";
    const stored = { generated: "2026-11-20", examples: [{ lang: "en", question, level: "advanced", asked: "2026-11-20",
      answer: { ...ANSWER, question }, written: { ...WRITTEN, mode: "deep", writer: { model: "a-made-up-model" } }, calls: [] }] };
    await mock(page, { stored });
    const got = await store(page);
    await page.goto("/");
    await page.getByRole("button", { name: question }).click();
    await expect(newest(page).getByTestId("stored-tag")).toBeVisible();
    await marks(page).getByTestId("feedback-up").click();
    await expect(marks(page).getByTestId("feedback-state")).toHaveText(/^Sent\./);
    expect(got[0].body).toMatchObject({ question, lang: "en", mode: "deep", writer: "a-made-up-model", stored: true, stored_day: "2026-11-20", follow_up: false, mark: "up" });
    // a question typed after it: the stored answer is now an older one and keeps its marks, pressed as sent;
    // the new turn, with no written answer, has none
    await ask(page, "And who printed it?");
    await expect(page.getByTestId("turn")).toHaveCount(2);
    await expect(newest(page).getByTestId("evidence-button")).toBeVisible();
    await expect(newest(page).getByTestId("feedback")).toHaveCount(0);
    const older = page.getByTestId("turn").first().getByTestId("feedback");
    await expect(older.getByTestId("feedback-up")).toHaveAttribute("aria-pressed", "true");
    await expect(older.getByTestId("feedback-say")).toBeVisible();
    // two answers, two keys with nothing in common
    await page.unroute("**/api/chat");
    await mock(page, { written: WRITTEN, stored });
    await ask(page, "And when was it withdrawn?");
    await expect(page.getByTestId("turn")).toHaveCount(3);
    await marks(page).getByTestId("feedback-up").click();
    await expect(marks(page).getByTestId("feedback-state")).toHaveText(/^Sent\./);
    expect(got).toHaveLength(2);
    expect(got[1].body.key).not.toBe(got[0].body.key);
    expect(got[1].body).toMatchObject({ stored: false, stored_day: "" });
    expect(JSON.stringify(got[1].body)).not.toContain(question);                // nothing of the conversation around the answer
    // a question that followed an answer in its conversation: its mark says so, yes or no, with no text of the other
    await ask(page, "And who designed it?");
    await expect(page.getByTestId("turn")).toHaveCount(4);
    await marks(page).getByTestId("feedback-up").click();
    await expect(marks(page).getByTestId("feedback-state")).toHaveText(/^Sent\./);
    expect(got).toHaveLength(3);
    expect(got[2].body).toMatchObject({ question: "And who designed it?", follow_up: true });
    expect(JSON.stringify(got[2].body)).not.toContain("And when was it withdrawn?");
  });

  test("How it works says both: the server keeps no question, and a mark is stored by the page's host", async ({ page }) => {
    await page.goto("/how-it-works");
    const text = page.locator("main");
    await expect(text).toContainText("The server keeps no question's text and no conversation between two requests");
    await expect(page.locator(".pipe__note")).toContainText("A mark a visitor sends on an answer is stored, with its question and its answer, by the host of the page and not by this server");
    await expect(text).toContainText("Nothing of a question on disk.");
    await expect(text).toContainText("One thing is stored, and not here: a mark a visitor sends on an answer, kept with its question and its answer by the host of the page.");
    await expect(page.getByTestId("how-privacy")).toContainText("A mark on an answer (thumbs up or down) is stored only when you send one");
    await page.getByTestId("lang-toggle").click();
    await expect(page.locator(".pipe__note")).toContainText("Una valoración que un visitante envía sobre una respuesta la guarda, con su pregunta y su respuesta, el servidor de la página y no este servidor");
    await expect(text).toContainText("Una cosa sí se guarda, y no aquí");
    await expect(page.getByTestId("how-privacy")).toContainText("Una valoración de una respuesta (pulgar arriba o abajo) se guarda solo cuando usted la envía");
  });

  test("in Spanish, and a kept mark that is not of its shape is no mark", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("oxcart-lang", "es"));
    await seed(page, [{ question: "When was the test issue placed on sale?", written: WRITTEN }]);
    await page.addInitScript(() => {
      const raw = window.localStorage.getItem("oxcart-conversations");
      if (!raw) return;
      const kept = JSON.parse(raw);
      kept.conversations[0].turns[0].feedback = { key: "<script>", mark: "up", reasons: [], note: "" };
      window.localStorage.setItem("oxcart-conversations", JSON.stringify(kept));
    });
    await mock(page);
    await store(page);
    await page.goto("/");
    await expect(marks(page).getByTestId("feedback-up")).toHaveText("Útil");
    await expect(marks(page).getByTestId("feedback-up")).toHaveAttribute("aria-pressed", "false");
    await expect(marks(page).getByTestId("feedback-down")).toHaveText("Algo está mal");
    await expect(marks(page).getByTestId("feedback-say")).toHaveText("Enviar una valoración guarda esta pregunta y esta respuesta tal como se muestra, con su valoración y el día, y nada sobre usted. Quienes mantienen Oxcart leen las respuestas valoradas; ningún modelo se entrena con ellas.");
    await marks(page).getByTestId("feedback-down").click();
    await expect(marks(page).locator("label.fb__reason")).toHaveText([
      "Un dato es incorrecto", "La fuente no lo dice", "Falta algo importante", "Una imagen es incorrecta o no tiene relación", "No es lo que pregunté", "Otro",
    ]);
    await expect(marks(page).getByTestId("feedback-left")).toHaveText("Quedan 500 caracteres");
    await noOverflow(page, "marks in Spanish");
  });
});

test.describe("a build that does not offer the marks", () => {
  test.skip(FEEDBACK_BUILD, "built with NEXT_PUBLIC_FEEDBACK on: run with NEXT_PUBLIC_FEEDBACK empty, after a build with it empty");

  test("no button, no line, nothing sent, and the privacy text says nothing of marks", async ({ page }) => {
    await mock(page, { written: WRITTEN });
    const got = await store(page);
    await page.goto("/");
    await page.getByTestId("privacy-link").click();
    await expect(page.getByTestId("privacy-full")).not.toContainText("A mark on an answer");
    await page.getByTestId("privacy-close").click();
    await ask(page, "When was the test issue placed on sale?");
    await expect(newest(page).getByTestId("written-answer")).toBeVisible();
    await expect(page.getByTestId("feedback")).toHaveCount(0);
    expect(got).toEqual([]);
    // and "How it works" says what it said
    await page.goto("/how-it-works");
    await expect(page.locator("main")).toContainText("The server keeps no question's text and no conversation between two requests");
    await expect(page.locator("main")).not.toContainText("A mark a visitor sends");
    await expect(page.locator("main")).not.toContainText("One thing is stored, and not here");
    await expect(page.getByTestId("how-privacy")).not.toContainText("A mark on an answer");
  });
});
