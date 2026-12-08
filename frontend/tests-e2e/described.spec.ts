import { test, expect, Page } from "@playwright/test";
import { ANSWER, FIGURES_HOST, WRITTEN, ask, lines, mock, newest, noOverflow, seed, serveFigures } from "./helpers";
import { describedPictures, keepDescribed, relatedOn } from "../lib/figures";

/*
 * Pictures found by description: the strip of its own under the answer, drawn only when a response holds
 * `pictures_by_description` (the backend's FIGURE_SEARCH setting, off by default), and closed until the visitor
 * opens it. Every id, size, document and picture here is made up; the pictures are plain PNGs made in the
 * test, served from the routed figures host.
 *
 * The site under test must be built with NEXT_PUBLIC_FIGURES_BASE=https://figures.invalid, as for figures.spec.ts.
 */
const RELATED_BUILD = relatedOn(process.env.NEXT_PUBLIC_RELATED);

const id = (n: number) => n.toString(16).padStart(20, "0");
const [CITED, UNCITED] = [id(0xa1), id(0xc4)];
const FOUND = Array.from({ length: 10 }, (_, i) => id(0xd00 + i));
const SIZES: Record<string, [number, number]> = {
  [CITED]: [520, 305], [UNCITED]: [300, 400],
  ...Object.fromEntries(FOUND.map((f, i) => [f, [110 + 35 * i, 100 + 40 * (i % 4)] as [number, number]])),
};
const fig = (fid: string, cls: "A" | "B") => ({ id: fid, width: SIZES[fid][0], height: SIZES[fid][1], class: cls });
const found = (fid: string, i: number) => ({ ...fig(fid, i % 2 ? "B" : "A"), doc_id: `A MADE-UP ALBUM ${i + 1}`, page: i === 2 ? null : 10 + i, score: 0.7 - i / 100 });

/** Three passages: a cited page with a figure, a cited page with none, an uncited page with a figure (a related picture). */
const EVIDENCE = {
  ...ANSWER,
  passages: [
    { ...ANSWER.passages[0], figures: [fig(CITED, "B")] },
    ANSWER.passages[1],
    { doc_id: "AN UNCITED DOCUMENT", page: 1, chunk_type: "text", text: "A third made-up passage.", clipped: false, score: 0.6, figures: [fig(UNCITED, "A")] },
  ],
};
/*
 * What a backend with the setting on might send, and more than it should: ten pictures no passage carries,
 * and among them one the answer shows already, one the related strip shows, one twice, and four that are not
 * well formed (an id that is no digest, no document, no size, a class that is none).
 */
const DESCRIBED = [
  found(FOUND[0], 0),
  { ...fig(CITED, "B"), doc_id: "A TEST DOCUMENT", page: 12, score: 0.69 },
  found(FOUND[1], 1),
  { ...fig(UNCITED, "A"), doc_id: "AN UNCITED DOCUMENT", page: 1, score: 0.68 },
  found(FOUND[1], 1),
  { ...found(FOUND[2], 2), id: "../../somewhere" },
  { ...found(FOUND[2], 2), doc_id: "  " },
  { ...found(FOUND[2], 2), width: 0 },
  { ...found(FOUND[2], 2), class: "C" },
  ...FOUND.slice(2).map((f, i) => found(f, i + 2)),
];
const WITH = { ...EVIDENCE, pictures_by_description: DESCRIBED, timings: { ...ANSWER.timings, pictures_ms: 12 } };

async function describedPage(page: Page, width: number, evidence: object) {
  await page.setViewportSize({ width, height: 900 });
  await mock(page);
  await serveFigures(page, SIZES);
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(WRITTEN, evidence) }));
  await page.goto("/");
}
const described = (page: Page) => newest(page).getByTestId("described-pictures");
const opener = (page: Page) => described(page).getByTestId("described-open");
/** The strip's own pictures the page has asked the figures host for, so far. */
function askedOfHost(page: Page) {
  const asked: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.startsWith(`${FIGURES_HOST}/`) && FOUND.some((f) => url.endsWith(`${f}.png`))) asked.push(url);
  });
  return asked;
}
const SAID = ["Pictures found by description", "by description", "descriptions that a model wrote", "Imágenes halladas por descripción", "por descripción"];
const HOW_EN = "Found by comparing the question with descriptions that a model wrote of each picture. No person has checked the descriptions, and nothing the answer says rests on these pictures.";
const HOW_ES = "Halladas al comparar la pregunta con descripciones que un modelo escribió de cada imagen. Ninguna persona ha revisado las descripciones, y nada de lo que dice la respuesta se apoya en ellas.";

