import { test, expect, Page } from "@playwright/test";
import {
  ANSWER, THREAD, WRITTEN, ask, box, deleteConversation, lines, mock, newest, noOverflow, panel, seedMany, startNew,
  type SeedConversation,
} from "./helpers";

/*
 * The conversations kept in this browser: the rail, the list under the box and as a sheet,
 * "New conversation", deleting one and all, the rail hidden, storage blocked or full.
 * The service is mocked in the browser; every fixture is made up.
 */

const NOW = () => new Date().toISOString();
const three = (): SeedConversation[] => [
  { id: "c-one", at: NOW(), turns: [{ question: "When was the test issue placed on sale?", written: WRITTEN }] },
  { id: "c-two", at: NOW(), turns: [{ question: "Who printed the second test issue?", written: WRITTEN }, { question: "And when?", written: WRITTEN }] },
  { id: "c-three", at: NOW(), turns: [{ question: "Which test documents mention a perforation?", written: { state: "not_covered" } }] },
];
const rail = (page: Page) => page.getByTestId("rail");
const items = (page: Page) => page.getByTestId("conversation");

async function at(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
}

// ===================================================================== page 02: a returning visitor

test("a returning visitor: the first screen with the kept conversations, a rail from 1000 px", async ({ page }) => {
  await at(page, 1440);
  await seedMany(page, three(), "c-new");                              // the open one is new: the first screen
  await mock(page);
  await page.goto("/");
  await expect(rail(page)).toBeVisible();
  await expect(rail(page).getByRole("heading", { name: "Your conversations" })).toBeVisible();
  await expect(items(page)).toHaveCount(3);
  await expect(rail(page).locator("[aria-current]")).toHaveCount(0);  // none of them is open
  await expect(page.getByTestId("new-conversation")).toBeVisible();
  await expect(rail(page)).toContainText("Kept in this browser only.");
  await expect(page.getByTestId("conversations-button")).toHaveAttribute("aria-expanded", "true");   // the bar's button says the list is showing
  await expect(box(page)).toBeVisible();
  // the rail stands beside the first screen, not over it
  const r = (await rail(page).boundingBox())!;
  expect(r.x + r.width).toBeLessThanOrEqual((await box(page).boundingBox())!.x);
  await noOverflow(page, "02, 1440");
});

test("a returning visitor below 1000 px: the first screen as it is, and the conversations one step away in the bar", async ({ page }) => {
  await at(page, 820);
  await seedMany(page, [...three(), { id: "c-four", turns: [{ question: "A fourth test question?", written: WRITTEN }] }], "c-new");
  await mock(page);
  await page.goto("/");
  await expect(rail(page)).toHaveCount(0);
  await expect(box(page)).toBeVisible();
  const button = page.getByTestId("conversations-button");
  await expect(button).toHaveAccessibleName("Conversations");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.click();
  await expect(rail(page)).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(items(page)).toHaveCount(4);
  await items(page).filter({ hasText: "Which test documents mention a perforation?" }).click();
  await expect(rail(page)).toHaveCount(0);
  await expect(newest(page)).toContainText("Which test documents mention a perforation?");
  await noOverflow(page, "02, 820");
});

test("a conversation is named by its first question, as text", async ({ page }) => {
  await at(page, 1440);
  const question = "<b>Bold?</b> & <img src=x onerror=alert(1)> and so on";
  await seedMany(page, [{ id: "c-x", turns: [{ question, written: WRITTEN }, { question: "A later question?", written: WRITTEN }] }], "c-x");
  await mock(page);
  await page.goto("/");
  const item = items(page).first();
  await expect(item).toContainText(question);
  await expect(item.locator("b, img")).toHaveCount(0);
  await expect(item).toHaveAttribute("aria-current", "true");          // the open one is marked
  await expect(item).toContainText("open now");                       // and says so to a screen reader
});

// ===================================================================== page 09: the list in the thread's place, below 1000 px

