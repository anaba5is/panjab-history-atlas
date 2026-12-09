import { expect, test } from '@playwright/test';
import { defaultEventId, history } from '../src/data/chronology.mjs';
import { territorySnapshot } from '../src/data/territories.mjs';

async function useStoryTerritories(page) {
  const compactTools = page.getByRole('button', { name: 'Map controls', exact: true });
  if (await compactTools.isVisible()) await compactTools.click();
  const key = page.locator('#territories');
  await key.locator('summary').click();
  await key.getByRole('checkbox', { name: 'All dated territories' }).uncheck();
  await key.getByRole('button', { name: 'View map', exact: true }).click();
}

test('uses MapLibre for the main atlas and follows the original chronology', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const map = page.locator('.atlas-maplibre');
  await expect(map).toHaveAttribute('data-ready', 'true');
  await expect(map).toHaveAttribute('data-mode', 'region');
  await page.getByRole('button', { name: 'Continue to atlas' }).click();
  const date = await page.locator('#timeline-current').textContent();
  const chronology = page.getByRole('region', { name: 'Historical timeline' });
  await expect(chronology).toBeVisible();
  expect(await page.locator('#atlas .glass:visible').count()).toBeLessThanOrEqual(4);

  await page.getByRole('button', { name: 'Globe', exact: true }).click();
  await expect(map).toHaveAttribute('data-mode', 'globe');
  await chronology.getByRole('button', { name: 'Next event', exact: true }).click();
  await expect(map).toHaveAttribute('data-mode', 'event');
  await expect(page.locator('#timeline-current')).not.toHaveText(date);
  await expect(map.locator('button[aria-current="true"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('era titles respect motion preferences and can be dismissed', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.route('**/src/main.mjs', async route => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace('setTimeout(dismissEraMoment, 1500)', 'setTimeout(dismissEraMoment, 60_000)');
    expect(body).not.toBe(source);
    await route.fulfill({ response, body });
  });
  await page.goto('/#' + defaultEventId);
  await expect(page.locator('.atlas-maplibre')).toHaveAttribute('data-ready', 'true');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.locator('#eras button').nth(1).click();
  const title = page.getByRole('button', { name: 'Skip era title' });
  await expect(title).toBeVisible();
  await title.click();
  await expect(title).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#eras button').nth(2).click();
  await expect(title).toBeHidden();
});

test('reads a MapLibre event and compares historical territory years', async ({ page }) => {
  const event = history.find(item => item.id === 'misls-take-lahore');
  await page.goto('/#' + event.id);
  const map = page.locator('.atlas-maplibre');
  await expect(map).toHaveAttribute('data-ready', 'true');
  const pin = map.locator(`button[data-event="${event.id}"]`);
  await expect(pin).toBeVisible();
  await pin.press('Enter');
  await expect(page.getByRole('dialog', { name: event.title })).toBeVisible();
  await page.getByRole('button', { name: 'Close story' }).click();
  await expect(pin).toBeFocused();

  const compactTools = page.getByRole('button', { name: 'Map controls', exact: true });
  if (await compactTools.isVisible()) await compactTools.click();
  const key = page.locator('#territories');
  await key.locator('summary').click();
  await expect(key.getByRole('button', { name: 'Durrani Empire', exact: true })).toBeVisible();
  await expect(key.getByRole('button', { name: 'Bahawalpur State', exact: true })).toBeVisible();
  await key.getByRole('spinbutton', { name: 'Map year' }).fill('1947');
  await key.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(key.locator('#territory-title')).toContainText('1947');
  await expect(page.locator('#event-title')).toHaveText(event.title);
  const anchor = await map.getAttribute('data-camera');
  await key.getByRole('button', { name: 'Pakistan', exact: true }).click();
  await expect(map).not.toHaveAttribute('data-camera', anchor);
  await expect(key.getByRole('button', { name: 'Pakistan', exact: true })).toHaveAttribute('aria-current', 'true');
  await key.getByRole('button', { name: 'View map', exact: true }).press('Enter');
  await expect(key).not.toHaveAttribute('open');
  await expect(map.locator('canvas.atlas-map-surface')).toBeFocused();
  await expect(page.getByRole('button', { name: /Map: 1947 CE/ })).toBeVisible();
});

