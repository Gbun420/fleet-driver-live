import { test, expect } from '@playwright/test';

test('Owner PIN grants admin master access', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Master Access PIN').fill('489586M');
  await page.getByRole('button', { name: 'Enter Cockpit' }).click();

  // Should redirect to the dashboard after successful login.
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
  await expect(page.getByText('Best Zone Now')).toBeVisible({ timeout: 15000 });
});

test('Malta map loads its attributed basemap', async ({ page }, testInfo) => {
  await page.goto('/login');
  await page.getByLabel('Master Access PIN').fill('489586M');
  const styleResponse = page.waitForResponse((response) => response.url().startsWith('https://tiles.openfreemap.org/styles/liberty'), { timeout: 20000 });
  const tileResponse = page.waitForResponse((response) => response.url().includes('tiles.openfreemap.org/planet/') && response.url().includes('.pbf'), { timeout: 20000 });
  await page.getByRole('button', { name: 'Enter Cockpit' }).click();
  expect((await styleResponse).status()).toBe(200);
  await expect(page.getByTestId('map-status')).toBeHidden({ timeout: 20000 });
  await page.locator('[aria-label="Map of Malta with driver and zone markers"]').scrollIntoViewIfNeeded();
  expect((await tileResponse).status()).toBe(200);
  await expect(page.getByText('Basemap:', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'OpenFreeMap' }).first()).toBeVisible();
  await page.locator('[aria-label="Map of Malta with driver and zone markers"]').screenshot({ path: testInfo.outputPath('map-connected.png') });
});

test('Map failure keeps zone list available with retry', async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/styles/liberty', (route) => route.abort());
  await page.goto('/login');
  await page.getByLabel('Master Access PIN').fill('489586M');
  await page.getByRole('button', { name: 'Enter Cockpit' }).click();
  await expect(page.getByText('Map tiles are unavailable. Zone recommendations remain in the list.')).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('button', { name: 'Retry map' })).toBeVisible();
  await expect(page.getByText('RANKED OPERATING ZONES', { exact: false })).toBeVisible();
});

test('Wrong owner PIN shows an error', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Master Access PIN').fill('000000');
  await page.getByRole('button', { name: 'Enter Cockpit' }).click();

  await expect(page.getByText('Invalid owner PIN')).toBeVisible({ timeout: 5000 });
});

test('Invite login with invalid code shows an error', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Invited Driver' }).click();
  await page.getByLabel('Driver Email').fill('test@example.com');
  await page.getByLabel('Invite Code').fill('XXXXXXXX-XXXX');
  await page.getByRole('button', { name: 'Enter Cockpit' }).click();

  await expect(page.getByText('Invalid, expired, or revoked invite credentials')).toBeVisible({ timeout: 5000 });
});
