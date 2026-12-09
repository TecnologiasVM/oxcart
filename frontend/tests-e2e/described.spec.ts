import { test, expect, Page } from "@playwright/test";
import { ANSWER, FIGURES_HOST, WRITTEN, ask, lines, mock, newest, noOverflow, png, seed, serveFigures } from "./helpers";
import { DESCRIBED_CAP, describedCells, describedClosed, describedColumns, describedPictures, describedPlaces, keepDescribed, relatedOn } from "../lib/figures";

/*
 * Pictures found by description: the part of its own under the answer, drawn only when a response holds
 * `pictures_by_description` (the backend's FIGURE_SEARCH setting, off by default). Open when an answer is
 * drawn, with a button "Hide" / "Show"; the pictures in columns, placed by the page; under them the page's
 * small text. Every id, size, document and picture here is made up; the pictures are plain PNGs made in the
 * test, served from the routed figures host.
 *
 * CI runs these in Chromium. With OXCART_TEST_WEBKIT=1 the config adds Playwright's WebKit for this file
 * (playwright.config.ts): where the pictures stand must not depend on the browser.
 *
 * The site under test must be built with NEXT_PUBLIC_FIGURES_BASE=https://figures.invalid, as for figures.spec.ts.
 * CI builds with NEXT_PUBLIC_DESCRIBED_CLOSED unset: the strip is open. Built and run with
 * NEXT_PUBLIC_DESCRIBED_CLOSED=1 (a second build), the test of the closed build runs and the open build's is skipped.
 */
const RELATED_BUILD = relatedOn(process.env.NEXT_PUBLIC_RELATED);
const CLOSED_BUILD = describedClosed(process.env.NEXT_PUBLIC_DESCRIBED_CLOSED);

const id = (n: number) => n.toString(16).padStart(20, "0");
const [CITED, UNCITED] = [id(0xa1), id(0xc4)];
const FOUND = Array.from({ length: 10 }, (_, i) => id(0xd00 + i));
// made-up sizes: the first is a small crop (narrower than any column), the fourth a tall one (taller than the cap)
const SIZES: Record<string, [number, number]> = {
  [CITED]: [520, 305], [UNCITED]: [300, 400],
  ...Object.fromEntries(FOUND.map((f, i) => [f, [110 + 35 * i, 100 + 40 * (i % 4)] as [number, number]])),
  [FOUND[3]]: [300, 900],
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
/** The same, with eight pictures that may be drawn and no more: what a backend sends at most. */
const EIGHT = { ...EVIDENCE, pictures_by_description: DESCRIBED.slice(0, 9 + 6), timings: { ...ANSWER.timings, pictures_ms: 12 } };
/** ... and with the backend's word that more passed than are shown. */
const EIGHT_AND_MORE = { ...EIGHT, pictures_by_description_more: true };
/** Ten that may be drawn: more than the page ever shows. */
const TEN = { ...EVIDENCE, pictures_by_description: DESCRIBED, timings: { ...ANSWER.timings, pictures_ms: 12 } };

async function describedPage(page: Page, width: number, evidence: object) {
  await page.setViewportSize({ width, height: 900 });
  await mock(page);
  await serveFigures(page, SIZES);
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(WRITTEN, evidence) }));
  await page.goto("/");
}
const described = (page: Page) => newest(page).getByTestId("described-pictures");
const toggle = (page: Page) => described(page).getByTestId("described-toggle");
const pictures = (page: Page) => described(page).getByTestId("described-picture");
/** The strip's own pictures the page has asked the figures host for, so far. */
function askedOfHost(page: Page) {
  const asked: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.startsWith(`${FIGURES_HOST}/`) && FOUND.some((f) => url.endsWith(`${f}.png`))) asked.push(url);
  });
  return asked;
}
/** Each picture of the strip as it is drawn, in the order of the page's source. */
const drawn = (page: Page) => described(page).locator("img").evaluateAll((all) => (all as HTMLImageElement[]).map((img) => {
  const r = img.getBoundingClientRect();
  const column = img.closest("li")!.getBoundingClientRect();
  return { x: Math.round(column.x), y: r.y, w: r.width, h: r.height, nw: img.naturalWidth, nh: img.naturalHeight, column: column.width, src: img.src, alt: img.alt, lazy: img.loading };
}));
/** Every file of the strip has arrived. Bring the strip to the screen first: a browser need not ask for a lazy picture that is under the screen. */
const loaded = (page: Page) => page.waitForFunction(() => {
  const all = [...document.querySelectorAll<HTMLImageElement>("[data-testid=described-pictures] img")];
  return all.length > 0 && all.every((i) => i.complete && i.naturalWidth > 0);
});
const columnsOf = (shown: { x: number }[]) => [...new Set(shown.map((p) => p.x))].sort((a, b) => a - b);
/**
 * Where the page has placed each picture's box, in the order of the page's source: its column (counted from
 * the left), its top and its bottom from the top of the list; and the list: how many columns it has, how wide
 * each is and how wide the list is.
 */