test('recenters the story map while keeping a comparison year', async ({ page }, info) => {
  const docked = info.project.name === 'desktop';
  test.skip(!docked && info.project.name !== 'phone');
  if (docked) await page.setViewportSize({ width: 1440, height: 650 });
  const event = history.find(item => item.id === 'misls-take-lahore');
  await page.goto('/#' + event.id);
  const map = page.locator('.atlas-maplibre');
  const surface = map.locator('canvas.atlas-map-surface');
  await expect(map).toHaveAttribute('data-ready', 'true');

  const compactTools = page.getByRole('button', { name: 'Map controls', exact: true });
  if (await compactTools.isVisible()) await compactTools.click();
  const key = page.locator('#territories');
  await key.locator('summary').click();
  await key.getByRole('spinbutton', { name: 'Map year' }).fill('1947');
  await key.getByRole('button', { name: 'Go', exact: true }).click();
  await key.getByRole('button', { name: 'View map', exact: true }).click();
  await expect(key).not.toHaveAttribute('open');

  await page.locator('#read').click();
  const story = page.getByRole('dialog', { name: event.title });
  const action = story.getByRole('button', { name: docked ? 'Recenter map' : 'View map', exact: true });
  await expect(story.locator('#story-scene')).toHaveAttribute('data-art-state', 'ready');
  let scroll;
  if (docked) {
    const centered = await map.getAttribute('data-camera');
    await surface.press('ArrowRight');
    await expect(map).toHaveAttribute('data-mode', 'custom');
    await expect(map).not.toHaveAttribute('data-camera', centered);
    await action.focus();
    scroll = await story.evaluate(reader => {
      reader.scrollTop = reader.scrollHeight;
      return reader.scrollTop;
    });
    expect(scroll).toBeGreaterThan(0);
  }
  const panel = await story.boundingBox();
  const control = await action.boundingBox();
  expect(control.y - panel.y).toBeLessThan(25);
  if (docked) await page.keyboard.press('Enter');
  else await action.tap();
  await expect(map).toHaveAttribute('data-mode', 'story');
  await expect.poll(async () => Number((await map.getAttribute('data-camera')).split(' ')[0]))
    .toBeCloseTo(event.coordinates[0], 3);
  if (docked) {
    await expect(story).toBeVisible();
    await expect(action).toBeFocused();
    expect(await story.evaluate(reader => reader.scrollTop)).toBe(scroll);
    await map.locator(`button[data-event="${event.id}"][aria-current="true"]`).click();
    await expect(story.locator('#story-title')).toBeFocused();
  } else {
    await expect(story).toBeHidden();
    await expect(surface).toBeFocused();
  }
  await expect(page.locator('#map-year-status')).toHaveText('Map: 1947 CE');
});