test("below 1000 px the conversations take the thread's place, opened and closed from the bar; Esc closes too", async ({ page }) => {
  await at(page, 820);
  await seedMany(page, three(), "c-two");
  await mock(page);
  await page.goto("/");
  await expect(page.getByTestId("turn")).toHaveCount(2);
  const button = page.getByTestId("conversations-button");
  await expect(button).toBeVisible();
  await expect(page.getByTestId("new-short")).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.focus();
  await page.keyboard.press("Enter");
  const list = rail(page);
  await expect(list).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(button).toHaveAttribute("aria-controls", "conversations");
  await expect(button).toBeFocused();                                  // the button that opened it closes it: focus stays on it
  // no dialog and nothing over the thread: the list stands where the thread stood, under the bar, to the window's foot
  await expect(list).not.toHaveAttribute("role", "dialog");
  const at1 = (await list.boundingBox())!;
  expect([Math.round(at1.x), Math.round(at1.y), Math.round(at1.width), Math.round(at1.y + at1.height)]).toEqual([0, 64, 820, 900]);
  await expect(page.locator(".conv")).toHaveAttribute("inert", "");   // the thread behind it is out of reach
  await expect(list.locator("[aria-current]")).toContainText("Who printed the second test issue?");
  await expect(list.getByTestId("rail-hide")).toBeHidden();           // here the bar's button is the way out
  // the list is centred, about 600 px wide
  const item = (await items(page).first().boundingBox())!;
  expect(Math.round(item.width)).toBe(600);
  expect(Math.round(item.x)).toBe(110);
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press(i % 5 === 4 ? "Shift+Tab" : "Tab");
    const where = await page.evaluate(() => {
      const el = document.activeElement;
      return Boolean(el && (document.getElementById("conversations")?.contains(el) || document.querySelector("header.masthead")?.contains(el)));
    });
    expect(where, `step ${i}: in the list or the bar`).toBe(true);
  }
  await noOverflow(page, "09, 820");
  await list.getByTestId("new-conversation").focus();
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(page.locator(".conv")).not.toHaveAttribute("inert", "");
  // the same button closes it
  await button.click();
  await expect(list).toBeVisible();
  await button.click();
  await expect(list).toHaveCount(0);
  // choosing one opens it, and focus comes back to the bar
  await button.click();
  await items(page).filter({ hasText: "When was the test issue placed on sale?" }).click();
  await expect(page.getByTestId("turn")).toHaveCount(1);
  await expect(newest(page)).toContainText("When was the test issue placed on sale?");
  await expect(button).toBeFocused();
});

