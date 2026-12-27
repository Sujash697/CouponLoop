import { expect, test } from '@playwright/test';

test('home and share route render at mobile width', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /pass on a coupon/i })).toBeVisible();

  await page.goto('/share');
  await expect(page.getByRole('heading', { name: /pass on a coupon/i })).toBeVisible();
});

test('404 route renders a friendly page', async ({ page }) => {
  await page.goto('/not-a-real-page');
  await expect(page.getByText('404')).toBeVisible();
  await expect(page.getByRole('link', { name: /go to the coupon bazaar/i })).toBeVisible();
});
