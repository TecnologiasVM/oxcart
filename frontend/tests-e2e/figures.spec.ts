import { test, expect, Page } from "@playwright/test";
import {
  ANSWER, FIGURES_HOST, ISSUE, STRUCTURED, WRITTEN, ask, box, lines, mock, newest, noOverflow, panel, seed, seedMany, serveFigures,
} from "./helpers";
import { relatedOn } from "../lib/figures";

/*
 * Pictures: the figures of the cited pages, inside the answer (mock pages 70, 72, 73 and 77, since moved from
 * under the answer into its sections), the related pictures under it, and the first screen's plate (pages 01 and 02). Every id, size, document and picture is made up: the pictures are
 * plain PNGs made in the test, served from the routed figures host.
 *
 * The site under test must be built with NEXT_PUBLIC_FIGURES_BASE=https://figures.invalid (the CI
 * workflow and playwright.config.ts set it); without it the page draws no picture at all.
 *
 * The strip of related pictures is drawn unless the site is built with NEXT_PUBLIC_RELATED off (0, false, no,
 * off). CI builds with it unset. Built and run with NEXT_PUBLIC_RELATED=0 (a second build), the test of the
 * off build runs instead of the strip's tests; the figures inside the answer are tested in both.
 */
const RELATED_BUILD = relatedOn(process.env.NEXT_PUBLIC_RELATED);

const id = (n: number) => n.toString(16).padStart(20, "0");
const [BIG, WIDE, SMALL, UNCITED, THIRD] = [id(0xa1), id(0xa2), id(0xb3), id(0xc4), id(0xe5)];
const MORE = Array.from({ length: 11 }, (_, i) => id(0xf00 + i)); // eleven figures of two uncited pages
const SIZES: Record<string, [number, number]> = {
  [BIG]: [520, 305], [WIDE]: [483, 306], [SMALL]: [150, 120], [UNCITED]: [300, 400], [THIRD]: [240, 160],
  ...Object.fromEntries(MORE.map((m, i) => [m, [120 + 30 * i, 90 + 25 * (i % 4)] as [number, number]])),
};
const fig = (fid: string, cls: "A" | "B") => ({ id: fid, width: SIZES[fid][0], height: SIZES[fid][1], class: cls });

/** Four passages: two cited pages carry figures, one cited page carries none, one uncited page carries one. */
const EVIDENCE = {
  ...ANSWER,
  passages: [
    { ...ANSWER.passages[0], figures: [fig(BIG, "B"), fig(WIDE, "B")] },
    { ...ANSWER.passages[1], figures: [fig(SMALL, "A")] },
    { doc_id: "A THIRD DOCUMENT", page: 7, chunk_type: "text", text: "A third made-up passage.", clipped: false, score: 0.7 },
    { doc_id: "AN UNCITED DOCUMENT", page: 1, chunk_type: "text", text: "A fourth made-up passage.", clipped: false, score: 0.6, figures: [fig(UNCITED, "A")] },
  ],
};
const CITES = {
  ...WRITTEN,
  sentences: [
    { text: "The test issue was placed on sale on 20 September 1889.", cites: [1, 2] },
    { text: "Two made-up documents say more about it.", cites: [3, 4] },
  ],
  sources: [
    WRITTEN.sources[0],
    { n: 2, kind: "passage", index: 0, title: "A TEST DOCUMENT, page 12", quotes: ["A passage that answers the question."] },
    { n: 3, kind: "passage", index: 1, title: "ANOTHER DOCUMENT, page 3", quotes: ["A second passage."] },
    { n: 4, kind: "passage", index: 2, title: "A THIRD DOCUMENT, page 7", quotes: ["A third made-up passage."] },
  ],
};
/*
 * A structured answer over three cited pages with figures. "ANOTHER DOCUMENT" is cited in the summary alone;
 * "A TEST DOCUMENT" in the summary and in both sections; "A THIRD DOCUMENT" in a row of the second section's table.
 */
const PLACED_EVIDENCE = { ...EVIDENCE, passages: [EVIDENCE.passages[0], EVIDENCE.passages[1], { ...EVIDENCE.passages[2], figures: [fig(THIRD, "A")] }, EVIDENCE.passages[3]] };
const PLACED = {
  ...STRUCTURED,
  sentences: [
    { text: "The test issue was placed on sale on 20 September 1889.", cites: [1, 3] },
    { text: "A test document says the same.", cites: [2] },
    { text: "The issue has two made-up stamps.", cites: [1] },
    { text: "The first made-up stamp is blue.", cites: [2] },
    { text: "The second made-up stamp is red.", cites: [1] },
    { text: "A test document shows a made-up cover.", cites: [2] },
    { text: "Stamp: T1; Value: 5 c", cites: [4] },
  ],
  layout: {
    summary: [0, 1],
    sections: [
      { heading: "A made-up heading", blocks: [{ type: "paragraph", sentences: [2] }, { type: "list", items: [3, 4] }] },
      { heading: "The made-up stamps", blocks: [{ type: "paragraph", sentences: [5] }, { type: "table", columns: ["Stamp", "Value"], rows: [{ cells: ["T1", "5 c"], sentence: 6 }] }] },
      { heading: "A section that cites no page with figures", blocks: [{ type: "paragraph", sentences: [4] }] },
    ],
    not_found: [],
  },
  sources: [
    STRUCTURED.sources[0],
    { n: 2, id: "L1", kind: "passage", index: 0, title: "A TEST DOCUMENT, page 12", quotes: ["A passage that answers the question."] },
    { n: 3, id: "L2", kind: "passage", index: 1, title: "ANOTHER DOCUMENT, page 3", quotes: ["A second passage."] },
    { n: 4, id: "L3", kind: "passage", index: 2, title: "A THIRD DOCUMENT, page 7", quotes: ["A third made-up passage."] },
  ],
};
/*
 * For the related pictures: two uncited pages with six and five figures, an uncited passage of a CITED page with
 * a figure of its own, and an uncited page that repeats a cited page's figure.
 */
