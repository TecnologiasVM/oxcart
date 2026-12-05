import { test, expect } from "@playwright/test";
import { ANSWER, STRUCTURED, WRITTEN, ask, mock, newest, noOverflow, panel, seed } from "./helpers";

/*
 * A structured answer (the backend's ANSWER_FORMAT) on the question page, with the backend mocked in the browser
 * and made-up fixtures. No live backend, no window.
 *
 * What is held here: the page builds the answer's blocks as elements, from the layout's indexes; a mark says its
 * source's id and opens Evidence at that source; a table scrolls inside its own region on a phone and never
 * widens the page; a layout the page cannot draw gives the same sentences as one paragraph; text is never markup.
 */

test("a structured answer is drawn as a summary, sections, a list, a note, a table and what was not found", async ({ page }) => {
  await mock(page, { written: STRUCTURED });
  await page.goto("/");
  await ask(page, "A made-up question?");
  const turn = newest(page);
  await expect(turn.getByTestId("answer-summary")).toContainText("The test issue was placed on sale on 20 September 1889.");
  await expect(turn.getByTestId("answer-summary").getByTestId("answer-sentence")).toHaveCount(2);
  await expect(turn.getByTestId("answer-section")).toHaveCount(2);
  await expect(turn.getByRole("heading", { level: 3, name: "A made-up heading" })).toBeVisible();
  await expect(turn.getByTestId("answer-list").getByRole("listitem")).toHaveCount(2);
  // the note says what it is in words
  const note = turn.getByTestId("answer-callout");
  await expect(note).toContainText("The sources disagree");
  await expect(note).toContainText("The two made-up sources give different days.");
  // the table: one header cell per column, one row per cited row, the cells as the layout has them
  const table = turn.getByTestId("answer-table");
  await expect(table.getByRole("columnheader")).toHaveText(["Stamp", "Value", "Colour", "Quantity", "Sources"]);
  await expect(table.getByTestId("answer-row")).toHaveCount(2);
  await expect(table.getByTestId("answer-row").nth(1).getByRole("cell")).toHaveText(["T2", "10 c", "red", "500", "C1"]);
  // a row's flat text ("Stamp: T1; ...") is what a follow-up is sent with, and is not drawn
  await expect(turn).not.toContainText("Stamp: T1; Value");
  await expect(turn.getByTestId("answer-not-found")).toContainText("Not found in the sources");
  await expect(turn.getByTestId("answer-not-found").getByRole("listitem")).toHaveText(["Who designed the made-up stamps"]);
  // every shown unit has a mark, and a mark says its source's id
  await expect(turn.getByTestId("answer-source")).toHaveCount(2);
  await expect(turn.getByTestId("answer-source").first().getByTestId("source-mark")).toHaveText("C1");
  await expect(turn.getByTestId("answer-source").nth(1).getByTestId("source-mark")).toHaveText("L1");
  for (const unit of await turn.locator(".a__body").locator('[data-testid="answer-sentence"], [data-testid="answer-row"]').all())
    await expect(unit.getByTestId("source-mark").first()).toBeVisible();
});

test("a mark of a structured answer opens Evidence at its source, where the same id stands", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await seed(page, [{ question: "A made-up question?", written: STRUCTURED }]);
  await mock(page);
  await page.goto("/");
  const mark = newest(page).getByTestId("answer-row").first().getByRole("button", { name: "Source C1" });
  await mark.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("tab-sources")).toHaveAttribute("aria-selected", "true");
  const sources = panel(page).getByTestId("ev-source");
  await expect(sources.first()).toBeFocused();
  await expect(sources.first().locator(".badge")).toHaveText("C1");
  await expect(sources.nth(1).locator(".badge")).toHaveText("L1");
  // the check's two more counts are said
  await page.getByTestId("tab-made").click();
  await expect(panel(page)).toContainText("removed for being in another language than the question's");
  // an answer that was not through the second check says nothing of it
  await expect(panel(page).getByTestId("count-not-stated")).toHaveCount(0);
  await expect(panel(page).getByTestId("stated-not-read")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(mark).toBeFocused();
  // a passage's mark opens its own source
  await newest(page).getByTestId("answer-summary").getByRole("button", { name: "Source L1" }).click();
  await expect(sources.nth(1)).toBeFocused();
});

test("on a phone the table scrolls inside its own region, which takes the keyboard, and the page is no wider", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const wide = {
    ...STRUCTURED,
    layout: {
      ...STRUCTURED.layout,
      sections: [
        STRUCTURED.layout.sections[0],
        {
          heading: "The made-up stamps",
          blocks: [
            {
              type: "table",
              columns: ["Stamp", "Value", "Colour", "Quantity", "Perforation", "Status"],
              rows: [
                { cells: ["T1", "5 c", "blue", "1000", "12", "regular"], sentence: 6 },
                { cells: ["T2", "10 c", "red", "500", "13 1/2", "a made-up status that is long"], sentence: 7 },
              ],
            },
          ],
        },
      ],
    },
  };
  await seed(page, [{ question: "A made-up question?", written: wide }]);
  await mock(page);
  await page.goto("/");
  const region = newest(page).getByTestId("answer-table");
  await expect(region).toBeVisible();
  await expect(region).toHaveAttribute("role", "region");
  await expect(region).toHaveAttribute("tabindex", "0");
  await expect(region).toHaveAccessibleName("Table. Scroll sideways to see all of it.");
  const size = await region.evaluate((el) => ({ inner: el.scrollWidth, outer: el.clientWidth }));
  expect(size.inner).toBeGreaterThan(size.outer);
  await region.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await noOverflow(page, "a wide table at 360 px");
});

