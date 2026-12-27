import { expect, test } from '@playwright/test';

test('home and share route render at mobile width', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /pass on a coupon/i })).toBeVisible();

  await page.goto('/share');
  await expect(page.getByRole('heading', { name: /pass on a coupon/i })).toBeVisible();
});

test('public information pages render without signing in', async ({ page }) => {
  await page.goto('/how-it-works');
  await expect(page.getByRole('heading', { name: /how couponloop works/i })).toBeVisible();
  await page.goto('/faq');
  await expect(page.getByRole('heading', { name: /frequently asked questions/i })).toBeVisible();
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: /privacy policy/i })).toBeVisible();
  await page.goto('/terms');
  await expect(page.getByRole('heading', { name: /terms of use/i })).toBeVisible();
  await page.goto('/contact');
  await expect(page.getByRole('heading', { name: /contact/i })).toBeVisible();
});

test('404 route renders a friendly page', async ({ page }) => {
  await page.goto('/not-a-real-page');
  await expect(page.getByText('404')).toBeVisible();
  await expect(page.getByRole('link', { name: /go to the coupon bazaar/i })).toBeVisible();
});