const RELATED_EVIDENCE = {
  ...ANSWER,
  passages: [
    ...EVIDENCE.passages.slice(0, 3),
    { doc_id: "AN UNCITED DOCUMENT", page: 1, chunk_type: "text", text: "A fourth made-up passage.", clipped: false, score: 0.6, figures: MORE.slice(0, 6).map((m) => fig(m, "A")) },
    { doc_id: "A TEST DOCUMENT", page: 12, chunk_type: "text", text: "Another made-up passage of the cited page.", clipped: false, score: 0.5, figures: [fig(UNCITED, "A")] },
    { doc_id: "A REPEATING DOCUMENT", page: 4, chunk_type: "text", text: "A made-up passage with a figure seen before.", clipped: false, score: 0.4, figures: [fig(SMALL, "A")] },
    { doc_id: "A LAST DOCUMENT", page: 9, chunk_type: "text", text: "A last made-up passage.", clipped: false, score: 0.3, figures: MORE.slice(6).map((m) => fig(m, "B")) },
  ],
};
const PLATE = Array.from({ length: 20 }, (_, i) => ({ digest: id(0x1000 + i), width: 200 + 13 * i, height: 320 - 7 * i }));
const PLATE_SIZES = Object.fromEntries(PLATE.map((p) => [p.digest, [p.width, p.height] as [number, number]]));

async function figuresPage(page: Page, width: number, written: object = CITES, evidence: object = EVIDENCE) {
  await page.setViewportSize({ width, height: 900 });
  await mock(page);
  await serveFigures(page, SIZES);
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(written, evidence) }));
  await page.goto("/");
}
const figures = (page: Page) => newest(page).getByTestId("figures");
const related = (page: Page) => newest(page).getByTestId("related-figures");
const loaded = (page: Page, scope: string) => page.waitForFunction((sel) => [...document.querySelectorAll<HTMLImageElement>(`${sel} img`)].every((i) => i.complete && i.naturalWidth > 0), scope);

/** Every drawn picture: its box, its file's pixels, its address. */
const pictures = (page: Page, scope: string) =>
  page.locator(`${scope} img`).evaluateAll((all) =>
    (all as HTMLImageElement[]).map((img) => {
      const r = img.getBoundingClientRect();
      return { w: r.width, h: r.height, nw: img.naturalWidth, nh: img.naturalHeight, src: img.src, alt: img.alt, lazy: img.loading, done: img.complete };
    }));

// ===================================================================== page 70: inside the newest answer

test("an answer written as one paragraph: its figures stand after its text, one group per cited page, none taller than 200 px, never larger than its file", async ({ page }) => {
  await figuresPage(page, 1440);
  await ask(page, "When was the test issue placed on sale?");
  await expect(figures(page)).toHaveCount(1);
  await expect(figures(page)).toBeVisible();
  // inside the answer: under its text, above its sources and its Evidence button
  await expect(newest(page).locator(".a__body").getByTestId("figures")).toHaveCount(1);
  const text = (await newest(page).locator(".a__text").boundingBox())!;
  const foot = (await newest(page).locator(".a__foot").boundingBox())!;
  const block = (await figures(page).boundingBox())!;
  expect(block.y).toBeGreaterThanOrEqual(text.y + text.height);
  expect(block.y + block.height).toBeLessThanOrEqual(foot.y);
  await expect(figures(page)).toContainText("Figures on the cited pages");
  await expect(figures(page)).toContainText("2 of the 3 cited pages have figures.");
  const groups = figures(page).getByTestId("figure-group");
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0)).toContainText("A TEST DOCUMENT");
  await expect(groups.nth(0)).toContainText("page 12");
  await expect(groups.nth(0)).toContainText("See the passage");
  await expect(groups.nth(1)).toContainText("ANOTHER DOCUMENT");
  await expect(figures(page)).not.toContainText("AN UNCITED DOCUMENT");         // an uncited page is not drawn here
  await expect(figures(page).getByTestId("figure")).toHaveCount(3);
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("[data-testid=figures] img")].every((i) => i.complete && i.naturalWidth > 0));
  const shown = await pictures(page, "[data-testid=figures]");
  for (const p of shown) {
    expect(p.h).toBeLessThanOrEqual(200);
    expect(p.w).toBeLessThanOrEqual(p.nw);
    expect(p.h).toBeLessThanOrEqual(p.nh);
    expect(p.src.startsWith(`${FIGURES_HOST}/`)).toBe(true);
    expect(p.src).toMatch(/\/[0-9a-f]{20}\.png$/);
    expect(p.lazy).toBe("lazy");
  }
  // 520 by 305 and 483 by 306 are held to 200 px (the width rounded down); 150 by 120 stays at its own size
  expect(shown.map((p) => Math.round(p.w))).toEqual([340, 315, 150]);
  expect(shown[0].h).toBeGreaterThan(199);
  expect(shown[1].h).toBeGreaterThan(199);
  expect(shown[2].h).toBe(120);
  // alt text built by the page from the class and the place
  expect(shown.map((p) => p.alt)).toEqual([
    "Figure 1 of 2 on this page: a cover or a postal marking",
    "Figure 2 of 2 on this page: a cover or a postal marking",
    "Figure 1 of 1 on this page: a stamp",
  ]);
  await noOverflow(page, "figures, 1440");
});

test("a stored example that came with its answer draws the figures of its cited pages, as a live answer does", async ({ page }) => {
  // the stored answers' file names a passage's figures as a response does (eval/stored_examples.py): by id, size and class
  const question = "A stored example question with figures?";
  const stored = { generated: "2026-11-20", examples: [{ lang: "en", question, level: "advanced", asked: "2026-11-20",
    answer: { ...EVIDENCE, question }, written: { ...CITES, mode: "deep" }, calls: [] }] };
  await page.setViewportSize({ width: 1440, height: 900 });
  await mock(page, { stored });
  await serveFigures(page, SIZES);
  const asked: string[] = [];
  page.on("request", (request) => /\/api\/(chat|ask)$/.test(request.url()) && asked.push(request.url()));
  await page.goto("/");
  await page.getByRole("button", { name: question }).click();
  await expect(newest(page).getByTestId("stored-tag")).toBeVisible();
  await expect(figures(page)).toBeVisible();
  await expect(figures(page)).toContainText("2 of the 3 cited pages have figures.");
  await expect(figures(page).getByTestId("figure-group")).toHaveCount(2);
  await expect(figures(page)).not.toContainText("AN UNCITED DOCUMENT");
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("[data-testid=figures] img")].every((i) => i.complete && i.naturalWidth > 0));
  const shown = await pictures(page, "[data-testid=figures]");
  expect(shown.map((p) => Math.round(p.w))).toEqual([340, 315, 150]);              // the sizes a live answer's figures have
  expect(shown.every((p) => /\/[0-9a-f]{20}\.png$/.test(p.src) && p.src.startsWith(`${FIGURES_HOST}/`))).toBe(true);
  // and inside Evidence, with its passage
  await figures(page).getByTestId("figure-group").first().click();
  await expect(panel(page).getByTestId("passage-figures")).toHaveCount(3);
  expect(asked).toEqual([]);                                                        // opened without a search
  await noOverflow(page, "a stored example's figures, 1440");
});