test("a response with no pictures found by description draws no strip and none of its words: the page is what it was", async ({ page }) => {
  await describedPage(page, 1440, EVIDENCE);
  await ask(page, "When was the test issue placed on sale?");
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  await expect(page.getByTestId("described-pictures")).toHaveCount(0);
  await expect(page.getByTestId("described-picture")).toHaveCount(0);
  await expect(page.getByTestId("described-open")).toHaveCount(0);
  for (const said of SAID) await expect(newest(page)).not.toContainText(said);
  await page.getByTestId("lang-toggle").click();
  for (const said of SAID) await expect(newest(page)).not.toContainText(said);
  // the answer ends as it did: with the related pictures in a build that draws them, with its foot otherwise
  const lastPart = await newest(page).getByTestId("written-answer").evaluate((el) => el.lastElementChild?.className);
  expect(lastPart).toBe(RELATED_BUILD ? "rel" : "a__foot");
  // an empty list, and a list with nothing that may be drawn, are no pictures either
  expect(keepDescribed([])).toBeUndefined();
  expect(keepDescribed([{ id: "not-a-digest", width: 10, height: 10, class: "A", doc_id: "X", page: 1 }])).toBeUndefined();
  expect(keepDescribed("words")).toBeUndefined();
  expect(describedPictures(undefined, [])).toEqual([]);
});

test("pictures found by description are closed when an answer is drawn: one line, a button with the heading and how many it holds, and no picture of the strip asked for before it is opened", async ({ page }) => {
  for (const width of [1440, 390]) {
    await describedPage(page, width, WITH);
    const asked = askedOfHost(page);
    await ask(page, "When was the test issue placed on sale?");
    await expect(described(page)).toBeVisible();
    // closed: the heading and the number, in one button; no line of how they were found, no picture
    await expect(opener(page)).toHaveAttribute("aria-expanded", "false");
    await expect(opener(page)).toHaveAccessibleName("Pictures found by description 8 pictures");
    await expect(described(page).getByRole("button")).toHaveCount(1);
    await expect(described(page).locator(".rel__say")).toHaveCount(0);
    await expect(described(page).locator("img")).toHaveCount(0);
    await expect(described(page).getByTestId("described-picture")).toHaveCount(0);
    for (const said of [HOW_EN, "by description:"]) await expect(newest(page)).not.toContainText(said);
    const line = (await opener(page).boundingBox())!;
    expect(line.height).toBeGreaterThanOrEqual(44);                              // a target a finger can hit
    expect(line.height).toBeLessThan(width === 390 ? 80 : 50);                   // and one line (two rows at most on a narrow screen)
    await noOverflow(page, `pictures found by description, closed, ${width}`);
    // the answer's own pictures were asked for; of the strip's, none
    await described(page).scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual([]);
    // in Spanish, closed
    await page.getByTestId("lang-toggle").click();
    await expect(opener(page)).toHaveAccessibleName("Imágenes halladas por descripción 8 imágenes");
    await expect(described(page).locator("img")).toHaveCount(0);
    expect(asked).toEqual([]);
    await page.getByTestId("lang-toggle").click();
    // opened by the visitor: the line and the pictures; closed again: gone, and the heading and number stay
    await opener(page).click();
    await expect(opener(page)).toHaveAttribute("aria-expanded", "true");
    await expect(described(page).locator(".rel__say")).toHaveText(HOW_EN);
    await expect(described(page).getByTestId("described-picture")).toHaveCount(8);
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    const controlled = await opener(page).getAttribute("aria-controls");
    await expect(page.locator(`[id="${controlled}"]`).getByTestId("described-picture")).toHaveCount(8);
    await opener(page).click();
    await expect(opener(page)).toHaveAttribute("aria-expanded", "false");
    await expect(described(page).locator("img")).toHaveCount(0);
    await expect(opener(page)).toHaveAccessibleName("Pictures found by description 8 pictures");
  }
  // one picture is said as one
  await describedPage(page, 1440, { ...WITH, pictures_by_description: [found(FOUND[0], 0)] });
  await ask(page, "When was the test issue placed on sale?");
  await expect(opener(page)).toHaveAccessibleName("Pictures found by description 1 picture");
  await page.getByTestId("lang-toggle").click();
  await expect(opener(page)).toHaveAccessibleName("Imágenes halladas por descripción 1 imagen");
});