test("on a phone the same button is the menu: the conversations and the two pages; the language stays in the bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedMany(page, three(), "c-two");
  await mock(page);
  await page.goto("/");
  await expect(page.getByTestId("turn")).toHaveCount(2);
  const button = page.getByTestId("conversations-button");
  await expect(button).toHaveAccessibleName("Menu");
  await expect(page.locator("header.masthead .page-nav")).toBeHidden();   // no room for the pages in the bar
  await button.click();
  await expect(button).toHaveAccessibleName("Close the menu");
  const menu = rail(page);
  await expect(items(page)).toHaveCount(3);
  await expect(menu.getByTestId("menu-pages").getByRole("link", { name: "How it works" })).toHaveAttribute("href", "/how-it-works");
  await expect(menu.getByTestId("menu-pages").getByRole("link", { name: "Source code" })).toHaveAttribute("href", "https://github.com/TecnologiasVM/oxcart");
  for (const row of await menu.getByTestId("menu-pages").getByRole("link").all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // the language is not said twice: the menu has no control for it, and the bar's switch works while the menu is open
  await expect(menu.getByRole("button", { name: /^(Español|English)$/ })).toHaveCount(0);
  const bar = page.locator("header.masthead");
  await expect(bar.getByTestId("lang-current")).toHaveText("EN");
  for (const width of [320, 390]) {       // the bar has room for it down to the narrowest phone
    await page.setViewportSize({ width, height: 844 });
    const box = (await bar.getByTestId("lang-toggle").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
  await bar.getByTestId("lang-toggle").click();
  await expect(menu.getByRole("heading", { name: "Sus conversaciones" })).toBeVisible();
  await expect(bar.getByTestId("lang-current")).toHaveText("ES");
  // the foot stays at the window's edge
  const foot = (await menu.locator(".rail__foot").boundingBox())!;
  expect(Math.round(foot.y + foot.height)).toBe(844);
  await noOverflow(page, "menu, 390");
  await button.click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByTestId("turn")).toHaveCount(2);
});

// ===================================================================== "New conversation", switching

test("New conversation opens the first screen; the others stay, and each keeps its own turns", async ({ page }) => {
  await at(page, 1440);
  await seedMany(page, [three()[0]], "c-one");
  await mock(page, { written: WRITTEN });
  await page.goto("/");
  await expect(page.getByTestId("turn")).toHaveCount(1);
  await page.getByTestId("new-conversation").click();
  await expect(page.getByTestId("turn")).toHaveCount(0);
  await expect(box(page)).toBeFocused();                               // ready for the new question
  await expect(items(page)).toHaveCount(1);
  await expect(rail(page).locator("[aria-current]")).toHaveCount(0);
  await ask(page, "A question that starts a second conversation?");
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).first()).toContainText("A question that starts a second conversation?");   // newest first
  await expect(items(page).first()).toHaveAttribute("aria-current", "true");
  await items(page).nth(1).click();
  await expect(page.getByTestId("turn")).toHaveCount(1);
  await expect(newest(page)).toContainText("When was the test issue placed on sale?");
  // both are kept, with the open one named
  await page.reload();
  await expect(items(page)).toHaveCount(2);
  await expect(rail(page).locator("[aria-current]")).toContainText("When was the test issue placed on sale?");
});

test("opening another conversation closes Evidence, and an answer still on its way lands in its own conversation", async ({ page }) => {
  await at(page, 1600);                                                // the rail and Evidence side by side
  await seedMany(page, three(), "c-one");
  await mock(page);
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/chat", async (route) => {
    await held;
    await route.fulfill({ contentType: "application/x-ndjson", body: lines(WRITTEN, { ...ANSWER, question: "A held question?" }) });
  });
  await page.goto("/");
  await newest(page).getByTestId("evidence-button").click();
  await expect(panel(page)).toBeVisible();
  await items(page).filter({ hasText: "Who printed the second test issue?" }).click();
  await expect(panel(page)).toHaveCount(0);
  await ask(page, "A held question?");
  await expect(newest(page).getByTestId("searching-bar")).toBeVisible();
  await items(page).filter({ hasText: "When was the test issue placed on sale?" }).click();
  release();
  await expect(page.getByTestId("turn")).toHaveCount(1);              // not here
  await items(page).filter({ hasText: "Who printed the second test issue?" }).click();
  await expect(page.getByTestId("turn")).toHaveCount(3);
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
});

// ===================================================================== pages 36 and 37: deleting