test("a picture whose file fails is taken out, and its group when none is left; the counts follow", async ({ page }) => {
  // WIDE and SMALL have no file on the host: the first group keeps one picture, the second group goes
  await page.setViewportSize({ width: 1440, height: 900 });
  await mock(page);
  await serveFigures(page, { [BIG]: SIZES[BIG], [UNCITED]: SIZES[UNCITED] });
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(CITES, EVIDENCE) }));
  await page.goto("/");
  await ask(page, "A question whose pictures are partly gone?");
  await figures(page).scrollIntoViewIfNeeded();
  await expect(figures(page).getByTestId("figure-group")).toHaveCount(1);
  await expect(figures(page).getByTestId("figure")).toHaveCount(1);
  await expect(figures(page)).toContainText("1 of the 3 cited pages has figures.");
  expect((await pictures(page, '[data-testid="figures"]')).map((p) => p.alt)).toEqual(["Figure 1 of 1 on this page: a cover or a postal marking"]);
  // inside Evidence: the first passage keeps one, the second passage's block is gone with its count
  await figures(page).getByTestId("figure-group").click();
  await expect(panel(page).getByTestId("passage-figures")).toHaveCount(2);            // the first cited page and the uncited one
  await expect(panel(page).getByTestId("passage-figures-count")).toHaveText(["1 figure", "1 figure"]);
});

test("when every picture of the cited pages fails, the figures leave the turn", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mock(page);                                           // the figures host answers 404 for every file
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(CITES, EVIDENCE) }));
  await page.goto("/");
  await ask(page, "A question whose pictures are all gone?");
  await newest(page).getByTestId("evidence-button").scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 2000);
  await expect(figures(page)).toHaveCount(0);
  await expect(newest(page).locator("img")).toHaveCount(0);
});

test("a picture's box is held on its tint before its file arrives, and nothing moves when it does", async ({ page }) => {
  await figuresPage(page, 1440);
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(`${FIGURES_HOST}/*.png`, async (route) => {
    await held;
    await route.fallback();
  });
  await ask(page, "When was the test issue placed on sale?");
  await expect(figures(page)).toBeVisible();
  const before = await pictures(page, "[data-testid=figures]");
  expect(before.every((p) => !p.done || p.nw === 0)).toBe(true);                 // no file has arrived
  expect(before.map((p) => Math.round(p.w))).toEqual([340, 315, 150]);
  expect(before.every((p) => p.h > 119 && p.h <= 200)).toBe(true);
  const sizes = before.map((p) => [p.w, p.h]);
  const tint = await figures(page).locator("img").first().evaluate((img) => getComputedStyle(img).backgroundColor);
  expect(tint).not.toBe("rgba(0, 0, 0, 0)");
  const last = async () => (await figures(page).getByTestId("figure-group").last().boundingBox())!;
  const groupBefore = await last();
  release();
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("[data-testid=figures] img")].every((i) => i.complete && i.naturalWidth > 0));
  const groupAfter = await last();
  expect(groupAfter.y).toBe(groupBefore.y);
  expect(groupAfter.height).toBe(groupBefore.height);
  expect((await pictures(page, "[data-testid=figures]")).map((p) => [p.w, p.h])).toEqual(sizes);
});

// ===================================================================== in the section that cites them

