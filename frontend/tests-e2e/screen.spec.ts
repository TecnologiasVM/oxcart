/*
 * The conversation screen as a whole: the room it leaves to read, what stands beside the thread and what takes
 * its place at every width, the bar's right edge, the size of what is pressed, the keys that send, the box's
 * growth, and the button that stops a question. Every text is made up.
 *
 * The parts are tested where they live (chat.spec.ts, conversations.spec.ts, deep.spec.ts); this file holds what
 * is true of the screen at a size.
 */
import { test, expect, Page } from "@playwright/test";
import { ANSWER, ask, box, mock, newest, noOverflow, panel, seed, STRUCTURED, THREAD } from "./helpers";

const on = (value: string) => ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
const DEEP_BUILD = on(process.env.NEXT_PUBLIC_DEEP ?? "1");

/** Every width the design names, the phone's and the desktop's included. */
const WIDTHS = [390, 563, 641, 744, 900, 1024, 1199, 1200, 1440, 1858];
const BAR = (width: number) => (width <= 640 ? 56 : 64);
const GUTTER = (width: number) => (width <= 640 ? 16 : 28);

async function thread(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await mock(page, { written: STRUCTURED });
  await seed(page, THREAD);
  await page.goto("/");
  await expect(page.getByTestId("turn").first()).toBeVisible();
}
const boxOf = async (page: Page, selector: string) => {
  const b = (await page.locator(selector).first().boundingBox())!;
  return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height), right: Math.round(b.x + b.width) };
};

// ===================================================================== the room to read

for (const [name, width, height, least] of [["a desktop", 1858, 958, 750], ["a phone", 390, 844, 650]] as const) {
  test(`on ${name} (${width} x ${height}) the bar and the empty box leave at least ${least} px to read`, async ({ page }) => {
    await thread(page, width, height);
    const bar = await boxOf(page, "header.masthead");
    const dock = await boxOf(page, ".dock");
    expect(bar.height).toBe(BAR(width));
    expect([bar.y, bar.width]).toEqual([0, width]);
    expect(dock.y + dock.height).toBe(height);                        // the box stands at the foot of the screen
    expect(height - bar.height - dock.height).toBeGreaterThanOrEqual(least);
    // the page's foot is under the frame: it is met at the page's end, never between the thread and the box
    await expect(page.getByTestId("site-foot")).not.toBeInViewport();
    await noOverflow(page, `thread, ${width}`);
  });
}

// ===================================================================== every width: beside the thread, or in its place

for (const width of WIDTHS) {
  test(`${width} px: the bar keeps its right gutter, and a panel stands beside the thread only where the thread keeps 560 px`, async ({ page }) => {
    const height = width <= 640 ? 844 : 900;
    await thread(page, width, height);
    const bar = BAR(width);
    const gutter = GUTTER(width);
    const rightEdge = async (when: string) =>
      expect((await boxOf(page, '[data-testid="new-short"]')).right, `the bar's last button, ${when}`).toBe(width - gutter);
    await rightEdge("the thread alone");
    await noOverflow(page, `thread, ${width}`);

    // ---- the conversations
    const convs = page.getByTestId("conversations-button");
    if ((await convs.getAttribute("aria-expanded")) !== "true") await convs.click();
    const rail = page.getByTestId("rail");
    await expect(rail).toBeVisible();
    await noOverflow(page, `conversations, ${width}`);
    await rightEdge("the conversations open");
    const railBox = await boxOf(page, '[data-testid="rail"]');
    if (width >= 1000) {
      // beside: the thread keeps its room, and can be read and used
      expect([railBox.x, railBox.y, railBox.width]).toEqual([0, bar, 340]);
      const conv = await boxOf(page, ".conv");
      expect(conv.x).toBe(340);
      expect(conv.width).toBeGreaterThanOrEqual(560);
      await expect(page.locator(".conv")).not.toHaveAttribute("inert", "");
    } else {
      // in the thread's place, from the bar down: nothing floats over a thread that can still be reached
      expect([railBox.x, railBox.y, railBox.width, railBox.height]).toEqual([0, bar, width, height - bar]);
      await expect(page.locator(".conv")).toHaveAttribute("inert", "");
    }
    await convs.click();
    await expect(rail).toBeHidden();

    // ---- the evidence
    await page.getByTestId("evidence-button").last().click();
    await expect(panel(page)).toBeVisible();
    await noOverflow(page, `evidence, ${width}`);
    await rightEdge("the evidence open");
    const ev = await boxOf(page, '[data-testid="evidence-panel"]');
    if (width >= 1200) {
      expect([ev.right, ev.y, ev.width]).toEqual([width, bar, 640]);
      const conv = await boxOf(page, ".conv");
      expect(conv.right).toBe(width - 640);
      expect(conv.width).toBeGreaterThanOrEqual(560);
      await expect(page.locator(".conv")).not.toHaveAttribute("inert", "");
    } else {
      expect([ev.x, ev.y, ev.width, ev.height]).toEqual([0, bar, width, height - bar]);
      await expect(page.locator(".conv")).toHaveAttribute("inert", "");
    }
    // every tab of the panel fits its width
    for (const tab of ["tab-sources", "tab-found", "tab-made", "tab-graph"]) {
      await panel(page).getByTestId(tab).click();
      await noOverflow(page, `evidence ${tab}, ${width}`);
      expect(await panel(page).evaluate((el) => el.scrollWidth - el.clientWidth), `evidence ${tab}, ${width}: the panel itself`).toBeLessThanOrEqual(0);
    }
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
  });
}