test("deleting a conversation is asked in place; focus lands on 'Keep it', Esc keeps it", async ({ page }) => {
  await at(page, 1440);
  await seedMany(page, three(), "c-one");
  await mock(page);
  await page.goto("/");
  const ask1 = page.getByTestId("delete-one");
  await expect(ask1).toHaveText("Delete this conversation");
  await ask1.click();
  const confirm = page.getByTestId("confirm-one");
  await expect(confirm).toContainText("Delete this conversation? It is kept only in this browser and cannot be recovered.");
  await expect(confirm.getByRole("button", { name: "Keep it" })).toBeFocused();
  await expect(confirm.getByRole("button", { name: "Delete" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);              // in place, no dialog
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(ask1).toBeFocused();
  await ask1.click();
  await page.getByTestId("confirm-one").getByRole("button", { name: "Keep it" }).click();
  await expect(ask1).toBeFocused();
  await expect(items(page)).toHaveCount(3);
  // deleted: gone from the rail and from the browser; the others stay
  await deleteConversation(page);
  await expect(page.getByTestId("turn")).toHaveCount(0);
  await expect(items(page)).toHaveCount(2);
  await expect(rail(page)).not.toContainText("When was the test issue placed on sale?");
  await expect(box(page)).toBeFocused();
  const kept = JSON.parse((await page.evaluate(() => window.localStorage.getItem("oxcart-conversations")))!);
  expect(kept.conversations.map((c: { id: string }) => c.id).sort()).toEqual(["c-three", "c-two"]);
});

test("deleting all is asked in place in the rail's foot; focus lands on 'Keep them', and all are gone after it", async ({ page }) => {
  await at(page, 1440);
  await seedMany(page, three(), "c-one");
  await mock(page);
  await page.goto("/");
  const all = page.getByTestId("delete-all");
  await all.click();
  const confirm = page.getByTestId("confirm-all");
  await expect(confirm).toContainText("Delete all 3 conversations? They are kept only in this browser and cannot be recovered.");
  await expect(confirm.getByRole("button", { name: "Keep them" })).toBeFocused();
  await noOverflow(page, "37, 1440");
  await page.keyboard.press("Escape");
  await expect(all).toBeFocused();
  await all.click();
  await page.getByTestId("confirm-all").getByRole("button", { name: "Delete all" }).click();
  await expect(rail(page)).toHaveCount(0);                             // nothing kept: no rail, as on a first visit
  await expect(page.getByTestId("turn")).toHaveCount(0);
  await expect(box(page)).toBeFocused();
  const kept = JSON.parse((await page.evaluate(() => window.localStorage.getItem("oxcart-conversations")))!);
  expect(kept.conversations).toEqual([]);
  await page.reload();
  await expect(rail(page)).toHaveCount(0);
});

// ===================================================================== pages 38 and 39: storage

test("storage blocked: one line in the rail, and under the bar where there is no rail; the list holds only this conversation", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    Storage.prototype.getItem = () => {
      throw new DOMException("blocked", "SecurityError");
    };
  });
  await mock(page, { written: WRITTEN });
  await at(page, 1440);
  await page.goto("/");
  await ask(page, "A question in a browser that keeps nothing?");
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  const note = rail(page).getByTestId("keep-note");
  await expect(note).toHaveText(/This browser is not keeping conversations\. This one will be gone when you close the page\./);
  await expect(items(page)).toHaveCount(1);
  await expect(page.getByTestId("delete-all")).toHaveCount(0);       // nothing kept, nothing to delete there
  await page.getByTestId("new-conversation").click();
  await ask(page, "A second question in the same browser?");
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  await expect(items(page)).toHaveCount(1);                            // only this one
  await expect(items(page)).toContainText("A second question in the same browser?");
  await at(page, 360);
  await expect(page.locator(".strip").getByTestId("keep-note")).toBeVisible();
  await noOverflow(page, "38, 360");
});

test("storage full: one line says so, the kept conversations stay listed, and deleting makes room again", async ({ page }) => {
  await at(page, 1440);
  await seedMany(page, three(), "c-new");
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      // a browser out of room: the kept conversations can be read but not grow, until some are deleted
      if (key === "oxcart-conversations" && value.length > Number(window.sessionStorage.getItem("room") ?? 1e9)) {
        throw new DOMException("full", "QuotaExceededError");
      }
      return set.call(this, key, value);
    };
  });
  await mock(page, { written: WRITTEN });
  await page.goto("/");
  await page.evaluate(() => window.sessionStorage.setItem("room", String(window.localStorage.getItem("oxcart-conversations")!.length)));
  await ask(page, "A question with no room left to keep it?");
  await expect(newest(page).getByTestId("written-answer")).toBeVisible();
  const note = rail(page).getByTestId("keep-note");
  await expect(note).toContainText("There is no room left in this browser to keep new conversations. This one will be gone when you close the page. Delete some to keep the next.");
  await expect(items(page)).toHaveCount(4);
  await items(page).filter({ hasText: "Who printed the second test issue?" }).click();
  await deleteConversation(page);                                      // room again
  await expect(note).toHaveCount(0);
});

