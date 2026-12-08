import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * F9 export on the demo seed: the research page shows the evaluation numbers
 * and the download is a ZIP of CSV files with no alias codes.
 * Needs a running Supabase stack reset with the demo seed: E2E_SUPABASE=1 npm run test:e2e
 */
test.skip(!process.env.E2E_SUPABASE, "Needs a running Supabase stack: set E2E_SUPABASE=1");

test("the demo SLP downloads an anonymised export", async ({ page }) => {
  await page.goto("/auth/login");
  await page.getByLabel("Email").fill("demo-slp@example.test");
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/slp/);

  await page.getByRole("link", { name: "Research data" }).click();
  await expect(page.getByTestId("event-trial_rated")).not.toHaveText("0", { timeout: 20_000 });

  const download = page.waitForEvent("download");
  await page.getByTestId("research-export").click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^research-export-\d{4}-\d{2}-\d{2}\.zip$/);

  // Entries are stored uncompressed, so the CSV text can be checked in the raw bytes.
  const bytes = readFileSync(await file.path());
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  const text = bytes.toString("utf8");
  for (const name of ["participants.csv", "sessions.csv", "trials.csv", "predictions.csv"]) {
    expect(text).toContain(name);
  }
  expect(text).not.toMatch(/C-9\d{3}/);
  expect(text).toMatch(/P-[0-9a-f]{8}/);
});
