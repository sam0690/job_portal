import { expect, test } from "@playwright/test";
import { loginViaUi } from "./helpers";

test.describe("Journey 4: Free Course Enrollment & Learning Progress", () => {
  test("candidate browses free course, enrolls if needed, and interacts with learning player", async ({
    page,
  }) => {
    await loginViaUi(page, "bibek.adhikari@example.com", "Candidate123!", "/dashboard");

    await page.goto("/courses/fastapi-postgresql-production");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const enrollBtn = page.getByRole("button", { name: /enroll/i }).first();
    const continueLink = page
      .getByRole("link", { name: /continue learning|start learning|go to course/i })
      .first();
    await expect(enrollBtn.or(continueLink)).toBeVisible();

    if (await enrollBtn.isVisible()) {
      await enrollBtn.click();
      await page.waitForURL(/\/dashboard\/courses\/.*\/learn/, { timeout: 25_000 });
    } else {
      await continueLink.click();
      await page.waitForURL(/\/dashboard\/courses\/.*\/learn/, { timeout: 25_000 });
    }

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});