const placed = (page: Page) => described(page).getByTestId("described-columns").evaluate((list) => {
  const box = list.getBoundingClientRect();
  const tracks = getComputedStyle(list).gridTemplateColumns.split(" ").map(parseFloat);
  const gap = parseFloat(getComputedStyle(list).columnGap);
  const items = [...list.children].map((li) => {
    const r = li.getBoundingClientRect();
    return { column: Math.round((r.x - box.x) / (tracks[0] + gap)), top: r.top - box.top, bottom: r.bottom - box.top, height: r.height, width: r.width };
  });
  return { items, count: tracks.length, column: tracks[0], room: box.width, said: (list as HTMLElement).dataset.columns };
});
/** How tall each column is, and how many pictures it has. */
const columnsFilled = (items: { column: number; bottom: number }[], count: number) => Array.from({ length: count }, (_, c) => {
  const own = items.filter((i) => i.column === c);
  return { pictures: own.length, tall: Math.max(0, ...own.map((i) => i.bottom)) };
});

const CAPTION_EN = "Suggested by similarity between the question and a description of each picture generated by an AI model. They are not sources of the answer and may not match what was asked.";
const CAPTION_ES = "Sugeridas por similitud entre la pregunta y una descripción de cada imagen generada por un modelo de IA. No son fuentes de la respuesta y pueden no corresponder a lo preguntado.";
const MORE_EN = "The 8 most similar are shown; more similar pictures were found and are not shown.";
const MORE_ES = "Se muestran las 8 más similares; hay más imágenes parecidas que no se muestran.";
const SAID = ["Pictures found by description", "by description", "Suggested by similarity", "most similar", "Imágenes halladas por descripción", "por descripción", "Sugeridas por similitud", "más similares"];
// what the page said until version 1.8.0 and says no more: the line above the pictures, and the tag on each
const GONE = ["Found by comparing the question", "No person has checked the descriptions", "Halladas al comparar la pregunta", "Ninguna persona ha revisado"];

test("a response with no pictures found by description draws no strip and none of its words: the page is what it was", async ({ page }) => {
  await describedPage(page, 1440, EVIDENCE);
  await ask(page, "When was the test issue placed on sale?");
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  await expect(page.getByTestId("described-pictures")).toHaveCount(0);
  await expect(page.getByTestId("described-picture")).toHaveCount(0);
  await expect(page.getByTestId("described-toggle")).toHaveCount(0);
  for (const said of SAID) await expect(newest(page)).not.toContainText(said);
  await page.getByTestId("lang-toggle").click();
  for (const said of SAID) await expect(newest(page)).not.toContainText(said);
  // the answer ends as it did: with the related pictures in a build that draws them, with its foot otherwise
  const lastPart = await newest(page).getByTestId("written-answer").evaluate((el) => el.lastElementChild?.className);
  expect(lastPart).toBe(RELATED_BUILD ? "rel" : "a__foot");
  // an empty list, and a list with nothing that may be drawn, are no pictures either; and the word "more" alone draws nothing
  expect(keepDescribed([])).toBeUndefined();
  expect(keepDescribed([{ id: "not-a-digest", width: 10, height: 10, class: "A", doc_id: "X", page: 1 }])).toBeUndefined();
  expect(keepDescribed("words")).toBeUndefined();
  expect(describedPictures(undefined, [])).toEqual({ shown: [], more: false });
  expect(describedPictures(undefined, [], true)).toEqual({ shown: [], more: false });
  await describedPage(page, 1440, { ...EVIDENCE, pictures_by_description_more: true });
  await ask(page, "When was the test issue placed on sale?");
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  await expect(page.getByTestId("described-pictures")).toHaveCount(0);
  for (const said of SAID) await expect(newest(page)).not.toContainText(said);
});