// ===================================================================== two tabs on one store

test("two tabs on one store do not overwrite each other, and a deletion is never written back", async ({ context }) => {
  const [a, b] = [await context.newPage(), await context.newPage()];   // two pages of one context share local storage
  for (const p of [a, b]) {
    await at(p, 1440);
    await mock(p, { written: WRITTEN });
  }
  const stored = () => a.evaluate(() => {
    const store = JSON.parse(window.localStorage.getItem("oxcart-conversations") ?? "{\"conversations\":[]}");
    return (store.conversations as { turns: { question: string }[] }[]).map((c) => c.turns.map((t) => t.question));
  });
  await a.goto("/");
  await b.goto("/");
  await ask(a, "Tab A's made-up question?");
  await expect(newest(a).getByTestId("written-answer")).toBeVisible();
  await ask(b, "Tab B's made-up question?");
  await expect(newest(b).getByTestId("written-answer")).toBeVisible();
  // both are kept, and each rail lists both: at once (the other tab's write is followed) and after a reload
  await expect.poll(async () => (await stored()).map((c) => c[0]).sort()).toEqual(["Tab A's made-up question?", "Tab B's made-up question?"]);
  await expect(items(a)).toHaveCount(2);
  await expect(items(b)).toHaveCount(2);
  await a.reload();
  await b.reload();
  await expect(items(a)).toHaveCount(2);
  await expect(items(b)).toHaveCount(2);
  // A deletes its conversation after B has saved again: B's stays whole
  await items(a).filter({ hasText: "Tab A's made-up question?" }).click();
  await items(b).filter({ hasText: "Tab B's made-up question?" }).click();
  await ask(b, "Tab B's second made-up question?");
  await expect(b.getByTestId("turn")).toHaveCount(2);
  await expect(newest(b).getByTestId("written-answer")).toBeVisible();
  await deleteConversation(a);
  await expect.poll(stored).toEqual([["Tab B's made-up question?", "Tab B's second made-up question?"]]);
  await expect(items(b)).toHaveCount(1);                               // gone from the other tab's rail too
  // B saving after A's deletion does not bring it back
  await ask(b, "Tab B's third made-up question?");
  await expect(b.getByTestId("turn")).toHaveCount(3);
  await expect(newest(b).getByTestId("written-answer")).toBeVisible();
  await expect.poll(stored).toEqual([["Tab B's made-up question?", "Tab B's second made-up question?", "Tab B's third made-up question?"]]);
  // a tab showing a conversation deleted in another tab closes it, and keeps what was being typed
  await items(a).filter({ hasText: "Tab B's made-up question?" }).click();
  await expect(a.getByTestId("turn")).toHaveCount(3);                  // A sees B's turns, written by B
  await box(a).fill("A question being typed in tab A");
  await deleteConversation(b);
  await expect(a.getByTestId("turn")).toHaveCount(0);
  await expect(box(a)).toHaveValue("A question being typed in tab A");
  await expect.poll(stored).toEqual([]);
  // and two tabs asking in one conversation keep each other's turns
  await box(a).fill("");
  await ask(a, "A shared conversation's first question?");
  await expect(newest(a).getByTestId("written-answer")).toBeVisible();
  await items(b).filter({ hasText: "A shared conversation's first question?" }).click();
  await ask(b, "Asked in the shared conversation from tab B?");
  await expect(newest(b).getByTestId("written-answer")).toBeVisible();
  await ask(a, "Asked in the shared conversation from tab A?");
  await expect(newest(a).getByTestId("written-answer")).toBeVisible();
  await expect.poll(stored).toEqual([[
    "A shared conversation's first question?", "Asked in the shared conversation from tab B?", "Asked in the shared conversation from tab A?",
  ]]);
});

