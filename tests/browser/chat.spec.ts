import { test, expect } from '@playwright/test';

test('home, a dated recall, and the original context', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Follow your curiosity/ })).toBeVisible();
  await expect(page.getByText('Recorded demo', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Pick up an earlier thread/ }).click();
  await expect(page.getByRole('button', { name: 'Stop answer' })).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'Threadline answer' })).toContainText(
    '3 November 2026',
  );
  await page.getByText('Earlier context', { exact: true }).click();
  await expect(page.getByText('You asked', { exact: true })).toBeVisible();
  await expect(page.locator('.memory-item').first()).toContainText('Supabase and Neon');
  await page.screenshot({ path: 'test-results/recall.png', fullPage: true });
});

test('a comparison exposes sources and makes uncertainty explicit', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Find out what changed/ }).click();
  await expect(page.getByRole('button', { name: 'Stop answer' })).toHaveCount(0);
  await expect(page.locator('.prose')).toContainText('isn’t enough evidence');
  await page.getByRole('button', { name: 'Source 1: Attio · Pricing', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Behind the citation' })).toBeVisible();
  await expect(page.getByText('Not verified', { exact: true })).toBeVisible();
  await expect(page.locator('.source-detail pre')).toContainText('synthetic evidence');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('keyboard compose, stop, navigation, delete, and setup are functional', async ({
  page,
}, info) => {
  await page.goto('/');
  await page
    .getByRole('textbox', { name: 'Your question' })
    .fill('What should I look for in a web-search agent?');
  await page.getByRole('textbox', { name: 'Your question' }).press('Enter');
  await page.getByRole('button', { name: 'Stop answer' }).click();
  await expect(page.getByText('This answer was interrupted.', { exact: false })).toBeVisible();
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'New thread', exact: false }).click();
  await expect(page.getByRole('heading', { name: /Follow your curiosity/ })).toBeVisible();
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Delete Finding the right CRM', exact: true }).click();
  await page.getByRole('button', { name: 'Delete thread', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Delete Finding the right CRM', exact: true }),
  ).toHaveCount(0);
  if (info.project.name === 'mobile')
    await page.getByRole('button', { name: 'Close navigation' }).click();
  await page.getByRole('button', { name: 'Setup', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('.env.local');
});

test('the layout fits the viewport and live mode is not impersonated', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(
    page.getByText('Synthetic history. Recorded answers. No live API calls.', { exact: false }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({
    path: `test-results/home-${test.info().project.name}.png`,
    fullPage: true,
  });
  expect(errors).toEqual([]);
  const response = await page.request.post('/api/chat', { data: { text: 'hello' } });
  expect(response.status()).toBe(503);
});
