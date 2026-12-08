import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Accessibility pass (PRD section 9): automated WCAG 2.1 A and AA checks
 * (contrast, names, labels, landmarks) with axe-core on every page, and the
 * 64 px touch targets on the child view (section 3).
 */

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    violations.map(
      (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
    ),
  ).toEqual([]);
}

const PUBLIC_PAGES = [
  "/",
  "/auth/login",
  "/auth/sign-up",
  "/auth/forgot-password",
  "/child",
  "/child/K7MP2Q",
];

for (const path of PUBLIC_PAGES) {
  test(`${path} passes the WCAG 2.1 AA checks`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await expectAccessible(page);
  });
}

test("form errors stay accessible on the sign-up page", async ({ page }) => {
  await page.goto("/auth/sign-up");
  await page.getByRole("button", { name: /sign up|create account/i }).click();
  await expect(page.locator("[aria-invalid=true]").first()).toBeVisible();
  await expectAccessible(page);
});

test("the child pairing screen has large touch targets", async ({ page }) => {
  await page.goto("/child");
  for (const target of [page.getByRole("button", { name: "Join" }), page.getByRole("textbox")]) {
    const box = await target.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(64);
  }
});

test("keyboard users can skip to the main content", async ({ page }) => {
  await page.goto("/auth/login");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await skip.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
});

test.describe("SLP pages (demo data)", () => {
  test.skip(!process.env.E2E_SUPABASE, "Needs a running Supabase stack: set E2E_SUPABASE=1");

  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "slp-desktop", "The SLP view is laptop-first");
    await page.goto("/auth/login");
    await page.getByLabel("Email").fill("demo-slp@example.test");
    await page.getByLabel("Password").fill("demo-password-123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/slp/);
  });

  for (const path of [
    "/slp/children",
    "/slp/children/new",
    "/slp/sessions",
    "/slp/sessions/new",
    "/slp/library",
    "/slp/library/review",
    "/slp/research",
  ]) {
    test(`${path} passes the WCAG 2.1 AA checks`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expectAccessible(page);
    });
  }

  test("a child's page and progress chart pass the WCAG 2.1 AA checks", async ({ page }) => {
    await page.goto("/slp/children");
    await page.getByRole("link", { name: "C-9001" }).click();
    await expectAccessible(page);
    await page.getByRole("link", { name: "Progress" }).click();
    await expect(page.getByTestId("prediction")).toBeVisible({ timeout: 20_000 });
    await expectAccessible(page);
  });

  test("a sound's content page passes the WCAG 2.1 AA checks", async ({ page }) => {
    await page.goto("/slp/library");
    await page.getByRole("link", { name: /\/p\// }).first().click();
    await page.waitForLoadState("networkidle");
    await expectAccessible(page);
  });
});
