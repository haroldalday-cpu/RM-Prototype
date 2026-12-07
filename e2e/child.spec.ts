import { expect, test } from "@playwright/test";

/** Child device pairing and waiting screen (PRD F5). No database needed. */

test("pairing: a typed code opens the child view", async ({ page }) => {
  await page.goto("/child");
  await page.getByLabel(/Enter the 6-character code/).fill("k7mp2q");
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page).toHaveURL(/\/child\/K7MP2Q$/);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});

test("pairing: an invalid code is explained to the adult", async ({ page }) => {
  await page.goto("/child");
  await page.getByLabel(/Enter the 6-character code/).fill("abc");
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByText(/Codes are 6 letters and digits/)).toBeVisible();

  await page.goto("/child/NOPE00");
  await expect(page.getByText("That pair code is not valid.")).toBeVisible();
});

test("the child view needs no login, has large targets and no text to read", async ({ page }) => {
  await page.goto("/child/K7MP2Q");
  await expect(page).toHaveURL(/\/child\/K7MP2Q$/);
  const start = page.getByRole("button", { name: "Start" });
  const box = await start.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(64);
  expect(box!.height).toBeGreaterThanOrEqual(64);
  expect((await page.locator("main").innerText()).trim()).toBe("");

  await start.click();
  await expect(page.getByTestId("waiting")).toBeVisible();
  expect((await page.locator("main").innerText()).trim()).toBe("");
});
