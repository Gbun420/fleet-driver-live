import { test, expect } from '@playwright/test';

test('Owner PIN grants admin master access', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Master Access PIN').fill('489586M');
  await page.getByRole('button', { name: 'Enter Cockpit' }).click();

  // Should redirect to the dashboard after successful login.
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
  await expect(page.getByText('Best Zone Now')).toBeVisible({ timeout: 15000 });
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