test("in Spanish the page's own labels of a structured answer are Spanish", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("oxcart-lang", "es"));
  await seed(page, [{ question: "¿Una pregunta inventada?", written: STRUCTURED }]);
  await mock(page);
  await page.goto("/");
  const turn = newest(page);
  await expect(turn.getByTestId("answer-callout")).toContainText("Las fuentes no coinciden");
  await expect(turn.getByTestId("answer-not-found")).toContainText("No encontrado en las fuentes");
  await expect(turn.getByTestId("answer-table")).toHaveAccessibleName("Tabla. Desplácela hacia los lados para verla completa.");
  await expect(turn.getByTestId("answer-table").getByRole("columnheader").last()).toHaveText("Fuentes");
  await expect(turn.getByRole("button", { name: "Fuente C1" }).first()).toBeVisible();
});

test("a layout the page cannot draw gives the same sentences as one paragraph, and is not kept", async ({ page }) => {
  const broken = { ...STRUCTURED, layout: { ...STRUCTURED.layout, summary: [0, 99] } };
  await mock(page, { written: broken });
  await page.goto("/");
  await ask(page, "A made-up question?");
  const turn = newest(page);
  await expect(turn.getByTestId("answer-sentence")).toHaveCount(STRUCTURED.sentences.length);
  await expect(turn.getByTestId("answer-section")).toHaveCount(0);
  await expect(turn.getByTestId("source-mark").first()).toHaveText("C1");
  const kept = await page.evaluate(() => JSON.parse(window.localStorage.getItem("oxcart-conversations") ?? "{}"));
  const written = kept.conversations[0].turns[0].written;
  expect(written.layout).toBeUndefined();
  expect(written.sentences).toHaveLength(STRUCTURED.sentences.length);
});

test("text of a structured answer is never markup, and a flat answer is drawn as before", async ({ page }) => {
  const marked = {
    ...STRUCTURED,
    sentences: STRUCTURED.sentences.map((s, i) => (i === 2 ? { ...s, text: 'A made-up <img src=x onerror="window.__ran = 1"> **sentence** [link](https://pages.example).' } : s)),
    layout: {
      ...STRUCTURED.layout,
      sections: [{ ...STRUCTURED.layout.sections[0], heading: "<b>A made-up heading</b>" }, STRUCTURED.layout.sections[1]],
      not_found: ["<i>Who</i> designed them"],
    },
  };
  await seed(page, [{ question: "A flat one?", written: WRITTEN }, { question: "A made-up question?", written: marked }]);
  await mock(page);
  await page.goto("/");
  const turn = newest(page);
  await expect(turn.getByRole("heading", { level: 3, name: "<b>A made-up heading</b>" })).toBeVisible();
  await expect(turn).toContainText('A made-up <img src=x onerror="window.__ran = 1"> **sentence** [link](https://pages.example).');
  await expect(turn.getByTestId("answer-not-found")).toContainText("<i>Who</i> designed them");
  await expect(turn.locator(".a__body img, .a__body a, .a__body b:not(.mark), .a__body i")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();
  // the older, flat answer: one paragraph, numbered marks
  const flat = page.getByTestId("turn").first();
  await expect(flat.getByTestId("answer-sentence")).toHaveCount(2);
  await expect(flat.getByTestId("answer-section")).toHaveCount(0);
  await expect(flat.getByTestId("source-mark").first()).toHaveText("1");
});

test("a passage the answer was written from at greater length than the page shows says so in Evidence", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const evidence = { ...ANSWER, passages: [{ ...ANSWER.passages[0], read_chars: 2400 }, ANSWER.passages[1]] };
  await seed(page, [{ question: "A made-up question?", written: STRUCTURED, evidence }]);
  await mock(page);
  await page.goto("/");
  await newest(page).getByTestId("evidence-button").click();
  await page.getByTestId("tab-found").click();
  const passages = panel(page).getByTestId("passage");
  await expect(passages.first().getByTestId("passage-read-more")).toHaveText("The answer was written from 2400 characters of this passage. The page shows this excerpt of it.");
  await expect(passages.nth(1).getByTestId("passage-read-more")).toHaveCount(0);
  // the cited passage's mark there is its id
  await expect(passages.first().locator("summary .badge")).toHaveText("L1");
});