test('shows every sourced polygon for a comparison year and labels both Punjabs', async ({ page }) => {
  await page.route('**/src/maplibre-atlas.mjs', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__territoryMap = map;");
    await route.fulfill({ response, body });
  });
  await page.goto('/#kartarpur-corridor');
  await expect(page.locator('.atlas-maplibre[data-ready=true]')).toBeVisible();
  const compactTools = page.getByRole('button', { name: 'Map controls', exact: true });
  if (await compactTools.isVisible()) await compactTools.click();
  const key = page.locator('#territories');
  await key.locator('summary').click();
  const scope = key.getByRole('checkbox', { name: 'All dated territories' });
  const polygonIds = () => page.evaluate(async () => {
    const source = await globalThis.__territoryMap.getSource('territories').getData();
    return source.features.filter(feature => feature.geometry.type === 'MultiPolygon').map(feature => feature.properties.id).sort();
  });
  const polygonsAt = year => territorySnapshot(year).territories.filter(record => record.polygons.length).map(record => record.id).sort();
  await expect(scope).toBeChecked();
  await expect.poll(polygonIds).toEqual(polygonsAt(2019));
  await scope.uncheck();
  await key.getByRole('spinbutton', { name: 'Map year' }).fill('2024');
  await key.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(scope).toBeChecked();
  await expect(page.locator('#event-title')).toHaveText('The Kartarpur Corridor opens');

  const expected = polygonsAt(2024);
  await expect.poll(polygonIds).toEqual(expected);
  await scope.uncheck();
  await expect.poll(async () => (await polygonIds()).length).toBeLessThan(expected.length);
  await scope.check();
  await expect.poll(polygonIds).toEqual(expected);
  await key.locator('summary').click();
  await page.getByRole('button', { name: 'Punjab', exact: true }).click();
  await expect.poll(() => page.evaluate(() => globalThis.__territoryMap
    .queryRenderedFeatures({ layers: ['territories-line'] }).map(feature => feature.properties.id)))
    .toEqual(expect.arrayContaining(['punjab-india', 'punjab-pakistan', 'haryana', 'himachal-pradesh', 'rajasthan']));
  for (const [id, name] of [['punjab-india', 'Punjab · India'], ['punjab-pakistan', 'Punjab · Pakistan']]) {
    const caption = page.locator(`[data-map-caption][data-territory-id="${id}"]:visible`);
    await expect(caption).toHaveCount(1);
    await expect(caption).toHaveText(name);
  }
});

test('keeps the 1765 Confederacy label on its source tract', async ({ page }, info) => {
  await page.route('**/src/maplibre-atlas.mjs', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__confederacyMap = map;");
    await route.fulfill({ response, body });
  });
  await page.goto('/#misls-take-lahore');
  const map = page.locator('.atlas-maplibre[data-ready=true]');
  await expect(map).toBeVisible();
  await useStoryTerritories(page);
  const labels = map.locator('[data-map-caption]:visible');
  const lahore = labels.getByText('Lahore', { exact: true });
  const confederacy = labels.getByText('Sikh Confederacy', { exact: true });
  await expect(lahore).toBeVisible();
  await expect(confederacy).toBeVisible();
  await expect(labels.getByText('Durrani Empire', { exact: true })).toHaveCount(0);
  await expect(labels.getByText('Bahawalpur State', { exact: true })).toHaveCount(0);
  const point = await map.locator('[data-event="misls-take-lahore"]').boundingBox();
  const label = await confederacy.boundingBox();
  const distance = Math.hypot(label.x + label.width / 2 - point.x - point.width / 2,
    label.y + label.height / 2 - point.y - point.height / 2);
  expect(distance).toBeLessThan(130);
  await expect.poll(() => confederacy.evaluate(node => {
    const engine = globalThis.__confederacyMap;
    if (!engine.loaded() || engine.isMoving()) return null;
    const box = node.getBoundingClientRect();
    const host = engine.getContainer().getBoundingClientRect();
    return engine.queryRenderedFeatures([
      [box.left - host.left - 2, box.top - host.top - 2],
      [box.right - host.left + 2, box.bottom - host.top + 2],
    ], { layers: ['rivers'] }).length;
  })).toBe(0);
  await expect(map.locator('[data-map-caption][data-label-kind="range"]:visible')).toHaveCount(0);
  await expect(map.locator('[data-map-caption][data-label-source="settlement"]:visible')).toHaveCount(0);
  await expect(labels.getByText('Ravi', { exact: true })).toBeVisible();
  await expect(labels.getByText('Beas', { exact: true })).toHaveCount(0);
  if (info.project.name === 'phone-landscape') {
    await expect(labels.getByText('Jammu', { exact: true })).toHaveCount(0);
    const image = page.locator('#event-preview[data-art-state=ready] img');
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', /panjab-in-1765\.webp$/);
    await expect(image).toHaveCSS('object-fit', 'cover');
    await expect(image).toHaveCSS('object-position', '51% 39%');
    await expect(image).toHaveCSS('scale', '1.34');
    expect((await page.locator('#event-preview').boundingBox()).width).toBeGreaterThanOrEqual(112);
    await expect(page.locator('#event-summary')).toHaveText('Three Sikh chiefs take and divide Lahore after Durrani’s withdrawal.');
    const event = await page.locator('#event-panel').boundingBox();
    const dock = await page.locator('#chronology').boundingBox();
    expect(event.y + event.height).toBeLessThan(dock.y);
    await expect.poll(() => page.evaluate(async () => {
      const engine = globalThis.__confederacyMap;
      const data = await engine.getSource('territories').getData();
      const shape = data.features.find(feature => feature.properties.id === 'sikh-confederacy')?.geometry;
      if (!shape) return -Infinity;
      const canvasTop = engine.getContainer().getBoundingClientRect().top;
      const points = shape.coordinates.flat(shape.type === 'MultiPolygon' ? 2 : 1);
      const south = Math.max(...points.map(point => engine.project(point).y)) + canvasTop;
      return document.querySelector('#chronology').getBoundingClientRect().top - south;
    })).toBeGreaterThan(5);
  }
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('lahore-1765.jpg'), quality: 85 });
  }
});

