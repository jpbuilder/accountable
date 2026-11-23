import { expect, test } from '../fixtures';

test('the app and the API start', async ({ page, request }) => {
  const health = await request.get('/api/health');
  expect(health.ok()).toBe(true);
  expect(await health.text()).toBe('ok');

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