test("pictures found by description, opened: a strip of its own under the answer, apart from the related pictures, at most eight, each with its document, its page and its tag", async ({ page }) => {
  await describedPage(page, 1440, WITH);
  await ask(page, "When was the test issue placed on sale?");
  await expect(described(page)).toBeVisible();
  await opener(page).click();
  await expect(described(page).locator(".label")).toHaveText("Pictures found by description");
  await expect(described(page).locator(".rel__say")).toHaveText(HOW_EN);
  // a strip of its own: under the answer's foot, after the related pictures and not inside them, outside the answer's text
  const button = (await newest(page).getByTestId("evidence-button").boundingBox())!;
  const strip = (await described(page).boundingBox())!;
  expect(strip.y).toBeGreaterThanOrEqual(button.y + button.height);
  await expect(newest(page).locator(".a__body").getByTestId("described-picture")).toHaveCount(0);
  await expect(newest(page).getByTestId("related-figures").getByTestId("described-picture")).toHaveCount(0);
  await expect(described(page).getByTestId("related-figure")).toHaveCount(0);
  if (RELATED_BUILD) {
    const related = (await newest(page).getByTestId("related-figures").boundingBox())!;
    expect(strip.y).toBeGreaterThanOrEqual(related.y + related.height);
    await expect(newest(page).getByTestId("related-figures").getByTestId("related-figure")).toHaveCount(1);
  }
  // eight, in the order found: each once, never the picture a cited page shows in the answer, never the one
  // the related strip shows, never one that is not well formed
  const items = described(page).getByTestId("described-picture");
  await expect(items).toHaveCount(8);
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("[data-testid=described-pictures] img")].every((i) => i.complete && i.naturalWidth > 0));
  const shown = await described(page).locator("img").evaluateAll((all) => (all as HTMLImageElement[]).map((img) => {
    const r = img.getBoundingClientRect();
    return { w: r.width, h: r.height, nw: img.naturalWidth, src: img.src, alt: img.alt, lazy: img.loading };
  }));
  expect(shown.map((p) => p.src)).toEqual(FOUND.slice(0, 8).map((f) => `${FIGURES_HOST}/${f}.png`));
  for (const p of shown) {
    expect(p.h).toBeLessThanOrEqual(120);
    expect(p.w).toBeLessThanOrEqual(p.nw);
    expect(p.lazy).toBe("lazy");
  }
  // each picture: its document and page, its tag; the tag is the first words of the picture's name
  await expect(items.first().locator(".rel__doc")).toHaveText("A MADE-UP ALBUM 1");
  await expect(items.first().locator(".rel__page")).toHaveText("page 10");
  await expect(items.nth(2).locator(".rel__doc")).toHaveText("A MADE-UP ALBUM 3");
  await expect(items.nth(2).locator(".rel__page")).toHaveCount(0);               // a picture whose page is not known says none
  for (const tag of await described(page).getByTestId("described-tag").all()) await expect(tag).toHaveText("by description");
  await expect(described(page).getByRole("img", { name: /^by description: / })).toHaveCount(8);
  expect(shown[0].alt).toBe("by description: a stamp");
  expect(shown[1].alt).toBe("by description: a cover or a postal marking");
  // the dashed outline of what is not cited, around each
  expect(await items.first().locator(".rel__pic").evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
  // nothing to open in a picture: no button and no link in the strip itself, and no caption beyond the document and the page
  await expect(described(page).locator(".rel__strip").locator("button, a")).toHaveCount(0);
  expect((await items.first().innerText()).replace(/\s+/g, " ").trim()).toBe("by description A MADE-UP ALBUM 1 page 10");
  await noOverflow(page, "pictures found by description, 1440");
  // in Spanish
  await page.getByTestId("lang-toggle").click();
  await expect(described(page).locator(".label")).toHaveText("Imágenes halladas por descripción");
  await expect(described(page).locator(".rel__say")).toHaveText(HOW_ES);   // the strip stays open when the language changes
  for (const tag of await described(page).getByTestId("described-tag").all()) await expect(tag).toHaveText("por descripción");
  await expect(described(page).getByRole("img", { name: /^por descripción: / })).toHaveCount(8);
  await expect(items.first().locator(".rel__page")).toHaveText("página 10");
});

test("pictures found by description, opened on a narrow screen: the strip scrolls inside itself, never the page; a picture whose file fails is taken out", async ({ page }) => {
  const sizes = { ...SIZES };
  delete sizes[FOUND[1]];                                                        // its file is gone from the host
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page);
  await serveFigures(page, sizes);
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(WRITTEN, WITH) }));
  await page.goto("/");
  await ask(page, "When was the test issue placed on sale?");
  await expect(described(page)).toBeVisible();
  await opener(page).click();
  await described(page).scrollIntoViewIfNeeded();
  // lazy pictures load as the strip is scrolled: go to its end, then count
  await described(page).locator(".rel__strip").evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  await expect(described(page).locator(`img[src$="${FOUND[1]}.png"]`)).toHaveCount(0);
  await expect(described(page).getByTestId("described-picture")).toHaveCount(8); // the ninth takes its place
  const strip = await described(page).locator(".rel__strip").evaluate((el) => ({ scroll: el.scrollWidth, width: el.clientWidth }));
  expect(strip.scroll).toBeGreaterThan(strip.width);
  await noOverflow(page, "pictures found by description, 390");
});

test("pictures found by description: an older answer draws none, and a kept conversation draws the newest answer's again", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, [
    { question: "When was the test issue placed on sale?", written: WRITTEN, evidence: WITH },
    { question: "And who printed it?", written: WRITTEN, evidence: WITH },
  ]);
  await mock(page);
  await serveFigures(page, SIZES);
  await page.goto("/");
  await expect(page.getByTestId("turn")).toHaveCount(2);
  await expect(page.getByTestId("described-pictures")).toHaveCount(1);
  await expect(opener(page)).toHaveAttribute("aria-expanded", "false");              // a kept conversation opens with the strip closed too
  await expect(described(page).getByTestId("described-picture")).toHaveCount(0);
  await opener(page).click();
  await expect(described(page).getByTestId("described-picture")).toHaveCount(8);
  await expect(page.getByTestId("turn").first().getByTestId("described-picture")).toHaveCount(0);
});
