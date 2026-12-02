import { expect, test } from "@playwright/test";
import { loginViaUi } from "./helpers";

test.describe("Journey 3: Admin Analytics, ATS Pipeline & Audit Logs", () => {
  test("super admin views analytics KPIs, applications pipeline, and audit logs", async ({
    page,
  }) => {
    await loginViaUi(page, "admin@techsphere.dev", "SuperAdmin123!", "/admin");

    await expect(
      page.getByRole("heading", { name: /operations command center/i })
    ).toBeVisible();
    await expect(page.getByText(/unreviewed applications/i)).toBeVisible();
    await expect(page.getByText(/applicant review queue/i)).toBeVisible();

    await page.goto("/admin/applications");
    await expect(
      page.getByRole("heading", { name: /applicant pipeline/i })
    ).toBeVisible();

    await page.goto("/admin/audit-logs");
    await expect(page.getByRole("heading", { name: /audit logs/i })).toBeVisible();
  });
});