// ===================================================================== a window that narrows

/*
 * Which panel stands beside the thread is the page's own state, and it follows the window one step late. The
 * margins that move the thread aside therefore hold only at the widths where a panel has room: with the marks
 * of a wide window still on the page, a narrow one keeps the thread at its full width.
 */
for (const [width, rail, evidence] of [[390, 0, 0], [744, 0, 0], [999, 0, 0], [1000, 340, 0], [1199, 340, 0], [1200, 340, 640]] as const) {
  test(`at ${width} px the marks of a wide window move the thread aside by ${rail} and ${evidence} px, and nothing scrolls sideways`, async ({ page }) => {
    await thread(page, width, 900);
    const got = await page.evaluate(() => {
      document.querySelector("main.ask")!.classList.add("ask--rail", "ask--ev");
      const conv = getComputedStyle(document.querySelector(".conv")!);
      const doc = document.documentElement;
      return { rail: parseFloat(conv.marginLeft), evidence: parseFloat(conv.marginRight), over: doc.scrollWidth - doc.clientWidth };
    });
    expect([got.rail, got.evidence]).toEqual([rail, evidence]);
    if (!rail) expect(got.over).toBeLessThanOrEqual(0);
  });
}

// ===================================================================== the tag beside the name

/*
 * The tag belongs to the name. The hosted site's bar has no link to the research tools and, from 1181 px, shows
 * the line under the name; the build under test has that link, which hides the line. The link is taken out here,
 * so the bar is the hosted one: the tag stands on the name's line, 10 px after it (8 px on a phone), and the
 * line runs below both. After the whole block, the line's width would push the tag some 270 px from the name.
 */
for (const width of [390, 641, 1024, 1180, 1181, 1440, 1858]) {
  test(`${width} px: the DEMO tag stands beside the name, and the line under the name runs below both`, async ({ page }) => {
    await thread(page, width, width <= 640 ? 844 : 900);
    await page.evaluate(() => document.querySelector('[data-testid="research-link"]')?.remove());
    const name = (await page.locator(".brand__name").boundingBox())!;
    const tag = (await page.getByTestId("demo-tag").boundingBox())!;
    expect(Math.round(tag.x - (name.x + name.width)), "from the name's last letter to the tag").toBe(width <= 640 ? 8 : 10);
    const middle = tag.y + tag.height / 2;
    expect(middle, "the tag is on the name's line").toBeGreaterThan(name.y);
    expect(middle, "the tag is on the name's line").toBeLessThan(name.y + name.height);
    const line = page.locator(".brand__sub");
    if (width >= 1181) {
      await expect(line).toBeVisible();
      const under = (await line.boundingBox())!;
      expect(Math.round(under.x)).toBe(Math.round(name.x));
      expect(under.y).toBeGreaterThanOrEqual(Math.max(name.y + name.height, tag.y + tag.height));
      // the line is the wider of the two: it is what would carry the tag away
      expect(under.width).toBeGreaterThan(tag.x + tag.width - name.x);
    } else {
      await expect(line).toBeHidden();
    }
    expect((await boxOf(page, '[data-testid="new-short"]')).right, "the bar's last button").toBe(width - GUTTER(width));
    await noOverflow(page, `the bar, ${width}`);
  });
}

