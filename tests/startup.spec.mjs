import { expect, test } from '@playwright/test';

async function holdRequest(page, pattern) {
  const gate = Promise.withResolvers();
  await page.route(pattern, async route => {
    await gate.promise;
    await route.continue();
  });
  return gate.resolve;
}

test('shows startup status and honors an early skip without losing the selected event', async ({ page }) => {
  const release = await holdRequest(page, '**/src/main.mjs');
  try {
    await page.goto('/#kartarpur-corridor', { waitUntil: 'commit' });
    await expect(page.locator('#atlas-startup')).toBeVisible();
    await expect(page.locator('#browse')).toBeHidden();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to chronology' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#kartarpur-corridor$/);
  } finally {
    release();
  }
  await expect(page.locator('#atlas-startup')).toBeHidden();
  await expect(page.locator('#event-title')).toHaveText('The Kartarpur Corridor opens');
  await expect(page.getByRole('region', { name: 'Historical timeline' })).toBeFocused();
});

test('keeps search open and applies zoom when the map finishes starting', async ({ page }) => {
  const release = await holdRequest(page, '**/assets/maplibre/maplibre-gl-worker.mjs');
  const map = page.locator('.atlas-maplibre');
  const search = page.getByRole('dialog', { name: 'Explore events' });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#atlas-startup')).toBeHidden();
    await expect(map).not.toHaveAttribute('data-ready', 'true');
    const compact = page.getByRole('button', { name: 'Map controls', exact: true });
    if (await compact.isVisible()) await compact.click();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await page.getByRole('button', { name: 'Search events', exact: true }).click();
    await expect(search).toBeVisible();
  } finally {
    release();
  }
  await expect(map).toHaveAttribute('data-ready', 'true');
  await expect(map).toHaveAttribute('data-mode', 'custom');
  await expect.poll(async () => Number((await map.getAttribute('data-camera'))?.split(' ').at(-1))).toBeGreaterThan(3.9);
  await expect(search.getByRole('searchbox')).toBeFocused();
  await expect(page.locator('#river-opening')).toBeHidden();
});

test('keeps keyboard focus when the map becomes ready', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'One keyboard viewport exercises the startup focus transition');
  const release = await holdRequest(page, '**/assets/maplibre/maplibre-gl-worker.mjs');
  const search = page.getByRole('button', { name: 'Search events', exact: true });
  const map = page.locator('.atlas-maplibre');
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(search).toBeVisible();
    await expect(map).not.toHaveAttribute('data-ready', 'true');
    await search.focus();
    await expect(search).toBeFocused();
  } finally {
    release();
  }
  await expect(map).toHaveAttribute('data-ready', 'true');
  await expect(search).toBeFocused();
  await expect(page.locator('#river-opening')).toBeHidden();
});

test('gives a recovery message if the entry module fails to load', async ({ page }) => {
  await page.route('**/src/main.mjs', route => route.abort());
  await page.goto('/');
  await expect(page.locator('#atlas-startup')).toHaveText(/could not load.*Reload/);
  await expect(page.locator('#browse')).toBeHidden();
});
