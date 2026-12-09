import { expect, test } from '@playwright/test';
import { territorySnapshot } from '../src/data/territories.mjs';

test('draws the sourced coverage and documented places for the three ancient scenes', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop');
  await page.route('**/src/maplibre-atlas.mjs', async route => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace("view.dataset.renderer = 'maplibre';", 'globalThis.__coverageMap = map;');
    expect(body).not.toBe(source);
    await route.fulfill({ response, body });
  });

  const scenes = [
    ['sirsukh', 85, ['kushan-empire', 'indo-parthians', 'indo-scythians'], ['kushan-sirsukh']],
    ['xuanzang-taxila', 631, ['turk-shahis', 'harsha-s-empire', 'western-gokturks'], ['taxila-kashmir', 'takka-multan']],
    ['martand-sun-temple', 750, ['karkota-dynasty', 'abbasid-caliphate', 'tang-dynasty'], ['abbasid-multan']],
  ];
  for (const [scene, year, polygons, markers] of scenes) {
    await page.goto('/#' + scene);
    const map = page.locator('.atlas-maplibre[data-ready=true]');
    await expect(map).toHaveAttribute('data-scene', scene);
    const expected = territorySnapshot(year).territories
      .map(({ id, polygons }) => [id, polygons.length ? 'MultiPolygon' : 'Point'])
      .sort();
    for (const id of polygons) expect(expected).toContainEqual([id, 'MultiPolygon']);
    for (const id of markers) expect(expected).toContainEqual([id, 'Point']);
    await expect.poll(() => page.evaluate(async () => {
      const data = await globalThis.__coverageMap.getSource('territories').getData();
      return data.features.map(({ properties, geometry }) => [properties.id, geometry.type]).sort();
    })).toEqual(expected);
    await expect.poll(() => page.evaluate(() => globalThis.__coverageMap
      .queryRenderedFeatures({ layers: ['territories-fill'] }).map(feature => feature.properties.id)))
      .toContain(polygons[0]);
  }

  const key = page.locator('#territories');
  await key.locator('summary').click();
  const scope = key.getByRole('checkbox', { name: 'All dated territories' });
  await expect(scope).toBeChecked();
  await expect(key.locator('#territory-coverage')).toBeVisible();
  await expect(key.locator('button[value="abbasid-multan"]')).toBeVisible();
  await scope.uncheck();
  await expect(key.locator('#territory-coverage')).toBeHidden();
});
