import { expect, test } from "@playwright/test";
import { loginViaUi } from "./helpers";

test.describe("Journey 2: Candidate Job Application", () => {
  test("candidate logs in, navigates to an open job, and checks applications dashboard", async ({
    page,
  }) => {
    await loginViaUi(page, "sita.karki@example.com", "Candidate123!", "/dashboard");

    await page.goto("/dashboard/applications");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.goto("/jobs/qa-automation-engineer-playwright");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const submitButton = page.getByRole("button", { name: /submit application/i });
    const appliedState = page
      .getByText(/already applied|application submitted|withdrawn/i)
      .first();
    await expect(submitButton.or(appliedState)).toBeVisible();

    if (await submitButton.isVisible()) {
      await submitButton.click();
      await expect(page.getByText(/submitted|applied/i).first()).toBeVisible();
    }
  });
});