test('places Kartarpur and the Ravi ahead of peripheral captions', async ({ page }, info) => {
  await page.goto('/#tour/journey/sikh-places/kartarpur-community');
  const map = page.locator('.atlas-maplibre[data-ready=true]');
  await expect(map).toHaveAttribute('data-scene', 'kartarpur-community');
  await useStoryTerritories(page);
  const captions = selector => map.locator('[data-map-caption]' + selector + ':visible');
  const kartarpur = captions('[data-label-kind="active"]');
  await expect(kartarpur).toHaveText(/Kartarpur/);
  const marker = await map.locator('[data-event="kartarpur-community"]').boundingBox();
  const label = await kartarpur.boundingBox();
  expect(label.x + label.width).toBeLessThan(marker.x + marker.width / 2);
  await expect(captions('[data-label-kind="river"]')).toHaveText(['Ravi']);
  expect(await captions('[data-label-source="settlement"]').count()).toBeLessThanOrEqual(1);
  await expect(captions('[data-label-source="territory"]')).toHaveCount(0);
  await expect(captions('[data-label-kind="range"]')).toHaveCount(0);
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('kartarpur-context.jpg'), quality: 85 });
  }
});

test('pairs Lahore and Amritsar at the Border journey railway stop', async ({ page }, info) => {
  await page.route('**/src/maplibre-atlas.mjs', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__railwayMap = map;");
    await route.fulfill({ response, body });
  });
  await page.goto('/#tour/journey/border/amritsar-lahore-railway');
  const map = page.locator('.atlas-maplibre[data-ready=true]');
  await expect(map).toHaveAttribute('data-scene', 'amritsar-lahore-railway');
  await useStoryTerritories(page);
  const paired = map.locator('[data-map-caption][data-label-kind="active"]:visible');
  await expect(paired).toHaveText(['Amritsar', 'Lahore']);
  await expect(map.locator('[data-map-caption][data-label-kind="town"]:visible')).toHaveCount(0);
  await expect(map.locator('[data-map-caption][data-label-source="territory"]:visible')).toHaveCount(0);
  const lahore = map.locator('[data-map-marker][data-label-kind="active"] [data-map-dot]:visible');
  const amritsar = map.locator('[data-event="amritsar-lahore-railway"] .atlas-ml-pin-dot');
  await expect(lahore).toHaveCount(1);
  await expect(lahore).toHaveCSS('background-color', await amritsar.evaluate(node => getComputedStyle(node).backgroundColor));
  const west = await lahore.boundingBox();
  const east = await amritsar.boundingBox();
  expect(east.x + east.width / 2 - west.x - west.width / 2).toBeGreaterThan(info.project.name === 'desktop' ? 90 : 55);
  await expect(page.locator('#guided-caption')).toContainText('schematically');
  await expect.poll(() => page.evaluate(async () => {
    const engine = globalThis.__railwayMap;
    const data = await engine.getSource('railway-link').getData();
    return data.features[0]?.geometry.coordinates[0].map(point => {
      const { x, y } = engine.project(point);
      const container = engine.getContainer().getBoundingClientRect();
      return [Math.round(x + container.left), Math.round(y + container.top)];
    });
  })).toEqual([west, east].map(box => [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)]));
  if (info.project.name === 'phone-landscape') {
    const overview = await page.locator('#guided-notes').boundingBox();
    const next = await page.locator('#guided-next').boundingBox();
    expect(Math.abs(overview.y - next.y)).toBeLessThan(2);
    expect(next.width).toBeGreaterThanOrEqual(44);
    const card = await page.locator('#event-panel').boundingBox();
    expect(card.height).toBeLessThan(208);
    await expect(page.getByRole('button', { name: 'Read the entry' })).toBeInViewport();
  }
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('lahore-amritsar-pair.jpg'), quality: 85 });
  }
  await page.getByRole('button', { name: 'Next guided stop' }).click();
  await expect(map).toHaveAttribute('data-scene', 'partition-punjab');
  await expect.poll(() => page.evaluate(async () =>
    (await globalThis.__railwayMap.getSource('railway-link').getData()).features.length
  )).toBe(0);
});

