import { test, expect } from '@playwright/test';
import { login, watchErrors } from './helpers';

const EMAIL = process.env.E2E_ADMIN_EMAIL;
const PASSWORD = process.env.E2E_ADMIN_PASSWORD;
const PAGES = ['', 'analytics', 'orders', 'products', 'collections', 'categories', 'inventory', 'customers', 'scent-passports', 'gift-cards',
  'bookings-calendar', 'bookings', 'promo', 'content', 'homepage', 'users', 'notifications', 'settings', 'payments', 'delivery'];

test.describe('admin', () => {
  test.skip(!EMAIL || !PASSWORD, 'set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');
  test.skip(({ isMobile }) => isMobile, 'admin is desktop-only');
  test.beforeEach(async ({ page }) => { await login(page, EMAIL, PASSWORD); });

  test('every admin screen loads', async ({ page }) => {
    const errors = watchErrors(page);
    for (const p of PAGES) {
      await page.goto(`/admin/${p}`);
      await page.waitForLoadState('networkidle');
      await expect(page.getByText('ADMIN').first()).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('Christmas Mode switch changes the storefront theme and back', async ({ page, context }) => {
    await page.goto('/admin');
    const toggle = page.getByLabel(/Christmas Mode/i).first();
    const before = await toggle.isChecked();
    await toggle.click({ force: true });
    await expect(toggle).toBeChecked({ checked: !before });
    const shop = await context.newPage();
    await shop.goto('/');
    await expect(shop.locator('html')).toHaveAttribute('data-theme', before ? 'regular' : 'christmas');
    await shop.close();
    await toggle.click({ force: true });
    await expect(toggle).toBeChecked({ checked: before });
  });
});
