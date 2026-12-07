import { expect, test } from "@playwright/test";

/**
 * F8 done-when on the demo seed (supabase/seed-demo.sql): a trend after 3
 * sessions, a plateau flag on the seeded plateau data, the method shown.
 * Needs a running Supabase stack reset with the demo seed: E2E_SUPABASE=1 npm run test:e2e
 */
test.skip(!process.env.E2E_SUPABASE, "Needs a running Supabase stack: set E2E_SUPABASE=1");

test.beforeEach(async ({ page }) => {
  await page.goto("/auth/login");
  await page.getByLabel("Email").fill("demo-slp@example.test");
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/slp/);
});

async function openProgress(page: import("@playwright/test").Page, alias: string) {
  await page.goto("/slp/children");
  await page.getByRole("link", { name: alias }).click();
  await page.getByRole("link", { name: "Progress" }).click();
}

test("the seeded plateau is flagged, with the method and the decision-support label", async ({
  page,
}) => {
  await openProgress(page, "C-9001");
  const prediction = page.getByTestId("prediction");
  await expect(prediction).toBeVisible({ timeout: 20_000 });
  await expect(prediction).toContainText("Decision support. The SLP decides.");
  await expect(page.getByTestId("plateau-flag")).toBeVisible();
  await expect(page.getByTestId("prediction-method")).toHaveText(
    /Trend \(linear regression\)|ML \(random forest\)/,
  );
});

test("a trend shows after 3 sessions", async ({ page }) => {
  await openProgress(page, "C-9002");
  await expect(page.getByTestId("trend-direction")).toContainText("Improving", {
    timeout: 20_000,
  });
  await expect(page.getByTestId("plateau-flag")).toHaveCount(0);
});
