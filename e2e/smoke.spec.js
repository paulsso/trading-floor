// @ts-check
import { test, expect } from '@playwright/test';

test('empty app shows the empty state and the disclaimer', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Search a company to begin')).toBeVisible();
  await expect(page.locator('footer')).toContainText('For educational purposes only. Not financial advice.');
});

test('no horizontal scroll', async ({ page }) => {
  await page.goto('/');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