test('keeps Harappa and the Ravi ahead of peripheral captions', async ({ page }, info) => {
  await page.route('**/src/maplibre-atlas.mjs', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__harappaMap = map;");
    await route.fulfill({ response, body });
  });
  await page.goto('/#tour/journey/water/harappa-city');
  const map = page.locator('.atlas-maplibre[data-ready=true]');
  await expect(map.locator('[data-map-caption][data-label-kind="active"]:visible')).toHaveText('Harappa');
  await expect(map.locator('[data-map-caption][data-label-kind="river"]:visible').getByText('Ravi', { exact: true })).toBeVisible();
  await useStoryTerritories(page);
  await expect(map.locator('[data-map-caption][data-label-kind="range"]:visible')).toHaveCount(0);
  const context = map.locator('[data-map-caption]:visible').filter({
    hasText: /Ganweriwala|Kalibangan|Rakhigarhi/,
  });
  expect(await context.count()).toBeLessThanOrEqual(1);
  const highlighted = () => page.evaluate(() => [
    ...new Set(globalThis.__harappaMap.queryRenderedFeatures({ layers: ['river-focus'] }).map(feature => feature.properties.name)),
  ]);
  await expect.poll(highlighted).toEqual(['Ravi']);
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('harappa-ravi.jpg'), quality: 85 });
  }
  await page.getByRole('button', { name: 'Globe', exact: true }).click();
  await expect(map).toHaveAttribute('data-mode', 'globe');
  await expect.poll(highlighted).toEqual([]);
});