test("the build setting: closed only with 1, true, yes or on; unset, the strip is open", () => {
  for (const value of ["1", "true", "yes", "on", " ON ", "True"]) expect(describedClosed(value)).toBe(true);
  for (const value of [undefined, "", " ", "0", "false", "no", "off", "closed", "open"]) expect(describedClosed(value)).toBe(false);
});

/** The button and what it does, from either state: `startsOpen` is how the build draws the strip. */
async function hidesAndShows(page: Page, width: number, startsOpen: boolean) {
  await describedPage(page, width, EIGHT);
  const asked = askedOfHost(page);
  await ask(page, "When was the test issue placed on sale?");
  await expect(described(page)).toBeVisible();
  const [first, second] = startsOpen ? ["true", "false"] : ["false", "true"];
  const word = (open: string, es = false) => (open === "true" ? (es ? "Ocultar" : "Hide") : (es ? "Mostrar" : "Show"));
  const state = async (open: string) => {
    await expect(toggle(page)).toHaveAttribute("aria-expanded", open);
    await expect(toggle(page)).toHaveText(word(open));
    await expect(toggle(page)).toHaveAccessibleName(word(open));                 // the word that is seen is the button's name
    await expect(toggle(page)).toHaveAccessibleDescription("Pictures found by description");   // ... and it says of what
    // the heading and the number stand in both states, outside the button
    await expect(described(page).locator(".label")).toHaveText("Pictures found by description");
    await expect(described(page).getByTestId("described-count")).toHaveText("8 pictures");
    await expect(described(page).getByRole("button")).toHaveCount(1);
    await expect(pictures(page)).toHaveCount(open === "true" ? 8 : 0);
    await expect(described(page).locator("img")).toHaveCount(open === "true" ? 8 : 0);
    await expect(described(page).getByTestId("described-caption")).toHaveCount(open === "true" ? 1 : 0);
    if (open === "true") {
      const controlled = await toggle(page).getAttribute("aria-controls");
      await expect(page.locator(`[id="${controlled}"]`).getByTestId("described-picture")).toHaveCount(8);
    }
    await noOverflow(page, `pictures found by description, ${open === "true" ? "open" : "closed"}, ${width}`);
  };
  await state(first);
  // a button that is seen: a word, the page's own button style, a target a finger can hit
  const button = (await toggle(page).boundingBox())!;
  expect(button.height).toBeGreaterThanOrEqual(44);
  expect(button.width).toBeGreaterThanOrEqual(44);
  await expect(toggle(page)).toHaveClass(/\bask-btn\b/);
  expect(await toggle(page).evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("solid");
  const head = (await described(page).locator(".rel__head").boundingBox())!;
  expect(head.height).toBeLessThan(width === 390 ? 120 : 60);                    // the heading, the number and the button: one row, two on a phone
  // drawn open, the strip's pictures are asked of the figures host with no click and no scroll of the test's;
  // drawn closed, none is, also once the strip is on the screen and the network is still
  if (startsOpen) await expect.poll(() => asked.length).toBeGreaterThan(0);
  else {
    await described(page).scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual([]);
  }
  // in Spanish, the same state
  await page.getByTestId("lang-toggle").click();
  await expect(toggle(page)).toHaveText(word(first, true));
  await expect(toggle(page)).toHaveAccessibleDescription("Imágenes halladas por descripción");
  await expect(described(page).getByTestId("described-count")).toHaveText("8 imágenes");
  await expect(toggle(page)).toHaveAttribute("aria-expanded", first);
  await page.getByTestId("lang-toggle").click();
  // the button closes and opens it, in either build
  await toggle(page).click();
  await state(second);
  if (!startsOpen) await expect.poll(() => asked.length).toBeGreaterThan(0);     // opened by the visitor: now they are asked for
  await toggle(page).click();
  await state(first);
  await toggle(page).focus();
  await page.keyboard.press("Enter");                                            // and by the keyboard
  await state(second);
}

// one test for each width: each starts with a browser that has asked for no picture yet (a browser may keep a
// picture it has had and not ask for it again)
for (const width of [1440, 390]) {
  test(`pictures found by description are open when an answer is drawn, and their pictures are asked of the figures host with no click; the button "Hide" closes them and "Show" opens them again (${width} px)`, async ({ page }) => {
    test.skip(CLOSED_BUILD, "built with NEXT_PUBLIC_DESCRIBED_CLOSED on: the test of the closed build runs instead");
    await hidesAndShows(page, width, true);
  });

  test(`a build with NEXT_PUBLIC_DESCRIBED_CLOSED on: the strip is closed when an answer is drawn, no picture of it is asked for before "Show", and the same button opens and closes it (${width} px)`, async ({ page }) => {
    test.skip(!CLOSED_BUILD, "built with the strip open: the open build's test runs instead");
    await hidesAndShows(page, width, false);
  });
}

test("one picture found by description is said as one", async ({ page }) => {
  await describedPage(page, 1440, { ...EIGHT, pictures_by_description: [found(FOUND[0], 0)] });
  await ask(page, "When was the test issue placed on sale?");
  await expect(described(page).getByTestId("described-count")).toHaveText("1 picture");
  await page.getByTestId("lang-toggle").click();
  await expect(described(page).getByTestId("described-count")).toHaveText("1 imagen");
});

/** The strip with its pictures in the page, whatever the build: opened by the button in a closed build. */
async function opened(page: Page) {
  await expect(described(page)).toBeVisible();
  if (CLOSED_BUILD) await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
}

test("the pictures stand in columns that the page places: two on a phone, four on a wide screen, the order found running across, nothing sideways, no picture larger than its own pixels", async ({ page }) => {
  for (const width of [1440, 390]) {
    await describedPage(page, width, EIGHT);
    await ask(page, "When was the test issue placed on sale?");
    await opened(page);
    await described(page).scrollIntoViewIfNeeded();
    await loaded(page);
    const shown = await drawn(page);
    // eight, in the page's source in the order found: each once, never the picture a cited page shows in the
    // answer, never the one the related strip shows, never one that is not well formed
    expect(shown.map((p) => p.src)).toEqual(FOUND.slice(0, 8).map((f) => `${FIGURES_HOST}/${f}.png`));
    // columns: two at a phone's width, four at a wide screen; the page says how many it made
    const { items, count, column, room, said } = await placed(page);
    expect(count).toBe(width === 390 ? 2 : 4);
    expect(said).toBe(String(count));
    expect(columnsOf(shown).length).toBe(count);
    expect(describedColumns(room, width < 600).count).toBe(count);
    // the order of similarity runs across: the most similar at the top of the first column, the second at the
    // top of the next, and so on; each later picture in the column the page's count says is the shortest
    const sizes = FOUND.slice(0, 8).map((f) => ({ width: SIZES[f][0], height: SIZES[f][1] }));
    expect(items.map((i) => i.column)).toEqual(describedPlaces(sizes, count, column));
    for (let c = 0; c < count; c++) {
      expect(items[c].column, `picture ${c + 1} is at the top of column ${c + 1}, ${width}`).toBe(c);
      expect(Math.abs(items[c].top)).toBeLessThan(1);
    }
    // down a column each picture stands right under the one before it: none over another, no room lost
    for (let c = 0; c < count; c++) {
      const own = items.filter((i) => i.column === c);
      for (let k = 1; k < own.length; k++) {
        expect(own[k].top, `column ${c + 1}, picture ${k + 1}, ${width}`).toBeGreaterThanOrEqual(own[k - 1].bottom - 0.5);
        expect(own[k].top).toBeLessThan(own[k - 1].bottom + 1.5);
      }
    }
    // no column is empty, and the tallest is no more than one picture taller than the shortest
    const filled = columnsFilled(items, count);
    for (const one of filled) expect(one.pictures, `no column is empty, ${width}`).toBeGreaterThan(0);
    const [shortest, tallest] = [Math.min(...filled.map((f) => f.tall)), Math.max(...filled.map((f) => f.tall))];
    expect(tallest - shortest).toBeLessThanOrEqual(Math.max(...items.map((i) => i.height)));
    // nothing sideways: not the page, and not the columns inside themselves
    const cols = await described(page).getByTestId("described-columns").evaluate((el) => ({ scroll: el.scrollWidth, width: el.clientWidth, overflow: getComputedStyle(el).overflowX }));
    expect(cols.scroll).toBeLessThanOrEqual(cols.width);
    expect(cols.overflow).toBe("visible");
    await noOverflow(page, `pictures found by description, columns, ${width}`);
    for (const p of shown) {
      expect(p.w).toBeLessThanOrEqual(p.nw + 0.5);                               // never larger than its own pixels
      expect(p.h).toBeLessThanOrEqual(p.nh + 0.5);
      expect(p.w).toBeLessThanOrEqual(p.column + 0.5);                           // never wider than its column
      expect(p.h).toBeLessThanOrEqual(DESCRIBED_CAP + 0.5);
      expect(Math.abs(p.w / p.h - p.nw / p.nh)).toBeLessThan(0.03);              // its own proportions
      expect(p.lazy).toBe("lazy");
    }
    // a small crop is drawn at its own pixels, not stretched to its column
    expect(shown[0].nw).toBe(110);
    expect(shown[0].w).toBe(110);
    expect(shown[0].column).toBeGreaterThan(120);
    // a tall one is reduced to the cap (its width rounded down, so its height is the cap or a little under)
    expect(shown[3].nh).toBe(900);
    expect(shown[3].h).toBeGreaterThan(DESCRIBED_CAP - 4);
  }
});

test("with 1, 2, 3 and 8 pictures: fewer pictures than columns stand side by side at the top; with as many or more, no column is empty", async ({ page }) => {
  const some = (n: number) => ({ ...EVIDENCE, pictures_by_description: FOUND.slice(0, n).map((f, i) => found(f, i)) });
  for (const width of [1440, 390]) {
    for (const n of [1, 2, 3, 4, 5, 8]) {
      await describedPage(page, width, some(n));
      await ask(page, "When was the test issue placed on sale?");
      await opened(page);
      await expect(pictures(page)).toHaveCount(n);
      await described(page).scrollIntoViewIfNeeded();
      await loaded(page);
      const { items, count } = await placed(page);
      expect(count, `${n} pictures, ${width}`).toBe(width === 390 ? 2 : 4);
      const filled = columnsFilled(items, count);
      // the first pictures, one to a column, from the left, each at the top
      for (let i = 0; i < Math.min(n, count); i++) {
        expect(items[i].column, `${n} pictures, picture ${i + 1}, ${width}`).toBe(i);
        expect(Math.abs(items[i].top)).toBeLessThan(1);
      }
      expect(filled.filter((f) => f.pictures > 0).length, `${n} pictures, ${width}: columns with a picture`).toBe(Math.min(n, count));
      if (n >= count) {
        const [shortest, tallest] = [Math.min(...filled.map((f) => f.tall)), Math.max(...filled.map((f) => f.tall))];
        expect(tallest - shortest, `${n} pictures, ${width}: the tallest column over the shortest`).toBeLessThanOrEqual(Math.max(...items.map((i) => i.height)));
      }
      await noOverflow(page, `pictures found by description, ${n} pictures, ${width}`);
    }
  }
});

test("the pictures stand in the same places after Hide and Show, after the window is made another width and back, and whatever the page's language", async ({ page }) => {
  for (const width of [1440, 390]) {
    await describedPage(page, width, EIGHT_AND_MORE);
    await ask(page, "When was the test issue placed on sale?");
    await opened(page);
    await described(page).scrollIntoViewIfNeeded();
    await loaded(page);
    const places = async () => (await placed(page)).items.map((i) => `${i.column}:${Math.round(i.top)}`);
    const first = await places();
    expect(new Set(first).size).toBe(8);                                         // eight places, no two the same
    await toggle(page).click();
    await expect(pictures(page)).toHaveCount(0);
    await toggle(page).click();
    await expect(pictures(page)).toHaveCount(8);
    expect(await places(), `after Hide and Show, ${width}`).toEqual(first);
    // another width: the page places them again for that room, with no column empty
    for (const other of width === 390 ? [1440, 700] : [1000, 700, 390]) {
      await page.setViewportSize({ width: other, height: 900 });
      // as many columns as the page's count gives for the room the list has at that width, and the page has placed them so
      await expect.poll(async () => {
        const now = await placed(page);
        return now.said === String(now.count) && now.count === describedColumns(now.room, other < 600).count;
      }, { message: `the columns at ${other}, from ${width}` }).toBe(true);
      const there = await placed(page);
      if (other === 390) expect(there.count).toBe(2);
      if (other === 700) expect(there.count).toBe(3);
      if (other === 1440) expect(there.count).toBe(4);
      for (const one of columnsFilled(there.items, there.count)) expect(one.pictures, `no column is empty at ${other}, from ${width}`).toBeGreaterThan(0);
      expect(there.items.map((i) => i.column)).toEqual(describedPlaces(FOUND.slice(0, 8).map((f) => ({ width: SIZES[f][0], height: SIZES[f][1] })), there.count, there.column));
      await noOverflow(page, `pictures found by description, ${other} from ${width}`);
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(places, { message: `back at ${width} from ${other}` }).toEqual(first);
    }
    // another language: the captions change ("page" / "página"), the columns do not
    await page.getByTestId("lang-toggle").click();
    await expect(pictures(page).first().locator(".rel__page")).toHaveText("página 10");
    await expect.poll(async () => (await placed(page)).items.map((i) => i.column)).toEqual(first.map((p) => Number(p.split(":")[0])));
    const spanish = await placed(page);
    for (let c = 0; c < spanish.count; c++) {
      const own = spanish.items.filter((i) => i.column === c);
      for (let k = 1; k < own.length; k++) expect(Math.abs(own[k].top - own[k - 1].bottom), `Spanish, column ${c + 1}, ${width}`).toBeLessThan(1.5);
    }
    await page.getByTestId("lang-toggle").click();                                // the page keeps its language: back to English
  }
});

test("the page's count of the columns: how many for a room, which column for each picture, where down the column", () => {
  // two on a phone, whatever the room; elsewhere as many columns of 160 px as fit (14 px between), four at most, one at least
  expect(describedColumns(350, true)).toEqual({ count: 2, width: 168 });
  expect(describedColumns(760, true).count).toBe(2);
  expect(describedColumns(760, false)).toEqual({ count: 4, width: 179.5 });
  expect(describedColumns(2000, false).count).toBe(4);
  expect(describedColumns(682, false).count).toBe(4);
  expect(describedColumns(681, false).count).toBe(3);
  expect(describedColumns(508, false).count).toBe(3);
  expect(describedColumns(507, false).count).toBe(2);
  expect(describedColumns(334, false).count).toBe(2);
  expect(describedColumns(333, false).count).toBe(1);
  expect(describedColumns(100, false).count).toBe(1);
  // the first pictures go across; a later one goes to the shortest column, the leftmost when several are as short
  const same = Array.from({ length: 8 }, () => ({ width: 200, height: 100 }));
  expect(describedPlaces(same, 4, 180)).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
  expect(describedPlaces(same, 2, 168)).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
  expect(describedPlaces(same.slice(0, 3), 4, 180)).toEqual([0, 1, 2]);
  expect(describedPlaces([], 4, 180)).toEqual([]);
  const tallFirst = [{ width: 200, height: 600 }, ...same.slice(0, 5)];                 // the first is tall: the fifth and the sixth do not go under it
  expect(describedPlaces(tallFirst, 4, 180)).toEqual([0, 1, 2, 3, 1, 2]);
  // a picture's height is counted as it is drawn: a wide one reduced to its column, a tall one to the cap, a small one at its own pixels
  const [wide, tall, small] = [{ width: 800, height: 100 }, { width: 300, height: 900 }, { width: 100, height: 60 }];
  expect(describedPlaces([tall, wide, small, small, small], 2, 168)).toEqual([0, 1, 1, 1, 1]);
  // down a column: each box under the boxes its column has already, in whole px
  expect(describedCells([0, 1, 0, 1, 1], [100.2, 50, 30, 70.5, 10])).toEqual([
    { column: 0, top: 0, span: 101 }, { column: 1, top: 0, span: 50 }, { column: 0, top: 101, span: 30 }, { column: 1, top: 50, span: 71 }, { column: 1, top: 121, span: 10 },
  ]);
});

test("each picture stands with its document and its page inside the dashed outline, with no tag and nothing to open; the old line above the pictures is gone", async ({ page }) => {
  await describedPage(page, 1440, EIGHT);
  await ask(page, "When was the test issue placed on sale?");
  await opened(page);
  await described(page).scrollIntoViewIfNeeded();
  await loaded(page);
  // a part of its own: under the answer's foot, after the related pictures and not inside them, outside the answer's text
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
    await expect(newest(page).getByTestId("related-figures").getByTestId("related-tag")).toHaveText("not cited");   // the related pictures keep their tag
  }
  const items = pictures(page);
  await expect(items).toHaveCount(8);
  await expect(items.first().locator(".rel__doc")).toHaveText("A MADE-UP ALBUM 1");
  await expect(items.first().locator(".rel__page")).toHaveText("page 10");
  await expect(items.nth(2).locator(".rel__doc")).toHaveText("A MADE-UP ALBUM 3");
  await expect(items.nth(2).locator(".rel__page")).toHaveCount(0);               // a picture whose page is not known says none
  // no tag on a picture; what is seen of one is its document and its page and nothing else
  await expect(described(page).locator(".rel__tag")).toHaveCount(0);
  expect((await items.first().innerText()).replace(/\s+/g, " ").trim()).toBe("A MADE-UP ALBUM 1 page 10");
  // a screen reader is still told what a picture is: its name begins with the words the tag had
  await expect(described(page).getByRole("img", { name: /^by description: / })).toHaveCount(8);
  const shown = await drawn(page);
  expect(shown[0].alt).toBe("by description: a stamp");
  expect(shown[1].alt).toBe("by description: a cover or a postal marking");
  // the dashed outline of what is not cited, around each, as wide as its picture
  expect(await items.first().locator(".rel__pic").evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
  const frame = (await items.first().locator(".rel__pic").boundingBox())!;
  expect(frame.width).toBeLessThanOrEqual(shown[0].w + 8.5);
  // nothing to open in a picture: no button and no link among them
  await expect(described(page).getByTestId("described-columns").locator("button, a")).toHaveCount(0);
  // the line that stood above the pictures is gone, in both languages
  await expect(described(page).locator(".rel__say")).toHaveCount(0);
  for (const gone of GONE) await expect(newest(page)).not.toContainText(gone);
  await page.getByTestId("lang-toggle").click();
  for (const gone of GONE) await expect(newest(page)).not.toContainText(gone);
  await expect(described(page).locator(".label")).toHaveText("Imágenes halladas por descripción");
  await expect(described(page).getByRole("img", { name: /^por descripción: / })).toHaveCount(8);
  await expect(items.first().locator(".rel__page")).toHaveText("página 10");
  await expect(items).toHaveCount(8);                                            // the strip stays open when the language changes
});

test("under the pictures, in small text: the caption, and before it the line that more were found, only when more were and with no count of them", async ({ page }) => {
  const note = (name: string) => described(page).getByTestId(name);
  for (const width of [1440, 390]) {
    // eight and no word from the backend: the caption alone
    await describedPage(page, width, EIGHT);
    await ask(page, "When was the test issue placed on sale?");
    await opened(page);
    await expect(note("described-caption")).toHaveText(CAPTION_EN);
    await expect(note("described-more")).toHaveCount(0);
    for (const said of ["most similar", "more similar pictures"]) await expect(newest(page)).not.toContainText(said);
    // under the pictures, and small
    await described(page).scrollIntoViewIfNeeded();
    await loaded(page);
    const lowest = Math.max(...(await pictures(page).evaluateAll((all) => all.map((el) => el.getBoundingClientRect().bottom))));
    const caption = await note("described-caption").evaluate((el) => ({ top: el.getBoundingClientRect().top, size: parseFloat(getComputedStyle(el).fontSize) }));
    expect(caption.top).toBeGreaterThanOrEqual(lowest);
    expect(caption.size).toBeLessThanOrEqual(15);
    await page.getByTestId("lang-toggle").click();
    await expect(note("described-caption")).toHaveText(CAPTION_ES);
    await expect(note("described-more")).toHaveCount(0);
    await page.getByTestId("lang-toggle").click();                                // the page keeps its language: back to English
    // the backend's word: the line, before the caption, with the number shown and no other number
    await describedPage(page, width, EIGHT_AND_MORE);
    await ask(page, "When was the test issue placed on sale?");
    await opened(page);
    await expect(note("described-more")).toHaveText(MORE_EN);
    await expect(note("described-caption")).toHaveText(CAPTION_EN);
    const order = await described(page).locator(".rel__note").evaluateAll((all) => all.map((el) => el.getAttribute("data-testid")));
    expect(order).toEqual(["described-more", "described-caption"]);
    expect((await note("described-more").boundingBox())!.y).toBeLessThan((await note("described-caption").boundingBox())!.y);
    await expect(pictures(page)).toHaveCount(8);
    await noOverflow(page, `pictures found by description, more were found, ${width}`);
    await page.getByTestId("lang-toggle").click();
    await expect(note("described-more")).toHaveText(MORE_ES);
    await expect(note("described-caption")).toHaveText(CAPTION_ES);
    await page.getByTestId("lang-toggle").click();
  }
  // a list of ten that may be drawn: the page shows eight and says the same, whatever the backend's word
  await describedPage(page, 1440, TEN);
  await ask(page, "When was the test issue placed on sale?");
  await opened(page);
  await expect(pictures(page)).toHaveCount(8);
  await expect(note("described-more")).toHaveText(MORE_EN);
  // fewer than eight with the word (a backend set to show fewer): the number is the number shown
  await describedPage(page, 1440, { ...EIGHT_AND_MORE, pictures_by_description: [found(FOUND[0], 0), found(FOUND[1], 1), found(FOUND[4], 4)] });
  await ask(page, "When was the test issue placed on sale?");
  await opened(page);
  await expect(note("described-more")).toHaveText("The 3 most similar are shown; more similar pictures were found and are not shown.");
  await describedPage(page, 1440, { ...EIGHT_AND_MORE, pictures_by_description: [found(FOUND[0], 0)] });
  await ask(page, "When was the test issue placed on sale?");
  await opened(page);
  await expect(note("described-more")).toHaveText("The most similar is shown; more similar pictures were found and are not shown.");
  await page.getByTestId("lang-toggle").click();
  await expect(note("described-more")).toHaveText("Se muestra la más similar; hay más imágenes parecidas que no se muestran.");
});

for (const width of [1440, 390]) {
  test(`nothing moves while the pictures load: each picture's room is kept from the width and height the response gives (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mock(page);
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    await page.route(`${FIGURES_HOST}/*.png`, async (route) => {
      const size = SIZES[new URL(route.request().url()).pathname.slice(1, -4)];
      if (FOUND.some((f) => route.request().url().endsWith(`${f}.png`))) await held;         // the strip's files wait
      return size ? route.fulfill({ contentType: "image/png", body: png(size[0], size[1]) }) : route.fulfill({ status: 404, body: "" });
    });
    await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(WRITTEN, EIGHT_AND_MORE) }));
    await page.goto("/");
    await ask(page, "When was the test issue placed on sale?");
    await opened(page);
    await described(page).scrollIntoViewIfNeeded();
    await expect(pictures(page)).toHaveCount(8);
    const boxes = () => described(page).evaluate((el) => [...el.querySelectorAll("img, [data-testid=described-picture], .rel__note")].map((part) => {
      const r = part.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 2) / 2);
    }).concat([[window.scrollX, window.scrollY, document.documentElement.scrollHeight, 0]]));
    // before any file of the strip has arrived
    expect(await described(page).locator("img").evaluateAll((all) => (all as HTMLImageElement[]).filter((i) => i.complete && i.naturalWidth > 0).length)).toBe(0);
    const before = await boxes();
    release();
    await loaded(page);
    expect(await boxes(), `the boxes after the files arrived, ${width}`).toEqual(before);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });
}

test("on a narrow screen a picture whose file fails is taken out, and the columns stay two with nothing sideways", async ({ page }) => {
  const sizes = { ...SIZES };
  delete sizes[FOUND[1]];                                                        // its file is gone from the host
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page);
  await serveFigures(page, sizes);
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: lines(WRITTEN, TEN) }));
  await page.goto("/");
  await ask(page, "When was the test issue placed on sale?");
  await opened(page);
  await described(page).scrollIntoViewIfNeeded();
  await expect(described(page).locator(`img[src$="${FOUND[1]}.png"]`)).toHaveCount(0);
  await expect(pictures(page)).toHaveCount(8);                                   // the ninth takes its place
  await loaded(page);
  expect(columnsOf(await drawn(page)).length).toBe(2);
  await noOverflow(page, "pictures found by description, 390, a file gone");
});

test("pictures found by description: an older answer draws none, and a kept conversation draws the newest answer's again", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, [
    { question: "When was the test issue placed on sale?", written: WRITTEN, evidence: EIGHT_AND_MORE },
    { question: "And who printed it?", written: WRITTEN, evidence: EIGHT_AND_MORE },
  ]);
  await mock(page);
  await serveFigures(page, SIZES);
  await page.goto("/");
  await expect(page.getByTestId("turn")).toHaveCount(2);
  await expect(page.getByTestId("described-pictures")).toHaveCount(1);
  // a kept conversation opens as an answer is drawn: open, unless the build says closed
  await expect(toggle(page)).toHaveAttribute("aria-expanded", CLOSED_BUILD ? "false" : "true");
  await opened(page);
  await expect(pictures(page)).toHaveCount(8);
  await expect(described(page).getByTestId("described-more")).toHaveText(MORE_EN);   // the kept reply's word is kept with it
  await expect(page.getByTestId("turn").first().getByTestId("described-picture")).toHaveCount(0);
});