// ===================================================================== what is pressed is 44 px

/**
 * Every control in sight smaller than 44 x 44. A source's mark inside the running text is exempt (WCAG 2.5.8), and
 * so is a link inside a sentence. The question's field is not a thing to hit: the whole box around it is.
 */
const small = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const inline = (el: Element) =>
      el.matches('[data-testid="source-mark"], [data-testid="web-mark"]') ||
      (el.matches("a") && getComputedStyle(el).display === "inline" && Boolean(el.closest("p, li, figcaption, td, dd")));
    document.querySelectorAll<HTMLElement>("button, a[href], summary, [role=button], [role=tab], [role=switch]").forEach((el) => {
      if (el.closest("[inert]") || el.closest(".check__widget") || inline(el)) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") return;
      if (r.bottom <= 0 || r.top >= window.innerHeight) return;
      if (r.width < 43.5 || r.height < 43.5) out.push(`${el.tagName.toLowerCase()}${el.dataset.testid ? `[${el.dataset.testid}]` : `.${el.className}`} ${Math.round(r.width)}x${Math.round(r.height)}`);
    });
    return out;
  });

for (const [name, width, height] of [["a phone", 390, 844], ["a desktop", 1858, 958]] as const) {
  test(`on ${name} every control is at least 44 x 44: the first screen, a thread, the conversations and the evidence`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mock(page, { written: STRUCTURED });
    await page.goto("/");
    await expect(box(page)).toBeVisible();
    const found: Record<string, string[]> = {};
    const look = async (where: string) => {
      const all = await small(page);
      if (all.length) found[where] = all;
    };
    await look("the first screen");
    await page.getByTestId("privacy-link").click();
    await look("the privacy text");
    await page.getByTestId("privacy-close").click();
    await ask(page, "A made-up question?");
    await expect(newest(page).getByTestId("evidence-button")).toBeVisible();
    await look("a thread");
    const convs = page.getByTestId("conversations-button");
    if ((await convs.getAttribute("aria-expanded")) !== "true") await convs.click();
    await expect(page.getByTestId("rail")).toBeVisible();
    await look("the conversations");
    await convs.click();
    await newest(page).getByTestId("evidence-button").click();
    for (const tab of ["tab-graph", "tab-sources", "tab-found", "tab-made"]) {
      await panel(page).getByTestId(tab).click();
      await look(`the evidence, ${tab}`);
    }
    await panel(page).getByTestId("tab-graph").click();
    await panel(page).getByTestId("view-list").click();
    await look("the evidence, the graph as a list");
    expect(found).toEqual({});
  });
}

// ===================================================================== the keys that send

test("with a keyboard and a mouse, Enter sends and Shift+Enter is a new line", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mock(page);
  await page.goto("/");
  await box(page).fill("A made-up question");
  await box(page).press("Shift+Enter");
  await box(page).pressSequentially("on two lines?");
  await expect(box(page)).toHaveValue("A made-up question\non two lines?");
  await expect(page.getByTestId("turn")).toHaveCount(0);
  await box(page).press("Enter");
  await expect(page.getByTestId("turn")).toHaveCount(1);
  await expect(box(page)).toHaveValue("");
});

test.describe("where the keyboard is on the screen", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("Enter is a new line, and only the button sends", async ({ page }) => {
    await mock(page);
    await page.goto("/");
    expect(await page.evaluate(() => window.matchMedia("(hover: none) and (pointer: coarse)").matches)).toBe(true);
    await box(page).fill("A made-up question");
    await box(page).press("Enter");
    await box(page).pressSequentially("on two lines?");
    await expect(box(page)).toHaveValue("A made-up question\non two lines?");
    await expect(page.getByTestId("turn")).toHaveCount(0);
    await page.getByTestId("send").tap();
    await expect(page.getByTestId("turn")).toHaveCount(1);
  });
});

// ===================================================================== the box grows, and stops

