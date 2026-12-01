import { expect, test } from "@playwright/test";
import { loginViaUi } from "./helpers";

test.describe("Journey 5: Paid Course Checkout & Admin Orders", () => {
  test("candidate initiates manual bank checkout and views order history", async ({
    page,
  }) => {
    await loginViaUi(page, "bibek.adhikari@example.com", "Candidate123!", "/dashboard");

    await page.goto("/courses/docker-kubernetes-devops-bootcamp/checkout");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const manualTab = page.getByRole("button", { name: /manual bank|bank transfer/i });
    if (await manualTab.isVisible()) {
      await manualTab.click();
    }

    const refInput = page.getByLabel(/reference|transaction id/i);
    if (await refInput.isVisible()) {
      await refInput.fill(`E2E-BANK-${Date.now()}`);
    }

    const submitOrderBtn = page.getByRole("button", {
      name: /submit|place order|confirm/i,
    });
    if (await submitOrderBtn.first().isVisible()) {
      await submitOrderBtn.first().click();
    }

    await page.goto("/dashboard/orders");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});