// ===================================================================== page 40: a long list

test("a long list: 'Today' and 'Earlier'; it scrolls above the foot, which stays put", async ({ page }) => {
  await at(page, 1440);
  const many: SeedConversation[] = Array.from({ length: 24 }, (_, i) => ({
    id: `c-${i}`,
    at: i < 5 ? NOW() : `2026-10-${String(10 + i).padStart(2, "0")}T10:00:00.000Z`,
    turns: [{ question: `Made-up question number ${i + 1}, long enough to take two lines in the rail?`, written: WRITTEN }],
  }));
  await seedMany(page, many, "c-0");
  await mock(page);
  await page.goto("/");
  const groups = rail(page).locator(".rail__group h3");
  await expect(groups).toHaveText(["Today", "Earlier"]);
  await expect(rail(page).locator(".rail__group").first().getByTestId("conversation")).toHaveCount(5);
  const list = rail(page).locator(".rail__scroll");
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(page.getByTestId("new-conversation")).toBeInViewport();
  await expect(page.getByTestId("delete-all")).toBeInViewport();
  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(items(page).last()).toBeInViewport();
  await expect(page.getByTestId("delete-all")).toBeInViewport();        // the foot stays put
  await expect(page.getByTestId("new-short")).toBeInViewport();         // and "New" is always in the bar
  // a title shows up to three lines, at regular weight; the open one is heavier, with its bar
  const title = await items(page).nth(6).evaluate((el) => ({ clamp: getComputedStyle(el.querySelector(".rail__t")!).webkitLineClamp, weight: getComputedStyle(el).fontWeight }));
  expect(title).toEqual({ clamp: "3", weight: "400" });
  const open = rail(page).locator("[data-testid=conversation][aria-current]");   // wherever the list's order puts it
  await expect(open).toHaveCount(1);
  expect(await open.evaluate((el) => [getComputedStyle(el).fontWeight, getComputedStyle(el).borderLeftColor])).toEqual(["500", "rgb(196, 146, 58)"]);
  await noOverflow(page, "40, 1440");
});

test("the rail stands under the site header, at the top of a long thread and at its foot", async ({ page }) => {
  await at(page, 1440);
  const long = Array.from({ length: 8 }, (_, i) => ({ question: `Made-up question ${i + 1}?`, written: WRITTEN }));
  await seedMany(page, [{ id: "c-long", turns: long }, ...three()], "c-long");
  await mock(page);
  await page.goto("/");
  await expect(page.getByTestId("turn")).toHaveCount(8);
  const gap = () => page.evaluate(() =>
    Math.round(document.getElementById("conversations")!.getBoundingClientRect().top - document.querySelector("header.masthead")!.getBoundingClientRect().bottom));
  const gaps: number[] = [];
  for (const y of [0, 1_000_000]) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(100);
    gaps.push(await gap());
  }
  expect(gaps).toEqual([0, 0]);                                        // never pushed under the header by the footer
});

// ===================================================================== pages 53 to 55: the rail hidden