for (const [name, width, height] of [["a phone", 390, 844], ["a desktop", 1858, 958]] as const) {
  test(`on ${name} a long question makes the box grow to 40 % of what can be seen, and no further`, async ({ page }) => {
    await thread(page, width, height);
    const empty = (await boxOf(page, ".qbox")).height;
    await box(page).fill(Array.from({ length: 40 }, (_, i) => `A made-up line, number ${i + 1}.`).join("\n"));
    const grown = await page.evaluate(() => {
      const q = document.querySelector(".qbox")!.getBoundingClientRect();
      const field = document.querySelector<HTMLTextAreaElement>("#q")!;
      return { box: q.height, bottom: q.bottom, seen: window.visualViewport!.height, scrolls: field.scrollHeight > field.clientHeight + 1 };
    });
    expect(grown.box).toBeGreaterThan(empty * 2);
    expect(grown.box).toBeLessThanOrEqual(grown.seen * 0.4 + 1);
    expect(grown.box).toBeGreaterThan(grown.seen * 0.4 - 40);         // it uses the room it is given
    expect(grown.scrolls).toBe(true);                                 // the rest is reached by scrolling inside it
    expect(grown.bottom).toBeLessThanOrEqual(height);
    // emptied, it is the size it was
    await box(page).fill("");
    expect((await boxOf(page, ".qbox")).height).toBe(empty);
  });
}

// ===================================================================== the first screen's examples are never cut

for (const width of [360, 390, 744, 1280, 1858]) {
  test(`${width} px: a long question to try is shown whole, on as many lines as it takes`, async ({ page }) => {
    const long = "A made-up question to try that is long enough to take more than one line on a narrow screen, with a made-up name at its end: Testville?";
    await page.setViewportSize({ width, height: 900 });
    await mock(page, { examples: [{ lang: "en", question: long }, { lang: "en", question: "A short one?" }] });
    await page.goto("/");
    const example = page.locator(".example").first();
    await expect(example).toContainText(long);
    const cut = await example.evaluate((el) => {
      const all = [el, ...el.querySelectorAll<HTMLElement>("*")] as HTMLElement[];
      return all.filter((n) => {
        const c = getComputedStyle(n);
        return n.scrollWidth > n.clientWidth + 1 || c.textOverflow === "ellipsis" || (c.webkitLineClamp && c.webkitLineClamp !== "none") || (c.overflowY === "hidden" && n.scrollHeight > n.clientHeight + 1);
      }).length;
    });
    expect(cut).toBe(0);
    await noOverflow(page, `first screen, ${width}`);
  });
}

// ===================================================================== stopping a question

/** The chat route as a stream that gives a few lines of progress and then waits; `window.__stopped` says the page cancelled the request. */
async function waitingStream(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    const w = window as unknown as { __stopped: boolean; __asked: number };
    w.__stopped = false;
    w.__asked = 0;
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.endsWith("/api/chat")) return real(input, init);
      w.__asked += 1;
      const enc = new TextEncoder();
      const progress = [
        { type: "progress", step: "plan", state: "start", seconds: 0.2 },
        { type: "progress", step: "plan", state: "done", seconds: 1.4 },
        { type: "progress", step: "corpus", state: "start", seconds: 1.4 },
      ];
      const body = new ReadableStream({
        start(c) {
          c.enqueue(enc.encode(progress.map((l) => JSON.stringify(l)).join("\n") + "\n"));
          init?.signal?.addEventListener("abort", () => {
            w.__stopped = true;
            try { c.error(new DOMException("Aborted", "AbortError")); } catch { /* already closed */ }
          });
        },
      });
      if (init?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      return new Response(body, { status: 200, headers: { "Content-Type": "application/x-ndjson" } });
    };
  });
}
const kept = (page: Page) => page.evaluate(() => window.localStorage.getItem("oxcart-conversations") ?? "");
const keptTurns = (page: Page) =>
  page.evaluate(() => (JSON.parse(window.localStorage.getItem("oxcart-conversations") ?? "{}").conversations ?? []).map((c: { turns: unknown[] }) => c.turns.length));