for (const how of ["live", "stored"] as const) {
  test(`a ${how} answer with sections: each cited page's group stands after the first section that cites it, each figure once`, async ({ page }) => {
    const question = "A made-up question with sections and figures?";
    const asked: string[] = [];
    page.on("request", (request) => /\/api\/(chat|ask)$/.test(request.url()) && asked.push(request.url()));
    if (how === "live") {
      await figuresPage(page, 1440, PLACED, PLACED_EVIDENCE);
      await ask(page, question);
    } else {
      const stored = { generated: "2026-11-20", examples: [{ lang: "en", question, level: "advanced", asked: "2026-11-20",
        answer: { ...PLACED_EVIDENCE, question }, written: { ...PLACED, mode: "deep" }, calls: [] }] };
      await page.setViewportSize({ width: 1440, height: 900 });
      await mock(page, { stored });
      await serveFigures(page, SIZES);
      await page.goto("/");
      await page.getByRole("button", { name: question }).click();
      await expect(newest(page).getByTestId("stored-tag")).toBeVisible();
    }
    await expect(figures(page)).toHaveCount(3);
    await expect(figures(page).getByTestId("figure")).toHaveCount(4);              // two, one and one: none drawn twice
    // cited in the summary alone: after the summary, before the first section
    const afterSummary = newest(page).locator('.a__body > [data-testid="figures"]');
    await expect(afterSummary).toHaveCount(1);
    await expect(afterSummary).toHaveAttribute("data-place", "summary");
    await expect(afterSummary.getByTestId("figure-group")).toHaveText(/ANOTHER DOCUMENT/);
    const summary = (await newest(page).getByTestId("answer-summary").boundingBox())!;
    const sections = newest(page).getByTestId("answer-section");
    const top = (await afterSummary.boundingBox())!;
    expect(top.y).toBeGreaterThanOrEqual(summary.y + summary.height);
    expect(top.y + top.height).toBeLessThanOrEqual((await sections.nth(0).boundingBox())!.y);
    // cited in the summary and in both sections: in the first section, under its text, and not again in the second
    const first = sections.nth(0).getByTestId("figures");
    await expect(first.getByTestId("figure-group")).toHaveText([/A TEST DOCUMENT/]);
    await expect(first.getByTestId("figure")).toHaveCount(2);
    const list = (await sections.nth(0).getByTestId("answer-list").boundingBox())!;
    expect((await first.boundingBox())!.y).toBeGreaterThanOrEqual(list.y + list.height);
    // cited in a row of the second section's table: after that table
    const second = sections.nth(1).getByTestId("figures");
    await expect(second.getByTestId("figure-group")).toHaveText([/A THIRD DOCUMENT/]);
    const table = (await sections.nth(1).getByTestId("answer-table").boundingBox())!;
    expect((await second.boundingBox())!.y).toBeGreaterThanOrEqual(table.y + table.height);
    await expect(sections.nth(2).getByTestId("figures")).toHaveCount(0);           // a section that cites none keeps no room
    // what these pictures are is said once, at the first place drawn
    await expect(newest(page).getByTestId("figures-say")).toHaveCount(1);
    await expect(afterSummary.getByTestId("figures-say")).toHaveText("Crops of the pages this answer cites. They show what is on those pages; they are not pictures of the answer. 3 of the 3 cited pages have figures.");
    // the same sizes and words as ever, and the group still opens Evidence on its page's figures
    await loaded(page, "[data-testid=figures]");
    expect((await pictures(page, "[data-testid=figures]")).map((p) => [Math.round(p.w), p.alt])).toEqual([
      [150, "Figure 1 of 1 on this page: a stamp"],
      [340, "Figure 1 of 2 on this page: a cover or a postal marking"],
      [315, "Figure 2 of 2 on this page: a cover or a postal marking"],
      [240, "Figure 1 of 1 on this page: a stamp"],
    ]);
    await second.getByTestId("figure-group").click();
    await expect(page.getByTestId("tab-found")).toHaveAttribute("aria-selected", "true");
    await expect(panel(page).getByTestId("passage-figures").nth(2)).toBeFocused();
    await expect(panel(page).getByTestId("passage-figures").nth(2)).toContainText("Figures on A THIRD DOCUMENT, page 7");
    await page.keyboard.press("Escape");
    await expect(second.getByTestId("figure-group")).toBeFocused();
    // the one uncited page's figure is a related picture, under the answer, and in no cited group
    await expect(figures(page).filter({ hasText: "AN UNCITED DOCUMENT" })).toHaveCount(0);
    await expect(related(page).getByTestId("related-figure")).toHaveCount(RELATED_BUILD ? 1 : 0);
    // a cited page's figure carries neither the tag nor the dashed outline of what was found and not cited
    await expect(figures(page).getByTestId("related-tag")).toHaveCount(0);
    await expect(figures(page).getByText("not cited")).toHaveCount(0);
    expect(await newest(page).locator("[data-testid=figures] *").evaluateAll((all) => all.filter((el) => /dashed/.test(getComputedStyle(el).borderStyle + getComputedStyle(el).outlineStyle)).length)).toBe(0);
    if (how === "stored") expect(asked).toEqual([]);                                // opened without a search
    for (const width of [360, 820, 1100, 1280, 1440, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      await noOverflow(page, `figures in sections, ${how}, ${width}`);
    }
    // in Spanish
    await page.getByTestId("lang-toggle").click();
    await expect(afterSummary).toContainText("Figuras de las páginas citadas");
    await expect(afterSummary.getByTestId("figures-say")).toContainText("3 de las 3 páginas citadas tienen figuras.");
  });
}

// ===================================================================== related pictures: found, not cited

test("related pictures: one strip under the answer of the figures of pages found and not cited, at most eight, each a way to its passage", async ({ page }) => {
  test.skip(!RELATED_BUILD, "built with NEXT_PUBLIC_RELATED off: the test of the off build runs instead");
  await figuresPage(page, 1440, CITES, RELATED_EVIDENCE);
  await ask(page, "When was the test issue placed on sale?");
  await expect(related(page)).toBeVisible();
  await expect(related(page)).toContainText("Related pictures");
  await expect(related(page)).toContainText("Figures on pages the search found and the answer does not cite. Nothing the answer says rests on them.");
  await expect(related(page)).toContainText("8 of 11 are shown; the others are with their passages in Evidence.");
  // under the answer: after its sources and its Evidence button, and outside the answer's text
  const button = (await newest(page).getByTestId("evidence-button").boundingBox())!;
  expect((await related(page).boundingBox())!.y).toBeGreaterThanOrEqual(button.y + button.height);
  await expect(newest(page).locator(".a__body").getByTestId("related-figure")).toHaveCount(0);
  await expect(related(page).getByTestId("figure-group")).toHaveCount(0);
  // eight, in the order found: six of the first uncited page, two of the last. Never a cited page's figure,
  // never the figure of an uncited passage of a cited page, never one a cited page has already
  const items = related(page).getByTestId("related-figure");
  await expect(items).toHaveCount(8);
  await loaded(page, "[data-testid=related-figures]");
  const shown = await pictures(page, "[data-testid=related-figures]");
  expect(shown.map((p) => p.src)).toEqual(MORE.slice(0, 8).map((m) => `${FIGURES_HOST}/${m}.png`));
  for (const p of shown) {
    expect(p.h).toBeLessThanOrEqual(120);
    expect(p.w).toBeLessThanOrEqual(p.nw);
    expect(p.lazy).toBe("lazy");
  }
  expect(shown[0].alt).toBe("Figure 1 of 6 on this page: a stamp");
  expect(shown[7].alt).toBe("Figure 2 of 5 on this page: a cover or a postal marking");
  await expect(items.nth(0)).toContainText("AN UNCITED DOCUMENT");
  await expect(items.nth(0)).toContainText("page 1");
  await expect(items.nth(7)).toContainText("A LAST DOCUMENT");
  // each picture says by itself that it is apart from the answer's sources: a tag on the picture, the first
  // words of its button's name, and the dashed outline Evidence's graph uses for what was found and not cited
  await expect(related(page).getByTestId("related-tag")).toHaveCount(8);
  for (const tag of await related(page).getByTestId("related-tag").all()) await expect(tag).toHaveText("not cited");
  await expect(related(page).getByRole("button", { name: /^not cited Figure 1 of 6 on this page: a stamp AN UNCITED DOCUMENT page 1 ?\. See the passage$/ })).toHaveCount(1);
  const frames = await related(page).locator(".rel__pic").evaluateAll((all) => all.map((el) => {
    const [frame, tag, img] = [el.getBoundingClientRect(), el.querySelector(".rel__tag")!.getBoundingClientRect(), el.querySelector("img")!.getBoundingClientRect()];
    return { style: getComputedStyle(el).borderTopStyle, onPicture: tag.left >= frame.left && tag.top >= frame.top && tag.right <= frame.right && tag.bottom <= img.bottom, tagHeight: tag.height };
  }));
  expect(frames).toHaveLength(8);
  for (const f of frames) {
    expect(f.style).toBe("dashed");
    expect(f.onPicture).toBe(true);
    expect(f.tagHeight).toBeGreaterThan(0);
  }
  const graphStyle = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.className = "dn dn--found";
    document.querySelector(".ask")!.appendChild(probe);
    const style = getComputedStyle(probe);
    const said = `${style.borderTopStyle} ${style.borderTopColor}`;
    probe.remove();
    return said;
  });
  expect(await related(page).locator(".rel__pic").first().evaluate((el) => `${getComputedStyle(el).borderTopStyle} ${getComputedStyle(el).borderTopColor}`)).toBe(graphStyle);
  // the cited pages' figures stand in the answer, and none of them is in the strip
  const cited = (await pictures(page, "[data-testid=figures]")).map((p) => p.src);
  expect(cited).toHaveLength(3);
  expect(shown.some((p) => cited.includes(p.src))).toBe(false);
  // every control at least 44 px, and reached by keyboard with its focus shown
  for (const b of await items.evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).map((r) => [r.width, r.height]))) {
    expect(b[0]).toBeGreaterThanOrEqual(44);
    expect(b[1]).toBeGreaterThanOrEqual(44);
  }
  // a picture opens Evidence on Cards and passages, at its own passage's figures, and focus comes back to it
  await items.nth(7).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("tab-found")).toHaveAttribute("aria-selected", "true");
  const block = panel(page).locator('[data-testid="passage-figures"]:focus');
  await expect(block).toContainText("Figures on A LAST DOCUMENT, page 9");
  await page.keyboard.press("Escape");
  await expect(items.nth(7)).toBeFocused();
  // the strip scrolls inside itself; the page never does, at any width
  for (const width of [360, 820, 1100, 1280, 1440, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await noOverflow(page, `related pictures, ${width}`);
    await items.nth(7).focus();
    await noOverflow(page, `related pictures, the last one focused, ${width}`);
  }
  const strip = await related(page).locator("ul").evaluate((el) => ({ inside: el.scrollWidth - el.clientWidth, style: getComputedStyle(el).overflowX }));
  expect(strip.style).toBe("auto");
  expect(strip.inside).toBeGreaterThan(0);                                       // at 1600 px eight pictures are wider than the thread
  // in Spanish
  await page.getByTestId("lang-toggle").click();
  await expect(related(page)).toContainText("Imágenes relacionadas");
  await expect(related(page)).toContainText("Se muestran 8 de 11; las demás están con sus pasajes en Evidencia.");
  for (const tag of await related(page).getByTestId("related-tag").all()) await expect(tag).toHaveText("no citada");
  await expect(related(page).getByRole("button", { name: /^no citada Figura 1 de 6 de esta página/ })).toHaveCount(1);
});