test("the rail can be hidden, from its own corner or from the bar, and the choice is remembered", async ({ page }) => {
  await at(page, 1440);
  await seedMany(page, three(), "c-two");
  await mock(page);
  await page.goto("/");
  const hide = page.getByTestId("rail-hide");
  await expect(hide).toHaveAccessibleName("Hide (Your conversations)");
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  const back = page.getByTestId("conversations-button");
  await expect(back).toHaveAttribute("aria-expanded", "true");
  await hide.focus();
  await page.keyboard.press("Enter");
  await expect(rail(page)).toHaveCount(0);
  await expect(back).toBeVisible();
  await expect(back).toBeFocused();                                    // no travel to undo it
  await expect(back).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("new-short")).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem("oxcart-rail"))).toBe("hidden");
  await page.reload();
  await expect(page.getByTestId("turn")).toHaveCount(2);
  await expect(rail(page)).toHaveCount(0);
  await expect(back).toBeVisible();
  await noOverflow(page, "54, 1440");
  // hidden, with Evidence open (page 55)
  await newest(page).getByTestId("evidence-button").click();
  await expect(panel(page)).toBeVisible();
  await expect(back).toBeVisible();
  await noOverflow(page, "55, 1440");
  await page.getByTestId("evidence-close").click();
  await back.click();
  await expect(rail(page)).toBeVisible();
  await page.reload();
  await expect(rail(page)).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem("oxcart-rail"))).toBe("open");
  // the bar's button hides it as well
  await back.click();
  await expect(rail(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.localStorage.getItem("oxcart-rail"))).toBe("hidden");
});

test("with Evidence open the rail steps aside between 1200 and 1539 px; from 1540 px all three stand together", async ({ page }) => {
  await seedMany(page, three(), "c-two");
  await mock(page);
  await at(page, 1440);
  await page.goto("/");
  await expect(rail(page)).toBeVisible();
  await newest(page).getByTestId("evidence-button").click();
  await expect(panel(page)).toBeVisible();
  await expect(rail(page)).toHaveCount(0);
  await expect(page.getByTestId("conversations-button")).toHaveAttribute("aria-expanded", "false");
  expect(await page.evaluate(() => window.localStorage.getItem("oxcart-rail"))).toBeNull();   // nothing was chosen
  await noOverflow(page, "ev, 1440");
  await page.getByTestId("conversations-button").click();              // the way back to the rail closes Evidence
  await expect(panel(page)).toHaveCount(0);
  await expect(rail(page)).toBeVisible();
  for (const width of [1540, 1858]) {
    await at(page, width);
    if (!(await panel(page).count())) await newest(page).getByTestId("evidence-button").click();
    await expect(panel(page)).toBeVisible();
    await expect(rail(page)).toBeVisible();
    await expect(page.getByTestId("conversations-button")).toHaveAttribute("aria-expanded", "true");
    const r = (await rail(page).boundingBox())!;
    const thread = (await page.locator(".conv").boundingBox())!;
    const ev = (await panel(page).boundingBox())!;
    expect(Math.round(r.x + r.width)).toBe(Math.round(thread.x));     // beside, never over
    expect(Math.round(thread.x + thread.width)).toBe(Math.round(ev.x));
    expect(thread.width, `the thread at ${width}`).toBeGreaterThanOrEqual(560);
    await noOverflow(page, `ev, ${width}`);
  }
});

// ===================================================================== widths and pictures

test("no horizontal overflow with conversations kept, at 360, 820, 1000, 1280, 1440 and 1600 px", async ({ page }) => {
  test.setTimeout(120_000);
  await seedMany(page, three(), "c-new");
  await mock(page);
  for (const width of [360, 820, 1000, 1280, 1440, 1600]) {
    await at(page, width);
    await page.goto("/");
    await expect(box(page)).toBeVisible();
    await noOverflow(page, `first screen, ${width}`);
    if (width < 1000) await page.getByTestId("conversations-button").click();   // the list, in the thread's place
    await items(page).filter({ hasText: "Who printed the second test issue?" }).click();
    await expect(page.getByTestId("turn")).toHaveCount(2);
    await noOverflow(page, `thread, ${width}`);
    await page.getByTestId("delete-one").click();
    await noOverflow(page, `deleting one, ${width}`);
    await page.keyboard.press("Escape");
    await newest(page).getByTestId("evidence-button").click();
    await noOverflow(page, `evidence, ${width}`);
    await page.keyboard.press("Escape");
    if (width < 1000) {
      await page.getByTestId("conversations-button").click();
      await noOverflow(page, `list, ${width}`);
      await page.getByTestId("conversations-button").click();
    } else {
      await page.getByTestId("rail-hide").click();
      await noOverflow(page, `rail hidden, ${width}`);
      await page.getByTestId("conversations-button").click();
    }
    await startNew(page);
  }
});