for (const [name, width, height] of [["a desktop", 1280, 900], ["a phone", 390, 844]] as const) {
  test(`on ${name} Stop takes the place of the button that sends; pressed, the question ends and can be put back in the box`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mock(page);
    await waitingStream(page);
    await seed(page, THREAD);
    await page.goto("/");
    const before = await keptTurns(page);
    if (DEEP_BUILD) await page.getByTestId("deep-switch").click();
    await ask(page, "A made-up question, sent by mistake?");
    const stop = page.getByRole("button", { name: "Stop" });
    await expect(stop).toBeVisible();
    await expect(page.getByTestId("send")).toHaveCount(0);
    await expect(newest(page).getByTestId("step").first()).toBeVisible();
    // outlined in ink, never filled: it must not read as the button that sends
    const look = await stop.evaluate((el) => {
      const c = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { fill: c.backgroundColor, border: `${c.borderTopWidth} ${c.borderTopStyle} ${c.borderTopColor}`, w: r.width, h: r.height };
    });
    expect(["rgba(0, 0, 0, 0)", "rgb(250, 247, 240)"]).toContain(look.fill);
    expect(look.border).toMatch(/^1(\.5)?px solid rgb\(10, 10, 10\)$/);
    expect(Math.min(look.w, look.h)).toBeGreaterThanOrEqual(44);

    await stop.click();
    // the request is cancelled, and the turn says so in one line: the question stays, with its mode
    await expect.poll(() => page.evaluate(() => (window as unknown as { __stopped: boolean }).__stopped)).toBe(true);
    const turn = newest(page);
    await expect(turn.getByTestId("stopped")).toContainText(/Stopped\s*You stopped it at \d+ s\./);
    await expect(turn).toContainText("A made-up question, sent by mistake?");
    if (DEEP_BUILD) await expect(turn.getByTestId("deep-tag")).toBeVisible();
    await expect(turn.locator('[data-testid="step"][data-state="stopped"]')).toHaveCount(1);   // the step it was at
    await expect(turn.getByTestId("written-answer")).toHaveCount(0);
    await expect(turn.getByTestId("evidence-button")).toHaveCount(0);
    // the line promises nothing about the day's questions
    await expect(turn.locator(".stopped")).toHaveText(/^Stopped\s*You stopped it at \d+ s\.\s*Edit it and ask again$/);
    // the box is as it was at once, and focus is on the one thing to do next
    await expect(page.getByTestId("stop")).toHaveCount(0);
    await expect(page.getByTestId("send")).toBeVisible();
    await expect(turn.getByTestId("ask-again")).toBeFocused();
    await expect(turn.getByTestId("ask-again")).toHaveText("Edit it and ask again");
    if (DEEP_BUILD) await expect(page.getByTestId("deep-switch")).toHaveAttribute("aria-checked", "false");
    // nothing of a stopped question is kept in this browser
    expect(await keptTurns(page)).toEqual(before);
    expect(await kept(page)).not.toContain("sent by mistake");

    await turn.getByTestId("ask-again").click();
    await expect(box(page)).toHaveValue("A made-up question, sent by mistake?");
    await expect(box(page)).toBeFocused();
    // asked again (as a quick one now), the stopped turn leaves the thread
    const turns = await page.getByTestId("turn").count();
    if (width <= 640) await page.getByTestId("send").click();
    else await box(page).press("Enter");
    await expect(page.getByTestId("stopped")).toHaveCount(0);
    await expect(page.getByTestId("turn")).toHaveCount(turns);
    expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(2);
  });
}

test("a question stopped before the service sent anything says so too, and what arrives later changes nothing", async ({ page }) => {
  let answer: () => void = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.setViewportSize({ width: 1280, height: 900 });
  await mock(page, { written: STRUCTURED });
  const failed: string[] = [];
  page.on("requestfailed", (request) => { if (request.url().endsWith("/api/chat")) failed.push(request.failure()?.errorText ?? ""); });
  await page.route("**/api/chat", async (route) => {
    await held;
    await route.fulfill({ contentType: "application/x-ndjson", body: JSON.stringify({ type: "evidence", rewritten: false, evidence: ANSWER }) + "\n" }).catch(() => {});
  });
  await page.goto("/");
  await ask(page, "A made-up question?");
  await page.getByTestId("stop").click();
  await expect(newest(page).getByTestId("stopped")).toContainText("You stopped it at");
  await expect(newest(page).getByTestId("step")).toHaveCount(0);
  await expect.poll(() => failed.length).toBe(1);                      // the browser dropped the request
  answer();
  await page.waitForTimeout(300);
  await expect(newest(page).getByTestId("stopped")).toBeVisible();
  await expect(newest(page).getByTestId("evidence-button")).toHaveCount(0);
  // a reload shows the first screen: the stopped question was never kept
  await page.reload();
  await expect(page.getByTestId("turn")).toHaveCount(0);
});
