import { test, expect } from "@playwright/test";
import { STORED, mock, newest } from "./helpers";

/*
 * A finding of an independent review of the question page, as the failure it describes, with the specs' made-up
 * fixtures and mocked backend. The test is named after the finding's number in the review. No live backend, no window.
 */
// ------------------------------------------------------------------ 17. language marks
test("finding 17: in the Spanish interface, the English header line and an English example keep lang=en, and the foot is in Spanish", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("oxcart-lang", "es"));
  await mock(page, { stored: STORED });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.locator(".brand__sub")).toHaveAttribute("lang", "en");
  // the page's foot is written in the page's language, so it carries no mark; the research tools' English footer is not shown here
  await expect(page.getByTestId("site-foot")).toContainText("Cómo funciona");
  await expect(page.getByTestId("site-foot").locator("[lang]")).toHaveCount(0);
  await expect(page.locator("footer.site-foot")).toBeHidden();
  await page.getByRole("button", { name: "A stored example question?" }).click();
  await expect(newest(page).locator(".turn__text")).toHaveAttribute("lang", "en");
});