test('keeps the relevant dated polities and the Ravi in the Lahore journey', async ({ page }, info) => {
  await page.route('**/src/maplibre-atlas.mjs', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__lahoreMap = map;");
    await route.fulfill({ response, body });
  });
  await page.goto('/#tour/journey/lahore/hujwiri-lahore');
  const map = page.locator('.atlas-maplibre[data-ready=true]');
  const labels = map.locator('[data-map-caption]:visible');
  await expect(labels.getByText('Lahore', { exact: true })).toBeVisible();
  await expect(labels.getByText('Ravi', { exact: true })).toBeVisible();
  await useStoryTerritories(page);
  const polity = labels.getByText('Ghaznavid Empire', { exact: true });
  await expect(polity).toBeVisible();
  await expect(polity).toHaveCSS('font-size', '12px');
  await expect(labels.getByText('Lahore', { exact: true })).toHaveCSS('font-size', '13px');
  await expect(labels.getByText('Jalandhar', { exact: true })).toHaveCount(0);
  await expect.poll(() => page.evaluate(async () => {
    const data = await globalThis.__lahoreMap.getSource('territories').getData();
    return data.features.find(feature => feature.properties.id === 'ghaznavid-empire')?.properties.emphasis;
  })).toBe('supporting');
  await expect.poll(() => page.evaluate(() => globalThis.__lahoreMap
    .queryRenderedFeatures({ layers: ['territories-line'] })
    .some(feature => feature.properties.id === 'ghaznavid-empire'))).toBe(true);
  await expect.poll(() => polity.evaluate(node => {
    const engine = globalThis.__lahoreMap;
    if (!engine.loaded() || engine.isMoving()) return null;
    const box = node.getBoundingClientRect();
    const mapBox = engine.getContainer().getBoundingClientRect();
    return engine.queryRenderedFeatures([
      [box.left - mapBox.left - 2, box.top - mapBox.top - 2],
      [box.right - mapBox.left + 2, box.bottom - mapBox.top + 2],
    ], { layers: ['rivers', 'river-focus'] }).length > 0;
  })).toBe(false);
  if (info.project.name !== 'phone-landscape') {
    const painted = await map.locator('.maplibregl-canvas-container').evaluate(node => getComputedStyle(node, '::after').backgroundImage);
    expect(painted).toContain(info.project.name === 'desktop' ? 'linear-gradient' : 'radial-gradient');
  }
  await expect(labels.getByText('Lohara Dynasty', { exact: true })).toHaveCount(0);
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('lahore-ghaznavid.jpg'), quality: 85 });
  }

  await page.getByRole('button', { name: 'Next guided stop' }).click();
  await expect(map).toHaveAttribute('data-scene', 'wazir-khan-mosque');
  await expect(labels.getByText('Mughal Empire', { exact: true })).toBeVisible();
  await expect(labels.getByText('Ravi', { exact: true })).toBeVisible();
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('lahore-mughal.jpg'), quality: 85 });
  }
});

test('introduces the Words journey with Ajodhan and its river context', async ({ page }, info) => {
  await page.goto('/#tour/journey/punjabi-words/farid-pakpattan');
  const map = page.locator('.atlas-maplibre[data-ready=true]');
  const captions = selector => map.locator('[data-map-caption]' + selector + ':visible');
  await expect(captions('[data-label-kind="active"]')).toHaveText(/Ajodhan/);
  await expect(captions('[data-label-kind="river"]')).toHaveText(['Sutlej']);
  await useStoryTerritories(page);
  expect(await captions('[data-label-source="settlement"]').count()).toBeLessThanOrEqual(1);
  await expect(captions('[data-label-source="territory"]')).toHaveCount(0);
  await expect(captions('[data-label-kind="range"]')).toHaveCount(0);
  const image = page.locator('#event-preview[data-art-state=ready] img');
  await expect(image).toHaveAttribute('src', /pakpattan-shrine\.webp$/);
  await expect(image).toHaveCSS('filter', 'saturate(0.9) contrast(1.12)');
  if (info.project.name.startsWith('phone')) {
    await expect(image).toHaveCSS('scale', '1.24');
    const thumbnail = await page.locator('#event-preview').boundingBox();
    expect(thumbnail.width).toBeGreaterThanOrEqual(info.project.name === 'phone-landscape' ? 120 : 128);
    const card = await page.locator('#event-panel').boundingBox();
    const dock = await page.locator('#chronology').boundingBox();
    expect(card.y + card.height).toBeLessThan(dock.y);
  } else {
    await expect(image).toHaveCSS('object-position', '50% 64%');
    expect((await image.boundingBox()).height).toBeGreaterThanOrEqual(137);
  }
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('ajodhan-sutlej.jpg'), quality: 85 });
  }
  await page.getByRole('button', { name: 'Read the story', exact: true }).click();
  const credit = page.locator('#image-credit');
  await expect(credit.getByRole('link', { name: /Sunni Person, 2013/ })).toHaveAttribute('href', /Bab-e-Jannat_Darbar/);
  await expect(credit.getByRole('link', { name: 'License' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-sa/3.0/');
});
