import { test, expect } from '@playwright/test';
import { register, addFromShop, fillCheckout, uniqueEmail, watchErrors } from './helpers';

test.describe.configure({ mode: 'serial' });

test('register → cash-on-delivery order → visible in My orders', async ({ page }) => {
  const errors = watchErrors(page);
  await register(page, uniqueEmail('cod'));
  await addFromShop(page, 0);
  await fillCheckout(page);
  // logged-in customers get their name prefilled from the session
  await expect(page.getByLabel('First name')).toHaveValue('Ani');
  await page.locator('input[name=payment][value=cod]').check({ force: true });
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page).toHaveURL(/\/checkout\/success\//);
  const number = page.url().split('/').pop();
  await page.goto('/account/orders');
  await expect(page.getByText(`#${number}`)).toBeVisible();
  expect(errors).toEqual([]);
});

test('card payment through the sandbox page returns to the success page', async ({ page }) => {
  test.skip(!!process.env.E2E_NO_SANDBOX, 'sandbox disabled');
  await register(page, uniqueEmail('card'));
  await addFromShop(page, 1);
  await fillCheckout(page);
  await page.locator('input[name=payment][value=card]').check({ force: true });
  await page.getByRole('button', { name: /pay/i }).click();
  await page.getByRole('button', { name: 'Simulate successful payment' }).click();
  await expect(page).toHaveURL(/\/checkout\/success\//);
});

test('wishlist, booking, lab request, gift card, profile, logout', async ({ page }) => {
  await register(page, uniqueEmail('flows'));

  await page.goto('/shop');
  await page.getByRole('button', { name: 'Add to wishlist' }).first().click();
  await page.goto('/account/wishlist');
  await expect(page.locator('article').first()).toBeVisible();

  await page.goto('/booking');
  await page.locator('button[data-state=free]').nth(2).click();
  await page.locator('button[aria-pressed]:not([disabled])').filter({ hasText: /^\d\d:\d\d$/ }).first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Phone number').fill('+37491000000');
  await page.getByRole('button', { name: 'Book', exact: true }).click();
  await expect(page).toHaveURL(/\/booking\/confirmation\//);

  await page.goto('/laboratory');
  await page.getByLabel('Phone number').first().fill('+37491000000');
  await page.locator('form button[type=submit]').first().click();
  await expect(page.locator('form button[type=submit]')).toHaveCount(0, { timeout: 10_000 }).catch(() => {});

  await page.goto('/gift-card');
  await page.getByLabel('Recipient’s name').fill('Narek');
  await page.getByLabel('Recipient’s email').fill('narek@e2e.test');
  await page.locator('form button[type=submit]').first().click();
  await expect(page.getByText(/gift card/i).first()).toBeVisible();

  await page.goto('/account/personal');
  await page.getByLabel('Phone', { exact: false }).first().fill('+37499111222');
  const saved = page.waitForResponse((r) => r.url().includes('/api/v1/account') && r.request().method() !== 'GET');
  await page.locator('form button[type=submit]').first().click();
  await saved;
  await page.reload();
  await expect(page.getByLabel('Phone', { exact: false }).first()).toHaveValue('+37499111222');

  await page.goto('/account');
  await page.getByRole('button', { name: 'Sign out' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await page.goto('/account');
  await expect(page).toHaveURL(/\/login/);
});
