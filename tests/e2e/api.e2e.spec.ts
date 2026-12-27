import { test, expect } from '@playwright/test';

test('/api/health/sources returns 200 with source labels', async ({ request }) => {
  const res = await request.get('/api/health/sources');
  expect(res.status()).toBe(200);
  const body = await res.json();
  const labels = body.sources.map((s: { label: string }) => s.label);
  expect(labels).toContain('Valletta Cruise Port Arrivals');
  expect(labels.some((l: string) => l.includes('Open-Meteo'))).toBe(true);
  expect(labels.some((l: string) => l.includes('Traffic'))).toBe(true);
  expect(labels.some((l: string) => l.includes('Airport'))).toBe(true);
});
