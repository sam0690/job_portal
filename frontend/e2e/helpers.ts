import { expect, type Page } from "@playwright/test";

export async function loginViaUi(
  page: Page,
  email: string,
  password: string,
  expectedPathPrefix: string
): Promise<void> {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith(expectedPathPrefix), {
    timeout: 15_000,
  });
  await expect(page).not.toHaveURL(/\/login/);
}
