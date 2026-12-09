import { defineConfig, devices } from "@playwright/test";

/*
 * Playwright config for the First Issue KG frontend.
 * Starts `next dev` on :3000 and runs smoke tests against it.
 * The backend (:8090) is NOT started here — backend-dependent assertions are
 * written to tolerate a down backend (the UI must degrade gracefully).
 */
// OXCART_TEST_PORT: another port for the site under test, when 3000 is taken on the machine.
const port = Number(process.env.OXCART_TEST_PORT || 3000);
const site = `http://localhost:${port}`;
// The figures host the browser tests route (tests-e2e/helpers.ts). A dev server started here takes it
// from this; a built site (CI) must be built with the same value.
process.env.NEXT_PUBLIC_FIGURES_BASE ??= "https://figures.invalid";
// The web part is asked for (lib/web.ts): the browser tests mock its route. A build with it off is tested by
// building and running the tests with NEXT_PUBLIC_WEB set to an empty value (tests-e2e/web.spec.ts says which run).
process.env.NEXT_PUBLIC_WEB ??= "1";
// The deep mode is offered (lib/ask.ts, DEEP): the choice of mode is on the page the browser tests open. A build
// without it is tested by building and running the tests with NEXT_PUBLIC_DEEP empty (tests-e2e/deep.spec.ts).
process.env.NEXT_PUBLIC_DEEP ??= "1";
// The marks on an answer are offered (lib/feedback.ts): the browser tests mock the route they are sent to. A build
// without them is tested by building and running the tests with NEXT_PUBLIC_FEEDBACK empty (tests-e2e/feedback.spec.ts).
process.env.NEXT_PUBLIC_FEEDBACK ??= "1";

export default defineConfig({
  testDir: "./tests-e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["html", { open: "never" }], ["list"]],
  use: {
    baseURL: site,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    // Playwright's WebKit, only when asked for (OXCART_TEST_WEBKIT=1) and only for the pictures found by
    // description, which the page places itself: where they stand must not depend on the browser. CI installs
    // and runs Chromium alone. The browser has to be installed first: npx playwright install webkit
    ...(process.env.OXCART_TEST_WEBKIT ? [{ name: "webkit", use: { ...devices["Desktop Safari"] }, testMatch: /described\.spec\.ts/ }] : []),
  ],
  webServer: {
    // In CI the tests run against the site that was just built: the dev server fetches the
    // fonts from Google as it starts, and a slow answer there made it miss its start timeout.
    command: `npx next ${process.env.CI ? "start" : "dev"} -H 127.0.0.1 -p ${port}`,
    url: site,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
