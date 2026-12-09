import { expect, test } from '@playwright/test';
import { defaultEventId } from '../src/data/chronology.mjs';
import { journeys } from '../src/data/history-guide.mjs';

const mapLink = '/#kartarpur-corridor';
const water = journeys.find(journey => journey.id === 'water');

async function openGuideFromMap(page, link = mapLink) {
  await page.goto(link);
  await expect(page.locator('.atlas-maplibre[data-ready=true]')).toBeVisible();
  if (link === '/') await page.getByRole('button', { name: 'Continue to atlas' }).click();
  const historyLength = await page.evaluate(() => window.history.length);
  const toolbar = page.getByRole('button', { name: 'Guide', exact: true });
  const launcher = await toolbar.isVisible() ? toolbar : page.getByRole('button', { name: 'Explore history' });
  await launcher.click();
  const guide = page.getByRole('dialog', { name: 'History guide' });
  await expect(guide).toBeVisible();
  return { guide, launcher, historyLength };
}

test('browser Back returns to the map and Forward restores the last Guide page', async ({ page }) => {
  const { guide, launcher, historyLength } = await openGuideFromMap(page, '/');
  await guide.getByRole('button', { name: 'Journeys', exact: true }).click();
  await guide.getByRole('button', { name: water.title, exact: true }).click();
  const waterHeading = guide.getByRole('heading', { name: water.title, exact: true });
  await expect(waterHeading).toBeVisible();
  expect(await page.evaluate(() => window.history.length)).toBe(historyLength + 1);

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(guide).toBeHidden();
  await expect(launcher).toBeFocused();

  await page.goForward();
  await expect(page).toHaveURL(/#history\/journeys\/water$/);
  await expect(waterHeading).toBeVisible();
  await guide.getByRole('button', { name: 'Close history guide' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(guide).toBeHidden();
  await expect(launcher).toBeFocused();
});

test('closing a direct Guide link stays in the atlas', async ({ page }) => {
  await page.goto('/#history/journeys/water');
  const guide = page.getByRole('dialog', { name: 'History guide' });
  await expect(guide.getByRole('heading', { name: water.title, exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(page).toHaveURL(new RegExp('#' + defaultEventId + '$'));
  await expect(page.locator('#event-title')).not.toBeEmpty();
});

test('browser Back closes an event index opened from the Guide', async ({ page }) => {
  const { guide } = await openGuideFromMap(page);
  await guide.getByRole('button', { name: 'Chapters', exact: true }).click();
  await guide.getByRole('button', { name: 'From camps to river cities', exact: true }).click();
  await guide.getByRole('button', { name: 'Browse this era', exact: true }).click();
  const index = page.getByRole('dialog', { name: 'Explore events' });
  await expect(index).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/#kartarpur-corridor$/);
  await expect(index).toBeHidden();
  await expect(guide).toBeHidden();
});