test("related pictures: eight or fewer are all shown and nothing is said of others; an older answer draws none", async ({ page }) => {
  test.skip(!RELATED_BUILD, "built with NEXT_PUBLIC_RELATED off: the test of the off build runs instead");
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, [
    { question: "When was the test issue placed on sale?", written: CITES, evidence: EVIDENCE },
    { question: "And who printed it?", written: CITES, evidence: EVIDENCE },
  ]);
  await mock(page);
  await serveFigures(page, SIZES);
  await page.goto("/");
  await expect(page.getByTestId("turn")).toHaveCount(2);
  await expect(page.getByTestId("related-figures")).toHaveCount(1);              // the newest answer's alone
  await expect(related(page).getByTestId("related-figure")).toHaveCount(1);
  await expect(related(page)).toContainText("AN UNCITED DOCUMENT");
  await expect(related(page)).not.toContainText("are shown");
  await expect(page.getByTestId("turn").first().locator("img")).toHaveCount(0);
});

test("the strip's build setting: on unless it is one of the off values", () => {
  for (const raw of [undefined, "", "1", "true", "yes", "on", "anything"]) expect(relatedOn(raw)).toBe(true);
  for (const raw of ["0", "false", "no", "off", " OFF ", "False"]) expect(relatedOn(raw)).toBe(false);
});

test("a build with the related pictures off draws no strip and leaves no text of one; the figures in the answer and in Evidence stay", async ({ page }) => {
  test.skip(RELATED_BUILD, "built with the related pictures on: the strip's tests run instead");
  await figuresPage(page, 1440, CITES, RELATED_EVIDENCE);
  await ask(page, "When was the test issue placed on sale?");
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  // the cited pages' figures stand in the answer as in any build
  await loaded(page, "[data-testid=figures]");
  expect(await pictures(page, "[data-testid=figures]")).toHaveLength(3);
  // no strip, no heading, no line, no tag, and no picture of an uncited page in the turn
  await expect(page.getByTestId("related-figures")).toHaveCount(0);
  await expect(page.getByTestId("related-figure")).toHaveCount(0);
  await expect(page.getByTestId("related-tag")).toHaveCount(0);
  for (const said of ["Related pictures", "Figures on pages the search found", "not cited", "are shown; the others"]) await expect(newest(page)).not.toContainText(said);
  expect((await pictures(page, "[data-testid=turn]")).some((p) => MORE.some((m) => p.src.endsWith(`${m}.png`)))).toBe(false);
  const lastPart = await newest(page).getByTestId("written-answer").evaluate((el) => el.lastElementChild?.className);
  expect(lastPart).toBe("a__foot");
  // in Spanish too
  await page.getByTestId("lang-toggle").click();
  for (const said of ["Imágenes relacionadas", "no citada"]) await expect(newest(page)).not.toContainText(said);
  await page.getByTestId("lang-toggle").click();
  // Evidence keeps the uncited pages' figures with their passages
  await newest(page).getByTestId("evidence-button").click();
  await page.getByTestId("tab-found").click();
  await expect(panel(page).getByTestId("passage-figures").filter({ hasText: "AN UNCITED DOCUMENT" })).not.toHaveCount(0);
  await expect(panel(page)).toContainText("6 figures");                          // folded with its passage, as in any build
  await noOverflow(page, "related pictures off");
});

