import { expect, test } from "@playwright/test";

test.describe("Journey 1: Public Job SSR & JSON-LD SEO", () => {
  test("renders jobs list, supports search, includes JobPosting JSON-LD, and serves sitemap", async ({
    page,
    request,
  }) => {
    await page.goto("/jobs");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const searchInput = page.getByPlaceholder(/job title, skill, or company/i).first();
    await searchInput.fill("Python");
    await searchInput.press("Enter");
    await expect(page).toHaveURL(/q=Python/i);

    const jobLink = page
      .locator('a[href^="/jobs/"]')
      .filter({ hasText: /python/i })
      .first();
    await expect(jobLink).toBeVisible();
    await Promise.all([
      page.waitForURL(/\/jobs\/.+/, { timeout: 25_000 }),
      jobLink.click(),
    ]);

    const jsonLdHandle = page.locator('script[type="application/ld+json"]');
    await expect(jsonLdHandle.first()).toBeAttached();
    const jsonLdText = await jsonLdHandle.first().textContent();
    expect(jsonLdText).toBeTruthy();
    const parsed = JSON.parse(jsonLdText!);
    expect(parsed["@type"]).toBe("JobPosting");
    expect(parsed.title).toBeTruthy();

    const sitemapResp = await request.get("/sitemap.xml");
    expect(sitemapResp.status()).toBe(200);
    const sitemapXml = await sitemapResp.text();
    expect(sitemapXml).toContain("<urlset");
    expect(sitemapXml).toContain("/jobs/");
  });

  test("supports debounced live search without pressing Enter, clear button, and filters", async ({
    page,
  }) => {
    await page.goto("/jobs");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const searchInput = page.getByPlaceholder(/job title, skill, or company/i).first();

    // Typing without pressing Enter should update URL after ~350ms debounce
    await searchInput.fill("Python");
    await expect(page).toHaveURL(/q=Python/i);

    // Clear button should appear and clear both input and URL param
    const clearBtn = page.getByRole("button", { name: "Clear search" });
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();
    await expect(searchInput).toHaveValue("");
    await expect(page).not.toHaveURL(/q=/);

    // Selecting a filter then live-searching should preserve the filter
    const workModeSelect = page.getByLabel("Filter by work mode");
    await workModeSelect.selectOption("REMOTE");
    await expect(page).toHaveURL(/work_mode=REMOTE/);

    await searchInput.fill("Engineer");
    await expect(page).toHaveURL(/work_mode=REMOTE/);
    await expect(page).toHaveURL(/q=Engineer/i);
  });
});
