import { expect, test } from '@playwright/test';

test('keeps first-visit keyboard focus on the opening controls', async ({ page }) => {
  await page.goto('/');
  const opening = page.getByRole('button', { name: 'Continue to atlas' });
  await expect(opening).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to chronology' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(opening).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Read the story' })).toBeFocused();
  await expect(page.locator('.atlas-map-surface')).toHaveAttribute('tabindex', '0');
});

test('keeps Guide section and linked dialog focus with the toolbar launcher', async ({ page }, info) => {
  test.skip(!['desktop', 'tablet'].includes(info.project.name), 'These viewports use the toolbar Guide launcher');
  await page.goto('/#kartarpur-corridor');
  await expect(page.locator('.atlas-maplibre[data-ready=true]')).toBeVisible();
  const launcher = page.getByRole('button', { name: 'Guide', exact: true });
  const guide = page.getByRole('dialog', { name: 'History guide' });
  await launcher.press('Enter');
  await expect(guide).toBeVisible();
  await expect(launcher).toHaveAttribute('aria-expanded', 'true');
  const journeys = guide.getByRole('button', { name: 'Journeys', exact: true });
  await journeys.press('Enter');
  await expect(journeys).toBeFocused();
  await expect(guide.getByRole('heading', { name: 'Journeys across Panjab' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(guide.getByRole('button', { name: 'Maps', exact: true })).toBeFocused();

  await page.evaluate(() => {
    const closed = [];
    for (const id of ['event-index', 'story']) {
      document.getElementById(id).addEventListener('close', () => closed.push(id));
    }
    window.closedUsabilityDialogs = closed;
  });
  const origins = guide.getByRole('button', { name: 'From camps to river cities', exact: true });
  await guide.getByRole('button', { name: 'Chapters', exact: true }).press('Enter');
  await origins.press('Enter');
  await guide.getByRole('button', { name: 'Browse this era', exact: true }).press('Enter');
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.closedUsabilityDialogs)).toEqual(['event-index']);
  await expect(launcher).toBeFocused();
  await expect(launcher).toHaveAttribute('aria-expanded', 'false');

  await launcher.press('Enter');
  await origins.press('Enter');
  await guide.getByRole('button', { name: /^Read / }).first().press('Enter');
  await expect(page.locator('#story-title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.closedUsabilityDialogs)).toEqual(['event-index', 'story']);
  await expect(launcher).toBeFocused();
});