// ===================================================================== page 73: no figure

test("no figures: a turn whose pages carry none draws nothing and keeps no room", async ({ page }) => {
  // the cited pages carry no figure; an uncited one does: it is a related picture, and nothing stands in the answer
  const evidence = { ...ANSWER, passages: [ANSWER.passages[0], ANSWER.passages[1], EVIDENCE.passages[3]] };
  await figuresPage(page, 1440, WRITTEN, evidence);
  await ask(page, "When was the test issue placed on sale?");
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  await expect(page.getByTestId("figures")).toHaveCount(0);
  await expect(newest(page).locator(".a__body img")).toHaveCount(0);
  await expect(related(page).getByTestId("related-figure")).toHaveCount(RELATED_BUILD ? 1 : 0);
  // no page with a figure at all: the answer ends with its foot, no frame, no room
  await page.unroute("**/api/chat");
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(WRITTEN, ANSWER) }));
  await page.evaluate(() => window.localStorage.removeItem("oxcart-conversations"));
  await page.reload();
  await ask(page, "When was the test issue placed on sale?");
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  await expect(page.getByTestId("figures")).toHaveCount(0);
  await expect(page.getByTestId("related-figures")).toHaveCount(0);
  await expect(page.locator(".turn img")).toHaveCount(0);
  const lastPart = await newest(page).getByTestId("written-answer").evaluate((el) => el.lastElementChild?.className);
  expect(lastPart).toBe("a__foot");
  // a figure that is not well formed is never drawn, and nothing it holds becomes an address
  const odd = { ...ANSWER, passages: [{ ...ANSWER.passages[0], figures: [
    { id: "../../evil", width: 10, height: 10, class: "A" }, { id: "javascript:alert(1)", width: 10, height: 10, class: "B" },
    { id: id(0xd5), width: 0, height: 10, class: "A" }, { id: id(0xd6), width: 10, height: 10, class: "C" },
  ] }, ANSWER.passages[1]] };
  await page.unroute("**/api/chat");
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(WRITTEN, odd) }));
  await ask(page, "And which documents mention it?");
  await expect(page.getByTestId("turn")).toHaveCount(2);
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  await expect(page.getByTestId("figures")).toHaveCount(0);
  await expect(page.locator(".conv img")).toHaveCount(0);
});

// ===================================================================== page 72: inside Evidence

test("the group opens Evidence on Cards and passages, at that page's figures", async ({ page }) => {
  await figuresPage(page, 1440);
  await ask(page, "When was the test issue placed on sale?");
  const group = figures(page).getByTestId("figure-group").nth(1);
  await group.click();
  await expect(panel(page)).toBeVisible();
  await expect(page.getByTestId("tab-found")).toHaveAttribute("aria-selected", "true");
  const block = panel(page).getByTestId("passage-figures").nth(1);
  await expect(block).toBeFocused();
  await expect(block).toContainText("Figures on ANOTHER DOCUMENT, page 3");
  // in the panel's view, under its bar
  const b = (await block.boundingBox())!;
  const tabs = (await page.locator(".evp .tabs").boundingBox())!;
  expect(b.y).toBeGreaterThanOrEqual(tabs.y + tabs.height - 1);
  expect(b.y).toBeLessThan(900);
  // closed, focus goes back to the group
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(group).toBeFocused();
});

test("the group is reached by keyboard, shows its focus, and opens Evidence with Enter", async ({ page }) => {
  await figuresPage(page, 820);
  await ask(page, "When was the test issue placed on sale?");
  await expect(figures(page)).toBeVisible();
  await newest(page).getByTestId("source-mark").first().focus();           // the group stands after the text: its marks come first
  let reached = false;
  for (let i = 0; i < 12 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await figures(page).getByTestId("figure-group").first().evaluate((el) => el === document.activeElement);
  }
  expect(reached).toBe(true);
  const group = figures(page).getByTestId("figure-group").first();
  const ring = await group.evaluate((el) => {
    const s = getComputedStyle(el);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
  expect(ring.style).not.toBe("none");
  expect(ring.width).toBeGreaterThanOrEqual(2);
  // clear of the box pinned at the foot
  const clear = await group.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const dock = document.querySelector<HTMLElement>(".dock")!;
    const pinned = (getComputedStyle(dock).display === "contents" ? document.querySelector<HTMLElement>("form.composer")! : dock).getBoundingClientRect();
    return r.top >= 0 && (r.bottom <= pinned.top || r.top >= pinned.bottom);
  });
  expect(clear).toBe(true);
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByTestId("passage-figures").first()).toBeFocused();
});

test("inside Evidence a page's figures stand under its passage at their own size, with a count in its head line", async ({ page }) => {
  await figuresPage(page, 1440);
  await ask(page, "When was the test issue placed on sale?");
  await figures(page).getByTestId("figure-group").first().click();
  const passages = panel(page).getByTestId("passage");
  await expect(passages).toHaveCount(4);
  await expect(passages.nth(0).getByTestId("passage-figures-count")).toHaveText("2 figures");
  await expect(passages.nth(1).getByTestId("passage-figures-count")).toHaveText("1 figure");
  await expect(passages.nth(2).getByTestId("passage-figures-count")).toHaveCount(0);
  await expect(passages.nth(3).getByTestId("passage-figures-count")).toHaveText("1 figure");   // an uncited page's figure stands with its passage
  await expect(passages.nth(0).getByTestId("passage-figures")).toContainText("Figures on A TEST DOCUMENT, page 12");
  // under the passage's text
  const text = (await passages.nth(0).locator(".ev-passage__text").boundingBox())!;
  expect((await passages.nth(0).getByTestId("passage-figures").boundingBox())!.y).toBeGreaterThan(text.y + text.height - 1);
  await passages.nth(3).locator("summary").click();
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("#evidence-panel img")].every((i) => i.complete && i.naturalWidth > 0));
  const shown = await pictures(page, "#evidence-panel");
  expect(shown.map((p) => [Math.round(p.w), Math.round(p.h)])).toEqual([[520, 305], [483, 306], [150, 120], [300, 400]]);
  await noOverflow(page, "evidence figures, 1440");
  // on a phone they narrow to the sheet, never beyond their own size
  await page.setViewportSize({ width: 360, height: 800 });
  for (const p of await pictures(page, "#evidence-panel")) {
    expect(p.w).toBeLessThanOrEqual(p.nw);
    expect(p.w).toBeLessThanOrEqual(360);
  }
  await noOverflow(page, "evidence figures, 360");
});

