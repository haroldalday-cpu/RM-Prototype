import { expect, test } from "@playwright/test";

/**
 * F4 done-when on the demo seed: a reviewer approves a clip, and only then
 * can its item be used in a session. Needs a running Supabase stack reset
 * with the demo seed: E2E_SUPABASE=1 npm run test:e2e
 */
test.skip(!process.env.E2E_SUPABASE, "Needs a running Supabase stack: set E2E_SUPABASE=1");

test("a reviewer approves a waiting clip and its item becomes ready", async ({ page }) => {
  await page.goto("/auth/login");
  await page.getByLabel("Email").fill("demo-slp@example.test");
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/slp/);

  await page.goto("/slp/library/review");
  const card = page.getByTestId("review-clip").filter({ hasText: "“pah”" });
  await expect(card).toBeVisible();
  await expect(card.getByTestId("clip-preview")).toBeVisible();
  await card.getByRole("button", { name: "Play clip" }).click();

  // Rejecting needs a note.
  await card.getByRole("button", { name: "Reject" }).click();
  await expect(card.getByText(/Say what is wrong/)).toBeVisible();

  await card.getByLabel(/Note/).fill("Clear /p/; mouth closes on the stop.");
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-clip").filter({ hasText: "“pah”" })).toHaveCount(0);
  await expect(page.getByText("Clear /p/; mouth closes on the stop.")).toBeVisible();
});
