import { expect, test, type Page } from "@playwright/test";

/**
 * F5 + F6 done-when, two devices: the SLP runs 20 trials across 2 stages, the
 * child device follows, and the ratings are still there after a reload.
 * F7 done-when: ending the session drafts a labelled report that is approved
 * only when the SLP presses Approve.
 * Needs a running Supabase stack: E2E_SUPABASE=1 npm run test:e2e
 */
test.skip(!process.env.E2E_SUPABASE, "Needs a running Supabase stack: set E2E_SUPABASE=1");
test.setTimeout(120_000);

async function signUpAndAddChild(page: Page) {
  const run = Date.now().toString(36);
  await page.goto("/auth/sign-up");
  await page.getByLabel("Full name").fill("E2E Session");
  await page.getByLabel("Email").fill(`e2e-session-${run}@example.test`);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByLabel("PRC license number").fill("0012345");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("link", { name: "Add child" }).click();
  await page.getByLabel("Age (years)").selectOption("5");
  await page.getByLabel("Parent/guardian consent on file").check();
  await page.getByLabel(/Child meets the inclusion criteria/).check();
  await page.getByRole("button", { name: "Create profile" }).click();
  await expect(page.getByText("Child profile created.")).toBeVisible();
}

test("an SLP runs 20 trials across 2 stages with a paired child device", async ({ browser }) => {
  const slpContext = await browser.newContext();
  const slp = await slpContext.newPage();
  await signUpAndAddChild(slp);

  await slp.getByRole("link", { name: "Start session" }).click();
  await slp.getByLabel("Target sound").selectOption({ label: "/p/ p as in pig" });
  await slp.getByRole("button", { name: "Continue" }).click();
  await expect(slp.getByLabel("Starting stage")).toHaveValue("1");
  await slp.getByRole("button", { name: "Create session" }).click();

  const code = (await slp.getByTestId("pair-code").innerText()).trim();

  // Child device: separate context, no login.
  const childContext = await browser.newContext();
  const child = await childContext.newPage();
  await child.goto(`/child/${code}`);
  await child.getByRole("button", { name: "Start" }).click();
  await expect(child.getByTestId("waiting")).toBeVisible();
  await expect(slp.getByTestId("link-status")).toHaveText(/Child device connected/, {
    timeout: 10_000,
  });

  await slp.getByRole("button", { name: "Start session" }).click();
  await expect(child.getByTestId("mascot")).toBeVisible({ timeout: 1_000 + 2_000 });

  const rate = async (n: number) => {
    for (let i = 0; i < n; i++) {
      await slp.getByRole("button", { name: i % 4 === 3 ? "Distortion" : "Correct" }).click();
    }
  };

  await rate(10);
  await expect(slp.getByTestId("stage-trials")).toHaveText("10");
  await slp.getByRole("button", { name: "Reward" }).click();
  await expect(child.getByTestId("reward")).toBeVisible({ timeout: 2_000 });

  await slp.getByRole("button", { name: "Advance stage" }).click();
  await slp.getByRole("button", { name: "Yes, advance" }).click();
  await expect(slp.getByText(/Items at stage 2/)).toBeVisible();
  await rate(10);
  await expect(slp.getByTestId("session-trials")).toHaveText("20");

  // Ratings survive a reload.
  await slp.reload();
  await expect(slp.getByTestId("session-trials")).toHaveText("20");
  await expect(slp.getByTestId("stage-trials")).toHaveText("10");

  await slp.getByRole("button", { name: "End session" }).click();
  await slp.getByRole("button", { name: "Yes, end session" }).click();
  await expect(slp.getByTestId("summary-by-stage")).toBeVisible();
  await expect(child.getByTestId("ended")).toBeVisible({ timeout: 2_000 });

  // F7: ending drafts the report. It stays a draft until the SLP presses Approve.
  await expect(slp.getByTestId("draft-label")).toHaveText(
    "AI-generated draft, review before approving",
    { timeout: 60_000 },
  );
  const editor = slp.getByLabel("Report text");
  await expect(editor).toHaveValue(/Trials: 20/);
  await expect(editor).toHaveValue(/advanced from stage 1 to stage 2 by the SLP/);
  const text = await editor.inputValue();
  // Without LLM_API_KEY the summary is a note for the SLP to replace.
  await editor.fill(
    text.replace(/\nSummary\n[\s\S]*$/, "\nSummary\nThe child practised /p/ at two stages."),
  );
  await slp.getByRole("button", { name: "Save edits" }).click();
  await expect(slp.getByText("Edits saved.")).toBeVisible();
  await slp.reload();
  await expect(slp.getByTestId("draft-label")).toBeVisible();
  await slp.getByRole("button", { name: "Approve" }).click();
  await expect(slp.getByTestId("report-approved")).toContainText(
    "The child practised /p/ at two stages.",
  );
  await expect(slp.getByTestId("draft-label")).toHaveCount(0);

  // F7: export the approved report as PDF (the print view, rendered to a real PDF).
  await slp.getByTestId("report-export").click();
  await expect(slp.getByTestId("printable-report")).toContainText(
    "The child practised /p/ at two stages.",
  );
  await expect(slp.getByTestId("printable-report")).toContainText("Approved by");
  await slp.emulateMedia({ media: "print" });
  await expect(slp.getByRole("navigation", { name: "Main" })).toBeHidden();
  const pdf = await slp.pdf({ format: "A4" });
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

  await slpContext.close();
  await childContext.close();
});
