import { test, expect } from "@playwright/test";
import { WRITTEN, mock, newest, panel, seed } from "./helpers";

/*
 * A finding of an independent review of the question page, as the failure it describes, with the specs' made-up
 * fixtures and mocked backend. The test is named after the finding's number in the review. No live backend, no window.
 */
// ------------------------------------------------------------------ 16. focus around Evidence at a phone's width
// Evidence stands in the thread's place there, under the bar, and is no dialog: Shift+Tab from its first control goes
// to the bar, which is in view, and never to a control of the thread behind it.
test("finding 16: with Evidence open on a phone, Shift+Tab from its first control lands on a visible one", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seed(page, [{ question: "A made-up question?", written: WRITTEN }]);
  await mock(page);
  await page.goto("/");
  await newest(page).getByTestId("evidence-button").click();
  await expect(panel(page)).toBeVisible();
  const first = await panel(page).evaluate((p) => {
    const sel = 'button:not([disabled]), [href], summary, input:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const el = [...p.querySelectorAll<HTMLElement>(sel)].find((e) => e.checkVisibility());
    el?.setAttribute("data-first", "1");
    el?.focus();
    return Boolean(el);
  });
  expect(first).toBe(true);
  await page.keyboard.press("Shift+Tab");
  const after = await page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    const box = a?.getBoundingClientRect();
    return {
      where: a && document.querySelector("header.masthead")?.contains(a) ? "bar" : a && document.getElementById("evidence-panel")?.contains(a) ? "panel" : "elsewhere",
      visible: Boolean(a?.checkVisibility()) && Boolean(box && box.width > 0 && box.bottom > 0 && box.top < window.innerHeight),
      covered: Boolean(a && document.querySelector(".conv")?.contains(a)),
      same: a?.getAttribute("data-first") === "1",
    };
  });
  expect(after).toEqual({ where: "bar", visible: true, covered: false, same: false });
});