// ===================================================================== page 77: an older answer

test("an older answer counts its figures beside its Evidence button; its pictures are one step away", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, [
    { question: "When was the test issue placed on sale?", written: CITES, evidence: EVIDENCE },
    { question: "And who printed it?", written: WRITTEN },
  ]);
  await mock(page);
  await serveFigures(page, SIZES);
  await page.goto("/");
  await expect(page.getByTestId("turn")).toHaveCount(2);
  const older = page.getByTestId("turn").first();
  await expect(older.locator(".evrow__counts")).toHaveText("4 sources · 3 figures");
  await expect(older.getByTestId("figures")).toHaveCount(0);
  await expect(older.locator("img")).toHaveCount(0);
  await older.getByTestId("evidence-button").click();
  await page.getByTestId("tab-found").click();
  await expect(panel(page).getByTestId("passage-figures")).toHaveCount(3);
  // in Spanish
  await page.getByTestId("lang-toggle").click();
  await expect(older.locator(".evrow__counts")).toHaveText("4 fuentes · 3 figuras");
});

// ===================================================================== kept in the browser

test("a kept turn keeps its figures' ids and sizes; a follow-up sends nothing about figures", async ({ page }) => {
  await figuresPage(page, 1440);
  await ask(page, "When was the test issue placed on sale?");
  await expect(figures(page).getByTestId("figure")).toHaveCount(3);
  const kept = await page.evaluate(() => JSON.parse(window.localStorage.getItem("oxcart-conversations") || "{}"));
  const passages = kept.conversations[0].turns[0].answer.passages;
  expect(passages[0].figures).toEqual([{ id: BIG, width: 520, height: 305, class: "B" }, { id: WIDE, width: 483, height: 306, class: "B" }]);
  expect(JSON.stringify(kept)).not.toContain(FIGURES_HOST);                       // ids, never an address
  const bodies: string[] = [];
  page.on("request", (r) => r.url().endsWith("/api/chat") && bodies.push(r.postData() ?? ""));
  await ask(page, "And who printed it?");
  await expect(page.getByTestId("turn")).toHaveCount(2);
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).not.toMatch(/figure|[0-9a-f]{20}|\.png/i);
  expect(Object.keys(JSON.parse(bodies[0]))).toEqual(["question", "thread"]);
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("turn")).toHaveCount(2);
  await expect(page.getByTestId("turn").first().locator(".evrow__counts")).toHaveText("4 sources · 3 figures");
});

// ===================================================================== pages 01 and 02: the plate

async function firstScreen(page: Page, width: number, list: unknown = PLATE, opts: { status?: number; delay?: number; raw?: string } = {}) {
  await page.setViewportSize({ width, height: 900 });
  await mock(page);
  await serveFigures(page, PLATE_SIZES);
  await page.route(`${FIGURES_HOST}/first-screen.json`, async (route) => {
    if (opts.delay) await new Promise((r) => setTimeout(r, opts.delay));
    try {
      if (opts.raw !== undefined) await route.fulfill({ contentType: "application/json", body: opts.raw });
      else await route.fulfill({ status: opts.status ?? 200, json: list });
    } catch {
      /* the page gave up waiting: the request is gone */
    }
  });
}
const plate = (page: Page) => page.getByTestId("plate");
const shownCells = (page: Page) => plate(page).locator("li").evaluateAll((all) => all.filter((li) => getComputedStyle(li).display !== "none").length);

test("the first screen's plate, from the list on the figures host", async ({ page }) => {
  await firstScreen(page, 1440);
  await page.goto("/");
  await expect(plate(page)).toBeVisible();
  await expect(plate(page).locator("img")).toHaveCount(20);
  expect(await shownCells(page)).toBe(20);
  await expect(plate(page)).toContainText("Crops from the scanned philatelic literature the service searches.");
  // decoration: no alt text, the list out of the reading order, the caption says what they are
  expect(await plate(page).locator("img").evaluateAll((all) => all.map((i) => i.getAttribute("alt")))).toEqual(Array(20).fill(""));
  await expect(plate(page).locator("ul")).toHaveAttribute("aria-hidden", "true");
  // beside the box from 1040 px, and the box keeps its place above the questions
  const q = (await box(page).boundingBox())!;
  const p = (await plate(page).boundingBox())!;
  expect(p.x).toBeGreaterThan(q.x + q.width);
  expect(p.y).toBeLessThan(q.y);
  // each crop in a square cell, never larger than its file
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("[data-testid=plate] img")].every((i) => i.complete && i.naturalWidth > 0));
  const cells = await plate(page).locator("li").evaluateAll((all) => all.map((li) => {
    const r = li.getBoundingClientRect();
    const img = li.querySelector("img")!;
    return { square: Math.abs(r.width - r.height) < 1.5, src: img.src, nw: img.naturalWidth };
  }));
  expect(cells.every((c) => c.square)).toBe(true);
  expect(cells.map((c) => c.src)).toEqual(PLATE.map((x) => `${FIGURES_HOST}/${x.digest}.png`));
  for (const width of [360, 820, 1100, 1280, 1440, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await noOverflow(page, `plate, ${width}`);
  }
  // on a phone the plate comes first, edge to edge: one band of eight, in two rows of four, above the title
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await shownCells(page)).toBe(8);
  const band = (await plate(page).locator("ul").boundingBox())!;
  expect([Math.round(band.x), Math.round(band.width)]).toEqual([0, 360]);
  expect(await plate(page).locator("li").evaluateAll((all) => new Set(all.filter((li) => getComputedStyle(li).display !== "none").map((li) => Math.round(li.getBoundingClientRect().top))).size)).toBe(2);
  const title = (await page.locator("h1").first().boundingBox())!;
  expect((await plate(page).boundingBox())!.y + (await plate(page).boundingBox())!.height).toBeLessThanOrEqual(title.y);
  await noOverflow(page, "plate, 360");
  // between a phone and two columns it comes first too, as one row of eight
  await page.setViewportSize({ width: 820, height: 900 });
  expect(await shownCells(page)).toBe(8);
  expect(await plate(page).locator("li").evaluateAll((all) => new Set(all.filter((li) => getComputedStyle(li).display !== "none").map((li) => Math.round(li.getBoundingClientRect().top))).size)).toBe(1);
  expect((await plate(page).boundingBox())!.y).toBeLessThan((await page.locator("h1").first().boundingBox())!.y);
});

