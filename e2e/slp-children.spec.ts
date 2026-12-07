import { expect, test, type Page } from "@playwright/test";

/**
 * Full F1 + F2 flow against a real Supabase stack (local `npm run db:start` or
 * hosted, configured in .env.local with email confirmation off).
 * Run with: E2E_SUPABASE=1 npm run test:e2e
 */
test.skip(!process.env.E2E_SUPABASE, "Needs a running Supabase stack: set E2E_SUPABASE=1");
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36);
const password = "e2e-password-123";

async function signUp(page: Page, who: string) {
  await page.goto("/auth/sign-up");
  await page.getByLabel("Full name").fill(`E2E ${who}`);
  await page.getByLabel("Email").fill(`e2e-${who}-${run}@example.test`);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("PRC license number").fill("0012345");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/slp\/children$/);
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);
}

let aliasA = "";

test("F1: an SLP can register, sign out and sign in again", async ({ page }) => {
  await signUp(page, "a");
  await expect(page.getByText("E2E a")).toBeVisible();
  await signOut(page);

  await page.getByLabel("Email").fill(`e2e-a-${run}@example.test`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/slp\/children$/);
});

test("F2: a child cannot be created without both checkboxes; the list shows alias codes", async ({
  page,
}) => {
  await page.goto("/auth/login");
  await page.getByLabel("Email").fill(`e2e-a-${run}@example.test`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await page.getByRole("link", { name: "Add child" }).click();
  aliasA = await page.getByLabel("Alias code").inputValue();
  expect(aliasA).toMatch(/^C-\d{4,}$/);
  await page.getByLabel("Age (years)").selectOption("5");
  await page.getByLabel("Parent/guardian consent on file").check();
  await page.getByRole("button", { name: "Create profile" }).click();
  await expect(
    page.getByText("Confirm that the child meets the inclusion criteria."),
  ).toBeVisible();

  await page.getByLabel(/Child meets the inclusion criteria/).check();
  await page.getByLabel("Parent/guardian consent on file").check();
  await page.getByRole("button", { name: "Create profile" }).click();
  await expect(page.getByText("Child profile created.")).toBeVisible();

  await page.getByRole("link", { name: "← Children" }).click();
  await expect(page.getByRole("link", { name: aliasA })).toBeVisible();
});

test("F1/F9: another SLP cannot see the first SLP's child", async ({ page }) => {
  await signUp(page, "b");
  await expect(page.getByText("No children yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: aliasA })).toHaveCount(0);
});

test("F2: archiving moves a child to the archived list", async ({ page }) => {
  await page.goto("/auth/login");
  await page.getByLabel("Email").fill(`e2e-a-${run}@example.test`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await page.getByRole("link", { name: aliasA }).click();
  await page.getByRole("button", { name: "Archive child" }).click();
  await expect(page).toHaveURL(/\/slp\/children$/);
  await expect(page.getByRole("link", { name: aliasA })).toHaveCount(0);
  await page.getByRole("link", { name: "Archived" }).click();
  await expect(page.getByRole("link", { name: aliasA })).toBeVisible();
});
