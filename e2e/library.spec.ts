import { expect, test } from "@playwright/test";

test("the content library needs a signed-in SLP", async ({ page }) => {
  await page.goto("/slp/library");
  await expect(page).toHaveURL(/\/auth\/login\?next=%2Fslp%2Flibrary$/);
});

test.describe("with Supabase", () => {
  test.skip(!process.env.E2E_SUPABASE, "Needs a running Supabase stack: set E2E_SUPABASE=1");

  test("F3: seeded content shows for all 4 stages, and a new item is pending approval", async ({
    page,
  }) => {
    const run = Date.now().toString(36);
    await page.goto("/auth/sign-up");
    await page.getByLabel("Full name").fill("E2E Library");
    await page.getByLabel("Email").fill(`e2e-lib-${run}@example.test`);
    await page.getByLabel("Password").fill("e2e-password-123");
    await page.getByLabel("PRC license number").fill("0012345");
    await page.getByRole("button", { name: "Create account" }).click();

    await page.getByRole("link", { name: "Content library" }).click();
    await page.getByRole("link", { name: "p as in pig" }).click();

    const expected = { 1: "p", 2: "pa", 3: "pig", 4: "Pick up the cup." } as const;
    for (const [stage, text] of Object.entries(expected)) {
      await page
        .getByRole("navigation", { name: "Stages" })
        .getByRole("link")
        .nth(Number(stage) - 1)
        .click();
      const row = page.getByRole("row").filter({ hasText: text }).first();
      await expect(row).toBeVisible();
      await expect(row.getByText("Ready")).toBeVisible();
    }

    await page.getByRole("link", { name: "Add item" }).click();
    await page.getByLabel("Text").fill(`pan${run}`);
    await page.getByLabel("Position of the target sound").selectOption("initial");
    await page.getByRole("button", { name: "Add item" }).click();
    await expect(page.getByText("Item added. Its clip is pending approval.")).toBeVisible();
    await expect(page.getByText("Clip pending approval")).toBeVisible();
  });
});
