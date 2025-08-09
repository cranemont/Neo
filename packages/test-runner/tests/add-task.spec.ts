import { test, expect } from '@playwright/test';

test("Add a task to the list", async ({ page }) => {
  await page.goto("/");

  await page.fill("#task", "Review the release notes");

  await page.click("button[type='submit']");
  await expect(page.locator("li:text-is('Review the release notes')")).toHaveCount(1);
});