test("screenshots of the kept conversations at 360, 820, 1440 and 1600 px (kept under test-results, not committed)", async ({ page }) => {
  test.setTimeout(180_000);
  const shot = (name: string, width: number) => page.screenshot({ path: `test-results/screens/conv-${name}-${width}.png` });
  await seedMany(page, [
    ...three(),
    ...Array.from({ length: 12 }, (_, i) => ({ id: `c-old-${i}`, at: "2026-11-01T10:00:00.000Z", turns: [{ question: `An earlier made-up question, number ${i + 1}?`, written: WRITTEN }] })),
  ], "c-new");
  await mock(page);
  for (const width of [360, 820, 1440, 1600]) {
    await at(page, width);
    await page.goto("/");
    await expect(page.getByTestId("conversations-button")).toBeVisible();
    if (await page.getByTestId("turn").count()) await startNew(page);  // the last width's conversation
    await expect(box(page)).toBeVisible();
    await shot("01-first-returning", width);
    if (width < 1000) {
      await page.getByTestId("conversations-button").click();
      await expect(items(page).first()).toBeVisible();                 // the kept conversations are read
      await shot("02-list", width);
      await items(page).filter({ hasText: "Who printed the second test issue?" }).click();
    } else {
      await items(page).filter({ hasText: "Who printed the second test issue?" }).click();
    }
    await expect(page.getByTestId("turn")).toHaveCount(2);
    await shot("03-thread", width);
    await page.getByTestId("delete-one").click();
    await expect(page.getByTestId("confirm-one").getByRole("button", { name: "Keep it" })).toBeFocused();
    await page.waitForTimeout(150);                                     // the page's own scroll, not the test's
    await shot("04-delete-one", width);
    await page.keyboard.press("Escape");
    if (width >= 1000) {
      await page.getByTestId("delete-all").click();
      await shot("05-delete-all", width);
      await page.keyboard.press("Escape");
      await newest(page).getByTestId("evidence-button").click();
      await shot("06-evidence", width);
      await page.keyboard.press("Escape");
      await page.getByTestId("rail-hide").click();
      await shot("07-rail-hidden", width);
      await newest(page).getByTestId("evidence-button").click();
      await shot("08-rail-hidden-evidence", width);
      await page.keyboard.press("Escape");
      await page.getByTestId("conversations-button").click();
    }
  }
});

// ===================================================================== nothing asked under the pinned box
// (tabbing through a thread is tested in chat.spec.ts)

/** The box pinned at the foot of the window: the dock. */
async function pinned(page: Page) {
  return page.evaluate(() => {
    const r = document.querySelector<HTMLElement>(".dock")!.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom };
  });
}
for (const width of [360, 820]) {
  test(`deleting asks in place wholly in view above the pinned box, at ${width} px`, async ({ page }) => {
    await at(page, width);
    await seedMany(page, [{ id: "c-long", turns: THREAD }, ...three()], "c-long");
    await mock(page);
    await page.goto("/");
    await expect(page.getByTestId("turn")).toHaveCount(4);
    await page.getByTestId("delete-one").click();
    const confirm = page.getByTestId("confirm-one");
    await expect(confirm.getByRole("button", { name: "Keep it" })).toBeFocused();
    await page.waitForTimeout(150);
    const box = await pinned(page);
    for (const name of ["Delete", "Keep it"]) {
      const b = (await confirm.getByRole("button", { name, exact: true }).boundingBox())!;
      expect(b.y, `${name}: inside the window`).toBeGreaterThanOrEqual(0);
      expect(b.y + b.height, `${name}: clear of the pinned box`).toBeLessThanOrEqual(box.top);
    }
  });
}
