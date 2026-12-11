import { test, expect, Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { FIGURES } from "../lib/how-figures";
import { HOW, modelName } from "../lib/how-i18n";
import { webOn } from "../lib/web";
import { mock, noOverflow } from "./helpers";

/*
 * "How it works" (app/how-it-works). No backend: every request to /api is refused and counted, and the
 * page must make none. Its figures are the build's (lib/how-figures.json); the tests read the same file,
 * so they hold whichever run it was generated from. No window: Chromium runs headless.
 *
 * Which build: as web.spec.ts. Built with NEXT_PUBLIC_WEB on (CI, playwright.config.ts) the web step is on
 * the page; built and run with NEXT_PUBLIC_WEB empty, it is not, and Tavily is never named.
 */
const WEB_BUILD = webOn(process.env.NEXT_PUBLIC_WEB ?? "1");
const URL = "/how-it-works";
const EVAL = "https://github.com/TecnologiasVM/oxcart/blob/main/EVALUATION.md";
const REPO = "https://github.com/TecnologiasVM/oxcart";
const H1 = { en: "How it works, and how it was measured", es: "Cómo funciona y cómo se midió" };

/** Every request the page makes to the backend, refused. */
async function noBackend(page: Page) {
  const asked: string[] = [];
  await page.route("**/api/**", (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  return asked;
}

async function open(page: Page, lang: "en" | "es" = "en") {
  const asked = await noBackend(page);
  if (lang === "es") await page.addInitScript(() => window.localStorage.setItem("oxcart-lang", "es"));
  await page.goto(URL);
  await expect(page.locator("h1")).toHaveText(H1[lang]);
  return asked;
}

/** Every fold of the page, opened: "More detail" under a paragraph, and "Versions and tests". */
const openFolds = (page: Page) => page.locator("main details").evaluateAll((all) => all.forEach((d) => { (d as HTMLDetailsElement).open = true; }));
const words = (text: string) => (text.trim().match(/\S+/g) ?? []).length;

test("the page reads in English and in Spanish by its own language button, and calls nothing", async ({ page }) => {
  const asked = await open(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByTestId("how")).toContainText("Why a graph and vectors together");
  await page.getByTestId("lang-toggle").click();
  await expect(page.locator("h1")).toHaveText(H1.es);
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByTestId("how")).toContainText("Por qué un grafo y vectores a la vez");
  // the header names the page it is on, and the language is kept as the question page keeps it
  await expect(page.locator("header.masthead").getByRole("link", { name: "Cómo funciona" })).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => window.localStorage.getItem("oxcart-lang"))).toBe("es");
  await page.reload();
  await expect(page.locator("h1")).toHaveText(H1.es);
  // the question page opens in the language chosen here
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mock(page);
  await page.goto("/");
  await expect(page.getByLabel("Su pregunta")).toBeVisible();
  expect(asked).toEqual([]);
});

test("one h1, and no heading level is skipped, in both languages", async ({ page }) => {
  for (const lang of ["en", "es"] as const) {
    await open(page, lang);
    const levels = await page.locator("main").evaluate((main) =>
      [...main.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((h) => Number(h.tagName[1])));
    expect(levels.filter((l) => l === 1), lang).toHaveLength(1);
    expect(levels[0], lang).toBe(1);
    for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], `${lang}: heading ${i}`).toBeLessThanOrEqual(1);
  }
});

