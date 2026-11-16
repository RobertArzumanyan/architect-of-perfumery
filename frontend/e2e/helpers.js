import { expect } from '@playwright/test';

/** Collects console errors, uncaught exceptions and failed API calls for a page. */
export function watchErrors(page) {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  return errors;
}

export async function register(page, email, password = 'CustomerPass1!') {
  await page.goto('/register');
  await page.getByLabel('First name').fill('Ani');
  await page.getByLabel('Last name').fill('Petrosyan');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/\/account$/);
}

export async function login(page, email, password) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.locator('form button[type=submit]').click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Adds the n-th shop product to the cart and waits until the server confirms it. */
export async function addFromShop(page, n = 0) {
  await page.goto('/shop');
  const done = page.waitForResponse((r) => r.url().includes('/api/v1/cart') && r.request().method() === 'POST' && r.ok());
  await page.getByRole('button', { name: 'Add', exact: true }).nth(n).click();
  await done;
}

export async function fillCheckout(page) {
  await page.goto('/checkout');
  await page.getByLabel('Phone number').fill('+37491000000');
  if (await page.getByLabel('Address').count()) await page.getByLabel('Address').fill('Abovyan 1');
  if (await page.getByLabel('City').count()) await page.getByLabel('City').fill('Yerevan');
}

export const uniqueEmail = (tag) => `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@e2e.test`;
