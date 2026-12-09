import { expect, test } from '@playwright/test';

const taxila = '/#xuanzang-taxila';

async function openBorderControl(page) {
  const compactTools = page.getByRole('button', { name: 'Map controls', exact: true });
  if (await compactTools.isVisible()) await compactTools.click();
  await page.getByRole('button', { name: 'Reset map view' }).click();
  await page.locator('#layers summary').click();
  return page.getByRole('checkbox', { name: 'Present-day India–Pakistan border' });
}

test('toggles the present-day border over an ancient MapLibre scene', async ({ page }) => {
  await page.route('**/src/maplibre-atlas.mjs', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      "view.dataset.renderer = 'maplibre';",
      'globalThis.__borderMap = map;',
    );
    await route.fulfill({ response, body });
  });
  await page.goto(taxila);
  await expect(page.locator('.atlas-maplibre[data-ready=true]')).toBeVisible();
  const border = await openBorderControl(page);
  const renderedBorders = () => page.evaluate(() => globalThis.__borderMap.queryRenderedFeatures({ layers: ['borders'] }).length);
  await expect(border).not.toBeChecked();
  await expect.poll(renderedBorders).toBe(0);
  await border.check();
  await expect.poll(renderedBorders).toBeGreaterThan(0);
  await page.getByRole('checkbox', { name: 'Historical territories' }).uncheck();
  await expect.poll(renderedBorders).toBeGreaterThan(0);
  await border.uncheck();
  await expect.poll(renderedBorders).toBe(0);
  await expect(page.locator('#event-title')).toHaveText('Xuanzang visits Taxila');

  await page.goto('/#partition-punjab');
  const award = () => page.evaluate(() => globalThis.__borderMap.queryRenderedFeatures({ layers: ['partition-award-line'] }).length);
  await expect.poll(award).toBeGreaterThan(0);
  await border.check();
  await expect.poll(renderedBorders).toBeGreaterThan(0);
  await border.uncheck();
  await expect.poll(renderedBorders).toBe(0);
  await expect.poll(award).toBeGreaterThan(0);
});

test('toggles the present-day border over an ancient SVG scene', async ({ page }) => {
  await page.route('**/assets/maplibre/maplibre-gl.mjs', route => route.fulfill({
    contentType: 'text/javascript',
    body: 'throw new Error("MapLibre unavailable in fallback test");',
  }));
  await page.goto(taxila);
  const map = page.locator('.atlas-map-svg');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const border = await openBorderControl(page);
  const line = map.locator('.atlas-boundary-line');
  await expect(border).not.toBeChecked();
  await expect(line).toBeHidden();
  await border.check();
  await expect(line).toBeVisible();
  expect(await line.evaluate(path => path.getTotalLength())).toBeGreaterThan(0);
  await border.uncheck();
  await expect(line).toBeHidden();
});
