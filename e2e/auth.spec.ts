import { expect, test } from "@playwright/test";

/**
 * Auth pages and route protection. These run without a database: validation
 * happens before any Supabase call, and the proxy redirect only needs config.
 */

test("signed-out visitors are sent from the SLP area to sign in, keeping the target", async ({
  page,
}) => {
  await page.goto("/slp/children?show=archived");
  await expect(page).toHaveURL(/\/auth\/login\?next=%2Fslp%2Fchildren%3Fshow%3Darchived$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("sign-up shows field errors for missing and invalid input", async ({ page }) => {
  await page.goto("/auth/sign-up");
  await page.getByLabel("Email").fill("not-an-email");
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByText("Enter your full name.")).toBeVisible();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
  await expect(page.getByText("Enter your PRC license number.")).toBeVisible();
  // What the user typed is kept, except the password.
  await expect(page.getByLabel("Email")).toHaveValue("not-an-email");
  await expect(page.getByLabel("Password")).toHaveValue("");
});

test("login validates before contacting the server", async ({ page }) => {
  await page.goto("/auth/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Enter your email address.")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();
});

test("an expired email link explains what happened", async ({ page }) => {
  await page.goto("/auth/login?error=link");
  await expect(page.getByRole("alert").filter({ hasText: /invalid or has expired/ })).toBeVisible();
});

test("auth pages link to each other", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await page.getByRole("link", { name: "Create an SLP account" }).click();
  await expect(page.getByRole("heading", { name: "Create an SLP account" })).toBeVisible();
});