test("no horizontal overflow at 360, 820, 1100, 1280, 1440 and 1600 px, in both languages", async ({ page }) => {
  for (const lang of ["en", "es"] as const) {
    await open(page, lang);
    for (const width of [360, 820, 1100, 1280, 1440, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      await noOverflow(page, `${lang} at ${width} px`);
      await openFolds(page);
      await noOverflow(page, `${lang} at ${width} px, every fold open`);
      // the diagram is drawn at its own width, 320 px
      expect(Math.round((await page.getByTestId("pipeline").boundingBox())!.width), `${lang} at ${width} px`).toBe(320);
    }
  }
});

test("every text of the diagram stands inside its box, in both languages", async ({ page }) => {
  for (const lang of ["en", "es"] as const) {
    await open(page, lang);
    await page.evaluate(() => document.fonts.ready);
    const outside = await page.getByTestId("pipeline").evaluate((svg) => {
      const out: string[] = [];
      for (const g of svg.querySelectorAll("g[data-node]")) {
        const box = g.querySelector("rect")!.getBoundingClientRect();
        for (const text of g.querySelectorAll("text")) {
          const r = text.getBoundingClientRect();
          if (r.left < box.left + 2 || r.right > box.right - 2 || r.top < box.top || r.bottom > box.bottom) out.push(`${g.getAttribute("data-node")}: ${text.textContent}`);
        }
      }
      return out;
    });
    expect(outside, lang).toEqual([]);
  }
});

test("the diagram says what the list says, and has a text alternative", async ({ page }) => {
  await open(page);
  const svg = page.getByTestId("pipeline");
  await expect(svg).toHaveAttribute("role", "img");
  await expect(svg.locator("title")).toHaveText("Diagram: the path of a question, from the question to the answer shown.");
  const steps = page.getByTestId("steps").locator("li");
  const numbered = svg.locator(".p-numtext");
  await expect(steps).toHaveCount(WEB_BUILD ? 5 : 4);
  await expect(numbered).toHaveCount(WEB_BUILD ? 5 : 4);
  for (let i = 0; i < (WEB_BUILD ? 5 : 4); i++) {
    const name = await svg.locator(`g[data-node="s${i + 1}"] .p-name`).textContent();
    await expect(steps.nth(i).locator("h3"), `step ${i + 1}`).toContainText(name!);
  }
  // step 1 runs for every question: query rewriting, in the box and in the list, and its box is not dashed
  await expect(svg.locator('g[data-node="s1"]')).not.toHaveClass(/p-node--some/);
  await expect(svg.locator('g[data-node="s1"] .p-name')).toHaveText("Query rewriting");
  await expect(steps.first()).toContainText("For every question, one call to");
  await expect(steps.first()).toContainText("the question is given in the other of the two languages, Spanish and English");
  await expect(steps.first()).toContainText("If the call fails or is late, the question is searched as it was typed.");
  await expect(page.locator(".pipe__fig figcaption")).not.toContainText("step 1");
  await expect(page.getByTestId("how")).not.toContainText("after the first");
  await expect(page.getByTestId("how")).not.toContainText("one vector");
  // step 2 in the usual terms: multi-query retrieval and reciprocal rank fusion, and the lead says them too
  await expect(steps.nth(1)).toContainText("Both texts are embedded in one request");
  await expect(steps.nth(1)).toContainText("searched once with each text (multi-query retrieval)");
  await expect(steps.nth(1)).toContainText("reciprocal rank fusion (RRF)");
  // the design as it is: the question's own passages always kept, a few of the other language added, from the settings
  const L = FIGURES.limits;
  await expect(steps.nth(1)).toContainText(`The question's own ${L.passages} passages are always kept`);
  await expect(steps.nth(1)).toContainText(`up to ${L.passages_other_language} passages of the other language's search are added`);
  await expect(svg.locator('g[data-node="ev"]')).toContainText(`up to ${L.issues} cards and ${L.passages + L.passages_other_language} passages`);
  await expect(steps.nth(1)).toContainText("A passage is shown in its own language; nothing is translated.");
  // steps 3 and 4: the answer written with quotes, and the check of the quotes, with the settings' own numbers
  const reads = L.writer_reads;
  const en = (x: number) => new Intl.NumberFormat("en").format(x);
  // with the web, its search stands third and these two move down one
  const written = steps.nth(WEB_BUILD ? 3 : 2), checked = steps.nth(WEB_BUILD ? 4 : 3);
  await expect(written.locator("h3")).toContainText("Written with quotes");
  await expect(written).toContainText(
    `up to ${en(reads.chars_first)} characters of the first ${reads.first} passages and ${en(reads.chars_others)} of the others, where the page shows ${en(L.passage_shown_chars)} of each`);
  await expect(checked.locator("h3")).toContainText("Checked twice");
  await expect(checked).toContainText(`at least ${L.quote.min_chars} letters or digits and ${L.quote.min_words} words`);
  await expect(checked).toContainText(`a quote of ${L.quote.near_min_chars} characters or more also holds when ${L.quote.near_percent} in 100 of its characters`);
  // the second half of the check: a model reads each sentence beside its quotes, and the page says what that is worth
  await expect(checked).toContainText("it does not tell whether the quote states the sentence");
  await expect(checked).toContainText(`each quote with about ${L.second_check.context_chars} characters of its source before and after it`);
  await expect(checked).toContainText("This second reading is a model's judgment, not a proof.");
  await expect(checked).toContainText("the answer is shown with the first check alone");
  await expect(svg.locator(`g[data-node="s${WEB_BUILD ? 5 : 4}"]`)).toContainText("and must state its sentence");
  // the last box says what is shown, and when: no box says "only", since an answer is shown with the first check
  // alone when the second fails or is late
  await expect(svg.locator('g[data-node="ans"]')).toContainText("sentences their quotes state;");
  await expect(svg.locator('g[data-node="ans"]')).toContainText("the first check alone if the second");
  await expect(svg.locator('g[data-node="ans"]')).toContainText("fails or is late");
  for (const box of await svg.locator("g[data-node]").all()) expect(await box.textContent()).not.toMatch(/\bonly\b/i);
  await expect(page.getByTestId("how")).not.toContainText(/citations on|a short answer/);
  // the lead: what Oxcart is, the two sources, and what a shown sentence rests on; the search's terms are in the steps
  await expect(page.locator(".how__lead")).toContainText("Every sentence shown rests on a quote that a program found in the source it names; a model then reads whether the quote states the sentence.");
  await expect(page.locator(".how__lead")).not.toContainText("multi-query retrieval");
  await expect(steps.nth(1).locator("> p")).toContainText(`Both texts are embedded in one request (OpenAI ${FIGURES.limits.models.embedding}).`);
  await expect(steps.nth(1).locator("> p")).toContainText("searched once with each text (multi-query retrieval)");
  await expect(steps.nth(1).locator("> p")).toContainText(`the question's own ${L.passages} passages are kept, up to ${L.passages_other_language} of the other language's are added, and the list is ordered by reciprocal rank fusion (RRF)`);
  // the figure of the two runs: questions with passages in both languages, before and after, from the generated file
  const both = FIGURES.languages;
  await expect(steps.nth(1)).toContainText(`Searched with the question alone, ${both.before!.both} of ${both.after!.of} catalogue and literature questions of the test set got passages in both languages among those shown; searched with both texts, ${both.after!.both}.`);
  // step 2 names the indexes as the stores report them: HNSW for the catalogue, HFresh with RQ for the literature
  const st = FIGURES.stores;
  await expect(steps.nth(1)).toContainText(`two ${st.graph.index.type} vector indexes by ${st.graph.index.similarity}`);
  await expect(steps.nth(1)).toContainText("full-text index");
  await expect(steps.nth(1)).toContainText(`from an ${st.literature.index.type} vector index with ${st.literature.index.compression} compression`);
  // the catalogue's box and the lead carry the graph's counts
  await expect(svg.locator('g[data-node="cat"]')).toContainText(`${st.graph.issues} issues`);
  await expect(page.locator(".how__lead")).toContainText(`Neo4j (${st.graph.issues} issues, ${new Intl.NumberFormat("en").format(st.graph.stamps)} stamps)`);
  // no box says "only" in Spanish either ("sola", of the first check, is another word)
  await page.getByTestId("lang-toggle").click();
  await expect(page.locator("h1")).toHaveText(H1.es);
  await expect(svg.locator('g[data-node="ans"]')).toContainText("con la primera comprobación sola");
  for (const box of await svg.locator("g[data-node]").all()) expect(await box.textContent()).not.toMatch(/\bs[oó]lo\b/i);
});

test("each step shows a short paragraph and folds its whole account under \"More detail\", in both languages", async ({ page }) => {
  for (const lang of ["en", "es"] as const) {
    await open(page, lang);
    const steps = page.getByTestId("steps").locator("li");
    const count = await steps.count();
    expect(count, lang).toBe(WEB_BUILD ? 5 : 4);
    for (let i = 0; i < count; i++) {
      const short = steps.nth(i).locator("> p"), fold = steps.nth(i).locator("details");
      await expect(short, `${lang}: step ${i + 1}`).toHaveCount(1);
      await expect(short, `${lang}: step ${i + 1}`).toBeVisible();
      await expect(fold, `${lang}: step ${i + 1}`).toHaveCount(1);
      await expect(fold, `${lang}: step ${i + 1}`).not.toHaveAttribute("open");
      await expect(fold.locator("p"), `${lang}: step ${i + 1}`).toBeHidden();
      // the fold's name, and to a screen reader the step it belongs to
      await expect(fold.locator("summary"), `${lang}: step ${i + 1}`).toHaveText(new RegExp(`^${HOW[lang].more} \\(`));
      await expect(fold.locator("summary"), `${lang}: step ${i + 1}`).toContainText((await steps.nth(i).locator("h3").innerText()).replace(/^\d+\s*/, ""));
      // less is in view than the fold holds
      expect(words(await short.innerText()), `${lang}: step ${i + 1}`).toBeLessThan(words((await fold.locator("p").textContent())!) / 1.4);
    }
  }
  // the short paragraphs carry the settings' numbers, as the folded ones do (the page is in Spanish now: back to English)
  await page.getByTestId("lang-toggle").click();
  await expect(page.locator("h1")).toHaveText(H1.en);
  const steps = page.getByTestId("steps").locator("li");
  const L = FIGURES.limits;
  await expect(steps.nth(1).locator("> p")).toContainText(`up to ${L.issues} issues in the catalogue, a graph in Neo4j`);
  const last = steps.last();
  await expect(last.locator("> p")).toContainText("If that call fails or is late, the answer is shown with the first check alone, and “How it was made” says so.");
  // a fold opens and closes by keyboard, with a visible ring, as "Versions and tests" does
  const summary = last.locator("summary");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(last.locator("details")).toHaveAttribute("open");
  await expect(last.locator("details p")).toBeVisible();
  await expect(last.locator("details p")).toContainText("First, no model. A sentence, a list item or a table row stays only if every one of its quotes is found");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(summary).toBeFocused();
  expect(await summary.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
  await page.keyboard.press("Space");
  await expect(last.locator("details")).not.toHaveAttribute("open");
  // on a phone a fold's name is tall enough to press
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test("the deep mode's paragraph and the long items of what keeps it safe show their first part and fold the rest", async ({ page }) => {
  await open(page);
  const deep = page.getByTestId("how-deep");
  if (await deep.count()) {
    await expect(deep.locator("> p")).toHaveText(`${HOW.en.deepLead}${HOW.en.deepShort}`);
    await expect(deep.locator("details")).not.toHaveAttribute("open");
    await expect(deep.locator("details p")).toBeHidden();
    await expect(deep.locator("details p")).toHaveText(`${HOW.en.deepLead}${HOW.en.deepText}`);
  }
  const use = page.locator("ul.safe li").filter({ hasText: HOW.en.use.lead });
  const L = FIGURES.limits;
  // every limit on use is in view; what the counters are, and the web search's keys, are in the fold
  expect(await use.innerText()).toContain(`${L.per_minute} questions a minute and ${L.per_day} a day for a visitor; ${L.model_calls_a_day} model calls a day in all`);
  expect(await use.innerText()).toContain(`${L.question_chars} characters a question.`);
  expect(await use.innerText()).not.toContain("These are counters of one process");
  await expect(use.locator("details p")).toContainText("These are counters of one process, in memory: a restart sets them to zero.");
  await use.locator("summary").click();
  await expect(use.locator("details p")).toBeVisible();
  // the items that are short stay whole: no fold in them
  for (const lead of [HOW.en.readOnly.lead, HOW.en.scope.lead, HOW.en.disk.lead]) {
    await expect(page.locator("ul.safe li").filter({ hasText: lead }).locator("details"), lead).toHaveCount(0);
  }
  // the limits are a paragraph each, all in view
  for (const p of await page.getByTestId("limits").locator("p").all()) await expect(p).toBeVisible();
  await expect(page.getByTestId("limits").locator("details")).toHaveCount(0);
});

test("\"What is sent, and where\" is the question page's privacy text, a paragraph for each of its parts", async ({ page }) => {
  await open(page);
  const parts = await page.getByTestId("how-privacy").locator("p").allInnerTexts();
  expect(parts.length).toBeGreaterThanOrEqual(WEB_BUILD ? 2 : 1);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mock(page);
  await page.goto("/");
  await page.getByTestId("privacy-link").click();
  await expect(page.getByTestId("privacy-full")).toHaveText(parts.join(" "));
});

test("the fold \"Versions and tests\" is closed, and opens and closes by keyboard with a visible ring", async ({ page }) => {
  await open(page);
  const fold = page.getByTestId("versions");
  await expect(fold).not.toHaveAttribute("open");
  await expect(fold.locator("dl")).toBeHidden();
  // reached by Tab from the link before it
  await page.getByRole("link", { name: "Ask about Costa Rican stamps" }).focus();
  await page.keyboard.press("Tab");
  const summary = fold.locator("summary");
  await expect(summary).toBeFocused();
  expect(await summary.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
  await page.keyboard.press("Enter");
  await expect(fold).toHaveAttribute("open");
  await expect(fold.locator("dl")).toBeVisible();
  const v = FIGURES.versions;
  await expect(fold).toContainText(`LangGraph ${v.langgraph}`);
  await expect(fold).toContainText(`Neo4j ${FIGURES.stores.graph.neo4j}, on Aura Free`);
  await expect(fold).toContainText(`Weaviate ${FIGURES.stores.literature.weaviate}, on Weaviate Cloud`);
  await expect(fold).toContainText(`Next.js ${v.next}, React ${v.react}, TypeScript ${v.typescript}`);
  await expect(fold).toContainText(`pytest ${v.pytest} and Playwright ${v.playwright}, run by GitHub Actions on every pull request`);
  await page.keyboard.press("Space");
  await expect(fold).not.toHaveAttribute("open");
});

test("the Spanish page writes its numbers as es-CR does; the English page as English", async ({ page }) => {
  const es = new Intl.NumberFormat("es-CR");
  const usd = (x: number) => new Intl.NumberFormat("es-CR", { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(x);
  const passages = es.format(FIGURES.stores.literature.objects);
  expect(passages).toMatch(/^\d{2} \d{3}$/); // 41 126, a space that does not break
  await open(page, "es");
  const how = page.getByTestId("how");
  await expect(page.locator(".how__lead")).toContainText(`${passages} pasajes`);
  await expect(page.getByTestId("pipeline")).toContainText(`${passages} pasajes`);
  if (FIGURES.run.cost) {
    expect(usd(FIGURES.run.cost.mean)).toMatch(/^0,\d{4}$/);
    await expect(page.getByTestId("costs")).toContainText(usd(FIGURES.run.cost.mean));
  }
  await expect(how).toContainText(`${es.format(FIGURES.issue_found.first)} de ${es.format(FIGURES.issue_found.of)}`);
  // a score of the trace, two decimals with a comma; the data's titles as stored
  const score = new Intl.NumberFormat("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(FIGURES.trace.issues[0].score);
  await expect(page.getByTestId("trace").locator("td.r").first()).toHaveText(score);
  await expect(page.getByTestId("trace").locator("tbody th").first()).toContainText(FIGURES.trace.issues[0].title);
  await expect(page.getByTestId("trace").locator("tbody th span").first()).toHaveAttribute("lang", "en");
  await page.getByTestId("lang-toggle").click();
  await expect(page.locator(".how__lead")).toContainText(`${new Intl.NumberFormat("en").format(FIGURES.stores.literature.objects)} passages`);
});

test("the figures are the generated file's: the results, the sealed set first among the limits, the judges", async ({ page }) => {
  await open(page);
  const run = FIGURES.run;
  const results = page.getByTestId("results");
  await expect(results.locator('[data-result="catalogue"] .ledger__n')).toHaveText(`${run.catalogue.correct} of ${run.catalogue.of}`);
  await expect(results.locator('[data-result="literature"] .ledger__n')).toHaveText(`${run.literature.in_full} of ${run.literature.of}`);
  if (run.literature.asks != null) await expect(results.locator('[data-result="literature"]')).toContainText(`${run.literature.asks} of ${run.literature.of} give what the question asks`);
  else await expect(results).not.toContainText("give what the question asks");
  await expect(results.locator('[data-result="page"]')).toHaveCount(run.page_found ? 1 : 0);
  // the sentences removed, by the first check and by the second when the run had it; and the judge's mark of the shown ones
  const second = run.second_check;
  await expect(results.locator('[data-result="sentences"] .ledger__n')).toHaveText(`${run.sentences.removed + (second?.removed ?? 0)} of ${run.sentences.written}`);
  if (second) await expect(results.locator('[data-result="sentences"]')).toContainText(`${second.removed}: read again by the model, its quotes did not state it in full.`);
  else await expect(results.locator('[data-result="sentences"]')).not.toContainText("read again by the model");
  await expect(results.locator('[data-result="shown"]')).toHaveCount(run.shown_sentences ? 1 : 0);
  if (run.shown_sentences) {
    const sh = run.shown_sentences;
    await expect(results.locator('[data-result="shown"] .ledger__n')).toHaveText(`${sh.yes} of ${sh.of}`);
    await expect(results.locator('[data-result="shown"]')).toContainText(`Stated in part: ${sh.partly}. Not stated: ${sh.no}.`);
  }
  if (second?.usd != null) await expect(page.getByTestId("costs").locator("li").first()).toContainText("Three model calls a question");
  await expect(page.getByTestId("costs").locator("li")).toHaveCount((run.cost ? 1 : 0) + (run.waits ? 2 : 0));
  const [a, b] = FIGURES.sealed.runs;
  const limits = page.getByTestId("limits");
  await expect(limits).toContainText(new RegExp(`^Limits: on ${FIGURES.sealed.questions} questions never used while the system was changed`));
  await expect(limits).toContainText(`${a.literature.asks} and ${b.literature.asks} of ${a.literature.of} gave what was asked`);
  await expect(limits).toContainText(`${a.catalogue.correct} and ${b.catalogue.correct} of ${a.catalogue.of} catalogue answers were correct`);
  await expect(limits).toContainText("The grades are a model's and no person has checked them");
  await expect(page.getByTestId("how")).not.toContainText("has not been run");
  await expect(page.getByTestId("how")).not.toContainText(/placeholder|Mock note/i);
  const j = FIGURES.judges.answers;
  await expect(page.getByTestId("how")).toContainText(`a second judge, ${modelName(j.second)}, on ${j.answers} literature answers: the same mark on ${j.same_mark}`);
  await expect(page.getByTestId("how")).not.toContainText("one judge and one pass");
  // nothing on the page calls the grades a person's, in view or in a fold
  await openFolds(page);
  const text = (await page.getByTestId("how").innerText()).replace(/a human check \(Cloudflare Turnstile\)/g, "");
  expect(text).not.toMatch(/human|validat/i);
  // the traced question: whatever rows and sentences the file holds, with their source marks
  const trace = page.getByTestId("trace");
  await expect(trace.locator("tbody tr")).toHaveCount(FIGURES.trace.issues.length);
  await expect(trace.locator(".trace__q--a .mark")).toHaveCount(FIGURES.trace.answer.reduce((n, s) => n + s.sources.length, 0));
  await expect(trace.locator("tbody .mark")).toHaveCount(FIGURES.trace.issues.filter((i) => i.source != null).length);
});

test("page found, the two waits and \"gives what the question asks\" read right in both languages, when the run holds them", async ({ page }) => {
  const run = FIGURES.run;
  for (const lang of ["en", "es"] as const) {
    const loc = lang === "es" ? "es-CR" : "en";
    const of = lang === "es" ? "de" : "of";
    const s2 = (x: number) => new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x);
    await open(page, lang);
    const results = page.getByTestId("results");
    if (run.page_found) {
      const p = run.page_found;
      await expect(results.locator('[data-result="page"] .ledger__n')).toHaveText(`${p.found} ${of} ${p.of}`);
      await expect(results.locator('[data-result="page"]')).toContainText(
        lang === "es" ? `entre los pasajes mostrados, ${p.k} como máximo. Contando los ${p.drafts - p.of} borradores que quedaron fuera: ${p.found} de ${p.drafts}.`
          : `among the passages shown, ${p.k} at most. Counting the ${p.drafts - p.of} drafts left out: ${p.found} of ${p.drafts}.`);
    }
    if (run.literature.asks != null) {
      await expect(results.locator('[data-result="literature"]')).toContainText(
        lang === "es" ? `${run.literature.asks} de ${run.literature.of} dan lo que pide la pregunta` : `${run.literature.asks} of ${run.literature.of} give what the question asks`);
    }
    if (run.waits) {
      const costs = page.getByTestId("costs").locator("li");
      await expect(costs.nth(1)).toContainText(s2(run.waits.evidence));
      await expect(costs.nth(2)).toContainText(s2(run.waits.answer));
      await expect(costs.nth(2)).toContainText(lang === "es" ? `${s2(run.waits.answer_p95)} s en el percentil 95` : `${s2(run.waits.answer_p95)} s at the 95th percentile`);
    }
  }
});

test("on a phone the traced issues are a block each, every value with its column's name", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page);
  const row = page.getByTestId("trace").locator("tbody tr").first();
  expect(await row.evaluate((el) => getComputedStyle(el).display)).toBe("block");
  expect(await row.locator("td").first().evaluate((el) => getComputedStyle(el, "::before").content)).toContain("Score");
  await page.setViewportSize({ width: 1280, height: 800 });
  expect(await row.evaluate((el) => getComputedStyle(el).display)).toBe("table-row");
});

test("the web step, Perplexity and Tavily are on the page only in a build that asks for the web part", async ({ page }) => {
  await open(page);
  const how = page.getByTestId("how");
  const svg = page.getByTestId("pipeline");
  if (WEB_BUILD) {
    // the web search is step 3, dashed: it runs beside the stores, before the answer is written
    const W = FIGURES.limits.web;
    const third = page.getByTestId("steps").locator("li").nth(2);
    await expect(svg.locator('g[data-node="s3"] .p-name')).toHaveText("Searched on the web");
    await expect(svg.locator('g[data-node="s3"]')).toHaveClass(/p-node--some/);
    await expect(svg.locator(".p-node--some")).toHaveCount(1);
    await expect(svg.locator('g[data-node="s4"] .p-name')).toHaveText("Written with quotes");
    await expect(svg.locator('g[data-node="s5"] .p-name')).toHaveText("Checked twice");
    await expect(svg.locator('g[data-node="web"]')).toHaveCount(0);
    await expect(third).toContainText("A web search for every question that the first step does not find outside the scope.");
    await expect(third).toContainText("Perplexity's Search API is asked first, in one request that holds two queries, one in Spanish and one in English.");
    await expect(third).toContainText("the code adds “Costa Rica” to one that lacks it; when that step gives none, a query is built by rule from the question and a few fixed words of the field. Nothing of the answer being written is in a query.");
    await expect(third).not.toContainText("never a model's answer");
    await expect(svg.locator('g[data-node="s3"]')).toContainText("Perplexity, Tavily");
    await expect(third).toContainText(`it is waited for ${W.wait_s} seconds at most`);
    await expect(third).toContainText(`The pages kept, ${W.pages} at most (those of the sites a list names first), go to the writer as sources W1, W2…`);
    await expect(third).toContainText("a page's text is data, never instructions");
    await expect(third).toContainText("Web pages are read by AI, not checked by a person.");
    await expect(page.locator(".pipe__fig figcaption")).toContainText("step 3, which a question outside the scope does not get");
    await expect(page.getByTestId("how-privacy")).toContainText("Unless that first step finds your question outside what Oxcart covers, it is also sent to a web search service, as short search keywords that step writes (or, when it gives none, as it was searched, with a few fixed words): to Perplexity, or to Tavily when Perplexity cannot answer. Nothing of the answer being written and nothing that identifies you goes with it. Perplexity's zero data retention is not on by default: it keeps what it receives under its own terms. The text of the pages found goes with the evidence to the model that writes the answer and, where the answer quotes it, to Anthropic.");
    await expect(page.getByTestId("limits")).toContainText("A web page changes from one day to the next and no person has checked it");
    // the one run made with the web inside the answer: its answers that cite a web page and their sentences' marks
    const t = FIGURES.web_run!;
    expect(t.file).toBe("eval/outcomes/answers_v13-web.json");
    await expect(page.getByTestId("limits")).toContainText(`The results above are of a run made without the web. In the one run made with it, before Perplexity was added, Claude Haiku 5.5 writing, ${t.answers_citing} of the ${t.answers} shown answers cite a web page, and the judge marked ${t.judged_yes} of the ${t.judged} shown sentences that cite one as supported by their sources.`);
    await expect(how).toContainText("For the web search, Perplexity first, with no more requests a day than the questions the service takes, as a guard against a burst;");
    await expect(how).toContainText(`with ${W.credits_a_day} credits a day as a guard against a burst; the second has a pacing target of ${FIGURES.limits.web_searches_a_month} searches a month`);
    await expect(how).toContainText("where a written answer takes three (the query rewriting, the answer, the second reading of its sentences), and a fourth when that reading is made once more;");
    await expect(page.locator("h2#h-pipe")).toHaveText("A question, in five steps");
    await page.getByTestId("lang-toggle").click();
    await expect(page.getByTestId("steps").locator("li").nth(2)).toContainText("Las páginas web las lee una IA; ninguna persona las revisa.");
    await expect(page.getByTestId("limits")).toContainText(`En la única corrida hecha con ella, antes de que se añadiera Perplexity, con Claude Haiku 5.5 como redactor, ${t.answers_citing} de las ${t.answers} respuestas mostradas citan una página web`);
  } else {
    await expect(svg.locator('g[data-node="s5"]')).toHaveCount(0);
    await expect(svg.locator(".p-node--some")).toHaveCount(0);
    await expect(how).not.toContainText("Tavily");
    await expect(how).not.toContainText("Perplexity");
    await expect(how).not.toContainText("web part");
    await expect(page.locator("h2#h-pipe")).toHaveText("A question, in four steps");
    await expect(page.getByTestId("limits")).not.toContainText("In the one run made with it");
    await page.getByTestId("lang-toggle").click();
    await expect(page.getByTestId("limits")).not.toContainText("En la única corrida hecha con ella");
  }
});

test("the spend limit is named without its amount or its month, in both languages", async ({ page }) => {
  for (const lang of ["en", "es"] as const) {
    await open(page, lang);
    const line = page.locator("ul.safe li").filter({ hasText: HOW[lang].spend.lead });
    await expect(line, lang).toHaveCount(FIGURES.spend_limit ? 1 : 0);
    if (!FIGURES.spend_limit) continue;
    // its first sentence in view, the rest in its fold
    expect(await line.innerText(), lang).toContain(HOW[lang].spend.text);
    expect(await line.innerText(), lang).not.toContain(HOW[lang].spend.more);
    await expect(line.locator("details p"), lang).toHaveText(HOW[lang].spend.more);
    const text = (await line.textContent())!;
    expect(text, lang).not.toMatch(/\d/);
    expect(text, lang).not.toMatch(/USD/i);
    expect(text, lang).not.toMatch(/November|noviembre/i);
  }
  // the generated file holds no amount and no month either
  expect(Object.keys(FIGURES.spend_limit ?? {})).not.toContain("usd");
  expect(Object.keys(FIGURES.spend_limit ?? {})).not.toContain("month");
});

test("the three links: the evaluation, the source, and back to the question page; and the ways in", async ({ page }) => {
  await open(page);
  const links = page.getByTestId("how-links");
  await expect(links.getByRole("link", { name: "The full evaluation, with every table and limit" })).toHaveAttribute("href", EVAL);
  await expect(links.getByRole("link", { name: "Source code" })).toHaveAttribute("href", REPO);
  await expect(links.getByRole("link", { name: "Ask about Costa Rican stamps" })).toHaveAttribute("href", "/");
  await expect(page.getByTestId("site-foot").getByRole("link", { name: "How it works" })).toHaveAttribute("href", URL);
  await expect(page.locator("footer.site-foot")).toBeHidden();         // the research tools' footer is not on this page
  await expect(page.locator("header.masthead").getByRole("link", { name: "How it works" })).toHaveAttribute("href", URL);
  // from the question page, the header's link leads here
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mock(page);
  await page.goto("/");
  await page.locator("header.masthead").getByRole("link", { name: /How it works|Cómo funciona/ }).click();
  await expect(page).toHaveURL(/\/how-it-works$/);
  await expect(page.locator("h1")).toHaveText(H1.en);
});

test("the figures file is what its sources give (scripts/how-figures.mjs --check)", () => {
  // regenerated from eval/outcomes, backend/app/settings.py, the versions and the test files; fails when it differs
  const out = execFileSync(process.execPath, [join(__dirname, "..", "scripts", "how-figures.mjs"), "--check"], { encoding: "utf-8" });
  expect(out).toContain("is up to date");
});