test("How it was made counts what the second check removed", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const read = { ...STRUCTURED, stated_check: "ok", counts: { ...STRUCTURED.counts, units_not_stated: 2 } };
  await seed(page, [{ question: "A made-up question?", written: read }]);
  await mock(page);
  await page.goto("/");
  await newest(page).getByTestId("answer-summary").getByRole("button", { name: "Source C1" }).click();
  await page.getByTestId("tab-made").click();
  await expect(panel(page).getByTestId("count-not-stated")).toHaveText(/removed because their quotes did not state them in full\s*2/);
  await expect(panel(page).getByTestId("stated-not-read")).toHaveCount(0);
});

for (const [lang, said] of [
  ["en", "This time the sentences were not read again beside their quotes: the answer is shown with the check of the quotes alone."],
  ["es", "Esta vez las frases no se leyeron de nuevo junto a sus citas: la respuesta se muestra solo con la comprobación de las citas."],
] as const) {
  test(`when the second check did not run the answer is shown and How it was made says so (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    if (lang === "es") await page.addInitScript(() => window.localStorage.setItem("oxcart-lang", "es"));
    await seed(page, [{ question: "A made-up question?", written: { ...STRUCTURED, stated_check: "timeout" } }]);
    await mock(page);
    await page.goto("/");
    await expect(newest(page).getByTestId("answer-section")).toHaveCount(2);
    await newest(page).getByTestId("answer-summary").getByRole("button").first().click();
    await page.getByTestId("tab-made").click();
    await expect(panel(page).getByTestId("stated-not-read")).toHaveText(said);
    await expect(panel(page).getByTestId("count-not-stated")).toHaveCount(0);
  });
}

/*
 * Two writers in order (the backend's WritersInOrder): the answer says which model wrote it, and when it was the
 * second one, why. The model ids are made up, but for the second's, whose name the page spells.
 */
const FIRST_CALL = { purpose: "write", state: "ok", input_tokens: 4321, output_tokens: 900, seconds: 6.5, model: "made-up-first-1", reasoning_tokens: 300 };
const FAILED_CALL = { purpose: "write", state: "rate_limited", input_tokens: 0, output_tokens: 0, seconds: 0.4, model: "made-up-first-1", reasoning_tokens: 0 };
const SECOND_CALL = { purpose: "write", state: "ok", input_tokens: 4321, output_tokens: 123, seconds: 1.25 };

test("How it was made names the model that wrote the answer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const written = { ...STRUCTURED, stated_check: "ok", writer: { model: "made-up-first-1" } };
  await seed(page, [{ question: "A made-up question?", written, calls: [FIRST_CALL] }]);
  await mock(page);
  await page.goto("/");
  await newest(page).getByTestId("answer-summary").getByRole("button").first().click();
  await page.getByTestId("tab-made").click();
  await expect(panel(page).getByTestId("written-by")).toHaveText("Written by made-up-first-1.");
  await expect(panel(page).getByTestId("second-wrote")).toHaveCount(0);
});

for (const [lang, why, by, said] of [
  ["en", "not_available", "Written by Claude Haiku 5.5.", "The model that writes first was not available this time, so the second one wrote this answer."],
  ["en", "daily_count", "Written by Claude Haiku 5.5.", "The model that writes first had written its answers for today, so the second one wrote this answer."],
  ["es", "not_available", "Redactada por Claude Haiku 5.5.", "El modelo que redacta primero no estaba disponible esta vez, así que el segundo redactó esta respuesta."],
  ["es", "daily_count", "Redactada por Claude Haiku 5.5.", "El modelo que redacta primero ya había redactado sus respuestas de hoy, así que el segundo redactó esta respuesta."],
] as const) {
  test(`when the second model wrote, How it was made says why (${lang}, ${why})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    if (lang === "es") await page.addInitScript(() => window.localStorage.setItem("oxcart-lang", "es"));
    const written = { ...STRUCTURED, stated_check: "ok", writer: { model: "claude-haiku-5-5", second: true, why } };
    const calls = why === "not_available" ? [FAILED_CALL, SECOND_CALL] : [SECOND_CALL];
    await seed(page, [{ question: "A made-up question?", written, calls }]);
    await mock(page);
    await page.goto("/");
    await newest(page).getByTestId("answer-summary").getByRole("button").first().click();
    await page.getByTestId("tab-made").click();
    await expect(panel(page).getByTestId("written-by")).toHaveText(by);
    await expect(panel(page).getByTestId("second-wrote")).toHaveText(said);
  });
}

test("an answer with no writer named (one writer) shows neither line", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await seed(page, [{ question: "A made-up question?", written: { ...STRUCTURED, stated_check: "ok" } }]);
  await mock(page);
  await page.goto("/");
  await newest(page).getByTestId("answer-summary").getByRole("button").first().click();
  await page.getByTestId("tab-made").click();
  await expect(panel(page).getByTestId("stated-not-read")).toHaveCount(0);
  await expect(panel(page).getByTestId("written-by")).toHaveCount(0);
  await expect(panel(page).getByTestId("second-wrote")).toHaveCount(0);
});
