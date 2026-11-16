import { test, expect } from '@playwright/test';
import { watchErrors } from './helpers';

const PAGES = ['/', '/shop', '/cart', '/checkout', '/maison-de-parfum', '/architect-of-perfumery', '/iaapf', '/arsenyan',
  '/policies/delivery', '/policies/privacy', '/laboratory', '/booking', '/gift-card', '/login', '/register', '/forgot-password'];

test.describe('every storefront page renders without errors and without horizontal overflow', () => {
  for (const prefix of ['', '/hy']) {
    for (const path of PAGES) {
      const url = prefix + (path === '/' && prefix ? '' : path);
      test(url || '/', async ({ page }) => {
        const errors = watchErrors(page);
        await page.goto(url || '/');
        await page.waitForLoadState('networkidle');
        await expect(page.locator('main, #main, [role=main]').first()).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, 'horizontal scroll').toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      });
    }
  }
});

test('unknown URL shows the 404 page', async ({ page }) => {
  await page.goto('/this-page-does-not-exist');
  await expect(page.getByText('Page not found').first()).toBeVisible();
});

test('shop search and collection filter narrow the list', async ({ page }) => {
  await page.goto('/shop');
  await expect(page.locator('article').first()).toBeVisible();
  const all = await page.locator('article').count();
  await page.getByPlaceholder('Search').first().fill('Perfume 03');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/q=Perfume/);
  await expect.poll(() => page.locator('article').count()).toBeLessThan(all);
});

test('product page opens from the shop', async ({ page }) => {
  await page.goto('/shop');
  await page.locator('article a').nth(1).click();
  await expect(page).toHaveURL(/\/product\//);
  await expect(page.locator('h1')).toBeVisible();
});