test("a picture of the plate whose file fails leaves its cell; with none left the first screen is today's", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mock(page);
  const kept = Object.fromEntries(Object.entries(PLATE_SIZES).slice(0, 18));
  await serveFigures(page, kept);
  await page.route(`${FIGURES_HOST}/first-screen.json`, (route) => route.fulfill({ json: PLATE, headers: { "Access-Control-Allow-Origin": "*" } }));
  await page.goto("/");
  await expect(plate(page).locator("img")).toHaveCount(18);
  // none left: no plate, and the first screen in one column
  await page.unroute(`${FIGURES_HOST}/*.png`);
  await page.reload();
  await expect(page.getByLabel("Your question")).toBeVisible();
  await expect(plate(page)).toHaveCount(0);
});

test("the plate beside the box with the rail of kept conversations (page 02)", async ({ page }) => {
  await seedMany(page, [{ id: "c-one", at: new Date().toISOString(), turns: [{ question: "When was the test issue placed on sale?", written: WRITTEN }] }], "c-new");
  await firstScreen(page, 1440);
  await page.goto("/");
  await expect(page.getByTestId("rail")).toBeVisible();
  await expect(plate(page)).toBeVisible();
  const rail = (await page.getByTestId("rail").boundingBox())!;
  const q = (await box(page).boundingBox())!;
  const p = (await plate(page).boundingBox())!;
  expect(rail.x + rail.width).toBeLessThanOrEqual(q.x);
  expect(p.x).toBeGreaterThan(q.x + q.width);
  for (const width of [1100, 1280, 1440, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await noOverflow(page, `plate and rail, ${width}`);
  }
});

test("the first screen with no list is today's: nothing drawn, nothing kept", async ({ page }) => {
  // today's first screen, measured with the list missing
  await firstScreen(page, 1440, null, { status: 404 });
  await page.goto("/");
  await expect(box(page)).toBeVisible();
  await page.waitForTimeout(300);
  await expect(plate(page)).toHaveCount(0);
  const today = (await page.locator(".first__head").boundingBox())!;
  // missing, malformed, partly malformed and slow lists: the same first screen
  const cases: [string, unknown, { status?: number; delay?: number; raw?: string }][] = [
    ["malformed", null, { raw: "{not json" }],
    ["not a list", { digest: PLATE[0].digest }, {}],
    ["one entry is not an id", [...PLATE.slice(0, 3), { digest: "../x", width: 10, height: 10 }], {}],
    ["empty", [], {}],
    ["slow", PLATE, { delay: 3500 }],
  ];
  for (const [what, list, opts] of cases) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await firstScreen(page, 1440, list, opts);
    await page.reload();
    await expect(box(page)).toBeVisible();
    await page.waitForTimeout(what === "slow" ? 4000 : 300);
    await expect(plate(page), what).toHaveCount(0);
    expect((await page.locator(".first__head").boundingBox())!, what).toEqual(today);
  }
});

// ===================================================================== every width, and screenshots

test("no horizontal overflow with figures, in the thread and in Evidence, at 360, 820, 1100, 1280, 1440 and 1600 px", async ({ page }) => {
  await figuresPage(page, 1440);
  await ask(page, "When was the test issue placed on sale?");
  await expect(figures(page)).toBeVisible();
  for (const width of [360, 820, 1100, 1280, 1440, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await noOverflow(page, `figures, ${width}`);
    for (const p of await pictures(page, "[data-testid=figures]")) expect(p.h, `${width}`).toBeLessThanOrEqual(200);
    await figures(page).getByTestId("figure-group").first().click();
    await expect(panel(page)).toBeVisible();
    await noOverflow(page, `figures in Evidence, ${width}`);
    await page.getByTestId("evidence-close").click();
  }
});

test("screenshots of the figure states at 360 and 1440 px (kept under test-results, not committed)", async ({ page }) => {
  test.setTimeout(120_000);
  const shot = (name: string, width: number) => page.screenshot({ path: `test-results/screens/figures-${name}-${width}.png`, fullPage: true });
  for (const width of [360, 1440]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await firstScreen(page, width);
    await page.goto("/");
    await page.evaluate(() => window.localStorage.removeItem("oxcart-conversations"));
    await page.reload();
    await expect(plate(page)).toBeVisible();
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("[data-testid=plate] img")].filter((i) => i.offsetParent).every((i) => i.complete));
    await shot("01-first-plate", width);
    await serveFigures(page, SIZES);
    await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(CITES, EVIDENCE) }));
    await ask(page, "When was the test issue placed on sale?");
    await expect(figures(page)).toBeVisible();
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("[data-testid=figures] img")].every((i) => i.complete));
    await shot("70-figures", width);
    await figures(page).getByTestId("figure-group").first().click();
    await expect(panel(page)).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/screens/figures-72-evidence-${width}.png` });
    await page.getByTestId("evidence-close").click();
    await expect(panel(page)).toHaveCount(0);
    await page.unroute("**/api/chat");
    await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines({ ...WRITTEN, sources: [WRITTEN.sources[0]], sentences: [{ ...WRITTEN.sentences[0], cites: [1] }] }, { ...ANSWER, issues: [ISSUE] }) }));
    await ask(page, "And who printed it?");
    await expect(page.getByTestId("turn")).toHaveCount(2);
    await expect(newest(page).getByTestId("written-answer")).toBeVisible();
    await shot("73-77-none-and-older", width);
  }
});
