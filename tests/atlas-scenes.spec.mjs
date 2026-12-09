import { test, expect } from '@playwright/test';
import { awardExcerpt } from '../src/data/award-excerpt.mjs';
import { history } from '../src/data/chronology.mjs';
import { journeys } from '../src/data/history-guide.mjs';
import { territorySnapshot } from '../src/data/territories.mjs';

async function expectTouchTarget(locator) {
  const size = await locator.boundingBox();
  expect(size).not.toBeNull();
  expect(Number(Math.min(size.width, size.height).toFixed(2))).toBeGreaterThanOrEqual(44);
}

async function keepSkipAvailable(page, module) {
  await page.route(module, async route => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace(/const duration = \d+;/, 'const duration = 60_000;');
    expect(body).not.toBe(source);
    await route.fulfill({ response, body });
  });
}

test('introduces the five rivers in order and supports skipping the animation', async ({ page }, info) => {
  test.setTimeout(60_000);
  const names = ['Jhelum', 'Chenab', 'Ravi', 'Beas', 'Sutlej', 'Panj-āb · five waters'];
  await page.addInitScript(() => {
    globalThis.__openingNames = [];
    new MutationObserver(records => {
      for (const { target } of records) {
        if (!target.hasAttribute('data-river-phase')) continue;
        const caption = document.querySelector('#river-opening-caption');
        if (caption) globalThis.__openingNames.push(caption.textContent);
      }
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-river-phase'] });
  });
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/');
  const intro = page.locator('#river-opening');
  const label = intro.locator('#river-opening-caption');
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await expect(intro).toBeVisible({ timeout: 15_000 });
    for (const [index, name] of names.entries()) {
      await expect(label).toHaveText(name, { timeout: 5200 });
      await page.waitForTimeout(350);
      await page.screenshot({ path: info.outputPath('p1-' + index + '.jpg'), quality: 84 });
    }
  }
  await expect.poll(() => page.evaluate(() => globalThis.__openingNames), { timeout: 30_000 }).toEqual(names);
  await expect(intro).toBeHidden({ timeout: 14000 });
  await expect(page.getByRole('region', {name:'Historical timeline'})).toBeVisible();
  // The first visit checks real timing. Keep only the keyboard exercise independent of runner speed.
  const openingModule = '**/src/opening-rivers.mjs';
  await keepSkipAvailable(page, openingModule);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(intro).toBeVisible({ timeout: 15_000 });
  const skip = intro.getByRole('button', { name: 'Skip opening' });
  await expectTouchTarget(skip);
  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(intro).toBeHidden();
  await expect(page.locator('#read')).toBeFocused();
});

test('opens all five rivers in reduced motion and supports both keyboard exits', async ({ page }, info) => {
  const names = ['Jhelum', 'Chenab', 'Ravi', 'Beas', 'Sutlej'];
  const landscape = info.project.name === 'phone-landscape';
  if (landscape) {
    await page.route('**/src/maplibre-atlas.mjs', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__openingMap = map;");
      await route.fulfill({ response, body });
    });
  }
  await page.goto('/');
  const intro = page.locator('#river-opening');
  const label = intro.locator('#river-opening-caption');
  const map = page.locator('.atlas-maplibre[data-ready=true]');
  await expect(map).toBeVisible();
  await expect(intro).toBeVisible();
  await expect(label).toHaveText('Panj-āb · five waters');
  const riverBoxes = [];
  for (const river of names) {
    const caption = map.locator('[data-map-caption]:visible').getByText(river, { exact: true });
    await expect(caption).toBeVisible();
    riverBoxes.push(await caption.boundingBox());
    if (landscape && ['Ravi', 'Beas', 'Sutlej'].includes(river)) {
      await expect.poll(() => caption.evaluate(node => {
        const engine = globalThis.__openingMap;
        if (!engine.loaded()) return [];
        const box = node.getBoundingClientRect();
        const container = engine.getContainer().getBoundingClientRect();
        const x = box.left + box.width / 2 - container.left;
        const y = box.top + box.height / 2 - container.top;
        return engine.queryRenderedFeatures([[x - 8, y - 8], [x + 8, y + 8]], {
          layers: ['opening-water-line'],
        }).map(feature => feature.properties.name);
      })).toContain(river);
    }
  }
  if (['desktop', 'tablet'].includes(info.project.name)) {
    const titleBox = await intro.boundingBox();
    const titleCenter = titleBox.x + titleBox.width / 2;
    expect((await intro.getByRole('heading').boundingBox()).height).toBeLessThanOrEqual(56);
    expect(titleCenter).toBeGreaterThan(Math.min(...riverBoxes.map(box => box.x)) - 20);
    expect(titleCenter).toBeLessThan(Math.max(...riverBoxes.map(box => box.x + box.width)) + 20);
    expect(titleBox.y + titleBox.height).toBeLessThan(Math.min(...riverBoxes.map(box => box.y)));
  }
  if (info.project.name === 'phone') {
    const titleBox = await intro.boundingBox();
    const lowerRiver = Math.max(...riverBoxes.map(box => box.y + box.height));
    const west = Math.min(...riverBoxes.map(box => box.x));
    const east = Math.max(...riverBoxes.map(box => box.x + box.width));
    expect(titleBox.y - lowerRiver).toBeGreaterThan(12);
    expect(titleBox.y - lowerRiver).toBeLessThan(70);
    expect(Math.abs(titleBox.x + titleBox.width / 2 - (west + east) / 2)).toBeLessThan(36);
  }
  await expect(page.locator('#announcement')).toContainText('Jhelum, Chenab, Ravi, Beas and Sutlej');
  const proceed = intro.getByRole('button', { name: 'Continue to atlas' });
  await expectTouchTarget(proceed);
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('p1-static.jpg'), quality: 85 });
  }
  await proceed.press('Enter');
  await expect(intro).toBeHidden();
  await expect(page.locator('#read')).toBeFocused();
  await page.reload();
  await expect(intro).toBeVisible();
  await expect(map).toBeVisible();
  await page.locator('#skip-link').press('Enter');
  await expect(intro).toBeHidden();
  await expect(page.locator('#chronology')).toBeFocused();
  await expect(page.locator('#announcement')).toContainText('Atlas ready');
  const eraPicker = page.getByRole('combobox', { name: 'Choose historical era' });
  if (info.project.name === 'phone') await eraPicker.selectOption('empire');
  else await page.getByRole('button', { name: 'Sikh Empire', exact: true }).click();
  await expect(page.locator('#announcement')).toContainText('Sikh Empire.');
});

test('shows the source-qualified Partition excerpt and pairs Lahore with Amritsar', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await keepSkipAvailable(page, '**/src/partition-scene.mjs');
  await page.route('**/src/maplibre-atlas.mjs', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__partitionMap = map;");
    await route.fulfill({ response, body });
  });
  await page.goto('/#partition-punjab');
  const note = page.locator('#partition-note');
  const skip = note.getByRole('button', {name:'Skip line animation'});
  await expect(note.getByRole('link', {name:'Approximate 1947 award excerpt'})).toBeVisible();
  await expect(skip).toBeVisible();
  await expectTouchTarget(skip);
  await expectTouchTarget(note.getByRole('link'));
  if (info.project.name.startsWith('phone')) {
    const noteBox = await note.boundingBox();
    const dock = await page.locator('#chronology').boundingBox();
    expect(noteBox.y + noteBox.height).toBeLessThan(dock.y);
  }
  await skip.focus();
  await page.keyboard.press(info.project.name === 'phone-landscape' ? 'Escape' : 'Enter');
  await expect(skip).toBeHidden();
  await expect(note.getByRole('link')).toBeFocused();
  await expect(page.locator('#announcement')).toContainText('award line is shown between Lahore and Amritsar');
  const towns = page.locator('[data-map-caption][data-label-source="settlement"]:visible');
  await expect(towns).toHaveText(['Lahore', 'Amritsar']);
  await expect(page.locator('[data-map-caption][data-label-kind="river"]:visible').getByText('Ravi', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-map-caption][data-label-kind="range"]:visible')).toHaveCount(0);
  if (info.project.name.startsWith('phone')) {
    const clear = await page.evaluate(coordinates => {
      const box = document.querySelector('#partition-note').getBoundingClientRect();
      const points = coordinates.map(point => globalThis.__partitionMap.project(point));
      return box.left >= Math.max(...points.map(point => point.x)) + 6
        || box.right <= Math.min(...points.map(point => point.x)) - 6
        || box.bottom <= Math.min(...points.map(point => point.y)) - 6
        || box.top >= Math.max(...points.map(point => point.y)) + 6;
    }, awardExcerpt);
    expect(clear).toBe(true);
    await expect(page.locator('#event-panel #partition-note')).toBeVisible();
    const card = await page.locator('#event-panel').boundingBox();
    const dock = await page.locator('#chronology').boundingBox();
    expect(card.y + card.height).toBeLessThan(dock.y);
  }
  await expect(page.locator('#event-preview')).toBeHidden();
  expect(await page.evaluate(() => globalThis.__partitionMap.getLayer('partition-award-casing').source)).toBe('partition-award');
  await expect(note).toContainText('West Punjab, Pakistan');
  await expect(note).toContainText('East Punjab, India');
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.waitForTimeout(400);
    await page.screenshot({ path:info.outputPath('p2-partition.jpg'),quality:85 });
  }
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.reload();
  await expect(note).toBeVisible();
  await expect(skip).toBeHidden();
  await expect(towns).toHaveText(['Lahore', 'Amritsar']);
  if (info.project.name === 'phone') {
    const handle = page.locator('#event-handle');
    const summary = page.locator('#event-summary');
    await expect(summary).toBeHidden();
    await handle.tap();
    await expect(handle).toHaveAttribute('aria-expanded', 'true');
    await expect(summary).toBeVisible();
    await expect(note).toBeVisible();
    await handle.tap();
    await expect(summary).toBeHidden();
    await page.locator('#read').tap();
    const sources = page.locator('.story-sources');
    const disclosure = sources.locator('summary');
    await expectTouchTarget(disclosure);
    await disclosure.tap();
    await expect(sources).toHaveAttribute('open', '');
  }
});

test('compares source snapshots from 1799 to annexation in one camera frame', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/src/maplibre-atlas.mjs', async route => {
    const response = await route.fetch();
    const text = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__comparisonMap = map;\n  view.dataset.renderer = 'maplibre';");
    await route.fulfill({ response, body: text });
  });
  await page.goto('/#ranjit-singh-lahore');
  const map = page.locator('.atlas-maplibre[data-ready=true]');
  await expect(map).toBeVisible();
  const camera = await map.getAttribute('data-camera');
  const key = page.locator('#territories');
  const tools = page.getByRole('button',{name:'Map controls',exact:true});
  const compact = await tools.isVisible();

  async function capture(year) {
    if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
      await page.waitForTimeout(300);
      await page.screenshot({path:info.outputPath('p3-'+year+'.jpg'),quality:83});
    }
  }

  const image = page.locator('#event-preview[data-art-state=ready] img');
  if (info.project.name.startsWith('phone')) {
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', /lahore-court\.webp$/);
    await expect(image).toHaveCSS('scale', '1.52');
  }
  if (info.project.name === 'phone-landscape') {
    const art = await page.locator('#event-preview').boundingBox();
    expect(art.width).toBeGreaterThanOrEqual(113);
    expect(art.height).toBeGreaterThanOrEqual(80);
    const heading = page.locator('#event-title');
    expect(await heading.evaluate(node =>
      node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)
    )).toBeLessThan(2.1);
    const summary = page.locator('#event-summary');
    await expect(summary).toHaveText('Ranjit Singh enters Lahore in 1799 and becomes maharaja in 1801.');
    expect(await summary.evaluate(node => node.scrollHeight <= node.clientHeight + 1)).toBe(true);
    const panel = await page.locator('#event-panel').boundingBox();
    const dock = await page.locator('#chronology').boundingBox();
    expect(panel.y + panel.height).toBeLessThan(dock.y);
    expect(panel.height).toBeLessThan(252);
  }
  const extentKey = page.locator('#empire-extent');
  await expect(extentKey).toHaveText('Sikh Empire extent');
  const visibleEmpire = map.locator('[data-map-caption]:visible').getByText('Sikh Empire', { exact: true });
  await expect(visibleEmpire).toBeVisible();
  if (info.project.name.startsWith('phone')) {
    await expect(visibleEmpire).toHaveCSS('-webkit-text-stroke-width', '2.5px');
  }
  await expect(map.locator('[data-map-caption][data-label-kind="river"]:visible').getByText('Ravi')).toBeVisible();
  await expect(map.locator('[data-map-caption][data-label-source="settlement"]:visible')).toHaveCount(0);
  if (info.project.name === 'desktop') {
    expect(Number(camera.split(' ').at(-1))).toBeGreaterThanOrEqual(5.2);
    const pin = await map.locator('[data-event="ranjit-singh-lahore"]').boundingBox();
    expect((pin.x + pin.width / 2) / (await map.boundingBox()).width).toBeLessThan(.72);
  }
  await capture(1801);
  for (const year of [1799, 1822, 1839]) {
    if (compact) await tools.click();
    await key.locator('summary').click();
    await key.getByRole('spinbutton', { name: 'Map year' }).fill(String(year));
    await key.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(key.locator('#territory-title')).toContainText(String(year));
    await key.locator('summary').click();
    if (compact) await tools.click();
    await expect(map).toHaveAttribute('data-camera', camera);
    const outline = await page.evaluate(async () => {
      const source = await globalThis.__comparisonMap.getSource('territories').getData();
      return source.features.find(feature => feature.properties.id === 'sikh-empire').geometry.coordinates;
    });
    expect(outline).toEqual(territorySnapshot(year).territories.find(record => record.id === 'sikh-empire').polygons);
    await expect(extentKey).toBeVisible();
    if (year !== 1799) await expect(visibleEmpire).toBeVisible();
    await capture(year);
  }
  await page.evaluate(() => {
    const source = globalThis.__comparisonMap.getSource('previous-empire');
    const original = source.setData.bind(source);
    globalThis.__empireTransitions = [];
    source.setData = data => {
      globalThis.__empireTransitions.push(data.features.map(feature => feature.properties.id));
      return original(data);
    };
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.locator('#scrubber').press('End');
  if (info.project.name === 'desktop') await page.keyboard.press('Escape');
  await expect(page.locator('#event-title')).toHaveText('The East India Company annexes Punjab');
  await expect(map).toHaveAttribute('data-camera', camera);
  await expect(extentKey).toBeHidden();
  const labels = map.locator('[data-map-caption]:visible');
  await expect(labels.getByText('Lahore', { exact: true })).toBeVisible();
  const company = labels.getByText('East India Company', { exact: true });
  await expect(company).toBeVisible();
  await expect(company).toHaveAttribute('data-label-kind', 'area');
  await expect(map.locator('[data-map-caption][data-label-source="settlement"]:visible')).toHaveCount(0);
  expect(await page.evaluate(async () =>
    (await globalThis.__comparisonMap.getSource('territories').getData()).features.some(feature => feature.properties.id === 'sikh-empire')
  )).toBe(false);
  await expect.poll(() => page.evaluate(() => globalThis.__empireTransitions)).toEqual([['sikh-empire'], []]);
  if (info.project.name === 'phone-landscape') {
    const portrait = page.locator('#event-preview[data-art-state=ready] img');
    await expect(portrait).toHaveAttribute('src', /duleep-singh-lithograph\.webp$/);
    expect((await portrait.boundingBox()).height).toBeGreaterThanOrEqual(90);
    const panel = await page.locator('#event-panel').boundingBox();
    const dock = await page.locator('#chronology').boundingBox();
    expect(panel.height).toBeLessThan(264);
    expect(panel.y + panel.height).toBeLessThan(dock.y);
    await expectTouchTarget(page.getByRole('button', { name: 'Read the story' }));
  }
  await capture(1849);
});

test('compares undivided Punjab with its 1966 successor boundaries', async ({ page }, info) => {
  if (info.project.name !== 'desktop') {
    await page.route('**/src/maplibre-atlas.mjs', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__reorganisationMap = map;");
      await route.fulfill({ response, body });
    });
  }
  await page.goto('/#punjabi-suba');
  const map = page.locator('.atlas-maplibre[data-ready=true]');
  await expect(map).toBeVisible();
  const camera = await map.getAttribute('data-camera');
  const compare = page.locator('#compare-reorganisation');
  const labels = map.locator('[data-map-caption]:visible');
  const named = name => labels.getByText(name, { exact: true });

  async function capture(year) {
    if (process.env.ATLAS_VISUAL_CAPTURE !== '1') return;
    await page.waitForTimeout(350);
    await page.screenshot({ path: info.outputPath('p4-' + year + '.jpg'), quality: 84 });
  }

  await capture(1966);
  for (const name of ['Chandigarh', 'Punjab', 'Haryana', 'Himachal Pradesh']) {
    await expect(named(name)).toBeVisible();
  }
  await expect(page.locator('#event-place')).toHaveText('Chandigarh · shared capital');
  await expect(map.locator('[data-map-caption][data-label-kind="range"]:visible')).toHaveCount(0);
  if (info.project.name === 'phone-landscape') {
    const summary = page.locator('#event-summary');
    await expect(summary).toHaveText('Punjab is redrawn, creating Haryana and the Chandigarh union territory.');
    expect(await summary.evaluate(node => node.scrollHeight <= node.clientHeight + 1)).toBe(true);
  }
  if (info.project.name !== 'desktop') {
    await expect.poll(() => page.evaluate(async viewport => {
      const engine = globalThis.__reorganisationMap;
      const data = await engine.getSource('territories').getData();
      const canvas = engine.getContainer().getBoundingClientRect();
      function projectedOutline(id) {
        const region = data.features.find(feature => feature.properties.id === id);
        if (!region) return null;
        const { type, coordinates } = region.geometry;
        return coordinates.flat(type === 'MultiPolygon' ? 2 : 1).map(point => engine.project(point));
      }
      const himachal = projectedOutline('himachal-pradesh');
      const haryana = projectedOutline('haryana');
      if (!himachal || !haryana) return -Infinity;
      const east = Math.max(...himachal.map(point => point.x)) + canvas.left;
      if (viewport === 'phone') return innerWidth - east;
      if (viewport === 'tablet') return document.querySelector('#map-tools').getBoundingClientRect().left - east;
      const toolbarBottom = document.querySelector('.masthead-actions').getBoundingClientRect().bottom;
      const timelineTop = document.querySelector('#chronology').getBoundingClientRect().top;
      const north = Math.min(...himachal.map(point => point.y)) + canvas.top;
      const south = Math.max(...haryana.map(point => point.y)) + canvas.top;
      return Math.min(north - toolbarBottom, timelineTop - south);
    }, info.project.name)).toBeGreaterThan(5);
  }
  if (info.project.name === 'phone') {
    const ticks = page.locator('#scrub-markers .scrub-marker');
    await expect(ticks).toHaveCount(history.filter(event => event.era === 'modern').length);
    const ordinary = page.locator('#scrub-markers .scrub-marker:not(.is-featured)').first();
    const featured = page.locator('#scrub-markers .is-featured').first();
    await expect(ordinary).toHaveCSS('width', '2px');
    await expect(ordinary).toHaveCSS('opacity', '0.56');
    await expect(featured).toHaveCSS('width', '4px');
    await expect(page.locator('#scrubber')).toHaveAttribute('aria-valuetext', /1 November 1966/);
  }
  expect((await compare.boundingBox()).height).toBeGreaterThanOrEqual(44);

  await expect(compare).toHaveText('Show 1961 map');
  await compare.press('Enter');
  await expect(compare).toHaveText('Show 1966 map');
  await expect(compare).toBeFocused();
  await expect(map).toHaveAttribute('data-camera', camera);
  await expect(page.locator('#announcement')).toContainText('Punjab before reorganisation');
  await expect(named('Punjab')).toBeVisible();
  await expect(named('Haryana')).toHaveCount(0);
  await capture(1961);

  await compare.press('Enter');
  await expect(map).toHaveAttribute('data-camera', camera);
  await expect(named('Haryana')).toBeVisible();
  await expect(page.locator('#announcement')).toContainText('shared capital of Punjab and Haryana');
});

for (const journey of journeys) {
  test(`opens and closes the ${journey.id} journey over its ordered map stops`, async ({ page }, info) => {
    const mapErrors = [];
    page.on('pageerror', error => mapErrors.push(error.message));
    await page.route('**/src/maplibre-atlas.mjs', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__journeyMap = map;");
      await route.fulfill({ response, body });
    });
    const guide = page.getByRole('dialog', { name: 'History guide' });
    const guided = page.locator('#guided-tour');
    const map = page.locator('.atlas-maplibre[data-ready=true]');
    const intro = guided.getByRole('button', { name: 'Begin journey' });
    const next = guided.getByRole('button', { name: 'Next guided stop' });
    const finish = guided.getByRole('button', { name: 'Finish journey' });
    const explore = guided.getByRole('button', { name: 'Explore the atlas' });

    async function capture(name) {
      if (process.env.ATLAS_VISUAL_CAPTURE !== '1') return;
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => globalThis.__journeyMap?.loaded() && !globalThis.__journeyMap.isMoving());
      await page.screenshot({ path: info.outputPath(name + '.jpg'), quality: 84 });
    }

    await page.goto('/#history/journeys/' + journey.id);
    await guide.getByRole('button', { name: 'Follow on the map' }).click();
    await expect(guided.getByRole('heading', { name: journey.title })).toBeVisible();
    await expect(guided.getByText(journey.stops.length + ' stops · ' + journey.span)).toBeVisible();
    await expect(intro).toBeFocused();
    await expectTouchTarget(intro);
    await capture(journey.id + '-opening');
    await page.keyboard.press(journey.id === 'water' ? 'Escape' : 'Enter');
    await expect(next).toBeFocused();
    await expectTouchTarget(next);
    const stepLabel = next.locator('.journey-step-label');
    await expect(stepLabel).toBeVisible();
    await expect(stepLabel).toHaveText('Next');
    await expect(guided.locator('#guided-previous .journey-step-label')).toHaveText('Prev');
    await expect(next.locator('svg')).toBeHidden();
    await expect(page.locator('#chronology #next svg')).toBeVisible();
    const transport = page.getByRole('group', { name: 'Timeline playback' });
    if (info.project.name.startsWith('phone')) {
      await expect(transport).toHaveCSS('opacity', '0.58');
      await page.getByRole('button', { name: 'Play timeline' }).focus();
      await expect(transport).toHaveCSS('opacity', '1');
      await next.focus();
    }
    await capture(journey.id + '-first-stop');
    for (const stop of journey.stops.slice(1)) {
      await next.press('Enter');
      await expect(page.locator('.atlas-maplibre')).toHaveAttribute('data-scene', stop);
    }
    await expect(finish).toBeFocused();
    await expect(finish.locator('.journey-step-label')).toHaveText('Finish');
    await page.keyboard.press('Enter');
    await expect(explore).toBeFocused();
    await expect(map).toHaveAttribute('data-mode', 'journey');
    await expect(guided.getByRole('button')).toHaveCount(1);
    await expectTouchTarget(explore);

    const route = await page.evaluate(async () => {
      const engine = globalThis.__journeyMap;
      const data = await engine.getSource('journey-route').getData();
      const coordinates = data.features.filter(feature => feature.geometry.type === 'Point').map(feature => feature.geometry.coordinates);
      const card = document.querySelector('#event-panel').getBoundingClientRect();
      const dock = document.querySelector('#chronology').getBoundingClientRect();
      const visibleStops = coordinates.filter(point => {
        const { x, y } = engine.project(point);
        return x >= 10 && x <= innerWidth - 10 && y >= 10 && y < dock.top - 8
          && !(x > card.left - 8 && x < card.right + 8 && y > card.top - 8 && y < card.bottom + 8);
      });
      return { path: data.features[0].geometry.coordinates[0], coordinates, visibleCount: visibleStops.length };
    });
    const expected = journey.stops.map(id => history.find(event => event.id === id).coordinates);
    await capture(journey.id + '-ending');
    expect(route).toEqual({ path: expected, coordinates: expected, visibleCount: expected.length });
    await page.keyboard.press(journey.id === 'water' ? 'Escape' : 'Enter');
    await expect(guided).toBeHidden();
    await expect(transport).toHaveCSS('opacity', '1');
    await expect(page.getByRole('button', { name: 'Explore history' })).toBeFocused();
    await expect(map).toHaveAttribute('data-mode', 'event');
    expect(mapErrors).toEqual([]);
  });
}

test('keeps a painted artwork surface through a Slow 4G load and crossfade', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'One Chromium capture exercises the shared image loader and Play animation');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#riwat-tools');
  await expect(page.locator('.atlas-maplibre[data-ready=true]')).toBeVisible();

  const client = await page.context().newCDPSession(page);
  // Match Chromium DevTools' Slow 4G emulation preset.
  await client.send('Network.emulateNetworkConditions', {
    offline: false, latency: 562.5, downloadThroughput: 180000, uploadThroughput: 84375, connectionType: 'cellular4g',
  });
  async function holdImage(filename) {
    const gate = Promise.withResolvers();
    await page.route('**/assets/stories/' + filename, async route => {
      await gate.promise;
      await route.continue();
    });
    return gate.resolve;
  }

  const releaseCard = await holdImage('harappan-seal.webp');
  const releaseReader = await holdImage('duleep-singh-lithograph.webp');
  const preview = page.locator('#event-preview');
  const scene = page.locator('#story-scene');
  async function capture(name) {
    if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
      await page.screenshot({ path: info.outputPath(name + '.jpg'), quality: 86 });
    }
  }

  await page.evaluate(() => { location.hash = 'harappa-city'; });
  await expect(preview).toHaveAttribute('data-art-state', 'loading');
  await expect(preview).toHaveCSS('background-color', 'rgb(139, 102, 62)');
  await expect(preview.locator('img')).toHaveCount(0);
  await capture('card-loading');
  releaseCard();
  await expect(preview).toHaveAttribute('data-art-state', 'ready');
  await expect(preview.locator('img')).toHaveCSS('object-fit', 'contain');
  await capture('card-harappa');

  await page.getByRole('button', { name: 'Read the story' }).click();
  await expect(scene).toHaveAttribute('data-art-state', 'ready');
  await expect(page.locator('#image-credit')).toContainText('Indus steatite seal');
  await scene.evaluate(container => {
    window.__readerFadeSeen = false;
    const observer = new MutationObserver(() => {
      const image = container.querySelector('img');
      if (!container.querySelector('.art-outgoing') || !image?.getAnimations().some(
        animation => animation.effect.getTiming().duration === 280,
      )) return;
      window.__readerFadeSeen = true;
      observer.disconnect();
    });
    observer.observe(container, { childList: true });
  });
  await page.evaluate(() => { location.hash = 'punjab-annexed'; });
  await expect(scene).toHaveAttribute('data-art-state', 'loading');
  await expect(scene.locator('img')).toHaveAttribute('src', /harappan-seal\.webp$/);
  await expect(page.locator('#image-credit')).toContainText('Indus steatite seal');
  await capture('reader-loading');
  releaseReader();

  await expect.poll(() => page.evaluate(() => window.__readerFadeSeen)).toBe(true);
  if (await scene.locator('.art-outgoing').isVisible()) await capture('reader-crossfade');
  await expect(scene.locator('.art-outgoing')).toHaveCount(0);
  await expect(scene.locator('img')).toHaveAttribute('src', /duleep-singh-lithograph\.webp$/);
  await expect(page.locator('#image-credit')).toContainText('Maclure & Macdonald');
  await capture('reader-ready');

  await client.send('Network.emulateNetworkConditions', {
    offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  await page.getByRole('button', { name: 'Close story' }).click();
  await expect(preview.locator('img')).toHaveCSS('object-position', '50% 44%');
  await capture('card-annexation');
});

test('drifts playback artwork only when motion is enabled', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'One Chromium check exercises the shared playback animation');
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#punjab-annexed');
  await expect(page.locator('.atlas-maplibre[data-ready=true]')).toBeVisible();
  const portrait = page.locator('#event-preview[data-art-state=ready] img');
  await expect(portrait).toHaveAttribute('src', /duleep-singh-lithograph\.webp$/);
  // Keep both motion checks on the same scene while the timeline is playing.
  await page.clock.pauseAt(new Date('2025-01-01T01:00:00Z'));
  const play = page.getByRole('button', { name: 'Play timeline', exact: true });
  const pause = page.getByRole('button', { name: 'Pause timeline', exact: true });
  await play.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(portrait).toHaveCSS('animation-name', 'atlas-art-drift');
  await pause.click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await play.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(portrait).toHaveCSS('animation-name', 'none');
  await expect(portrait).toHaveCSS('transform', 'none');
  await pause.click();
});

test('shows the credited Anandpur manuscript portrait beside its map', async ({ page }, info) => {
  await page.goto('/#khalsa-founded');
  const thumbnail = page.locator('#event-preview[data-art-state=ready] img');
  await expect(thumbnail).toBeVisible();
  await expect(thumbnail).toHaveAttribute('src', /anandpuri-manuscript\.webp$/);
  if (info.project.name.startsWith('phone')) await expect(thumbnail).toHaveCSS('object-fit', 'contain');
  const credit = page.locator('#event-preview .event-art-credit');
  await expect(credit).toHaveText('Anandpuri Hazuri Bir');
  await expect(credit).toBeVisible();
  if (info.project.name.startsWith('phone')) {
    const imageBox = await thumbnail.boundingBox();
    const creditBox = await credit.boundingBox();
    expect(creditBox.y).toBeGreaterThanOrEqual(imageBox.y + imageBox.height - 1);
  }
  const labels = page.locator('[data-map-caption]:visible');
  await expect(labels.getByText('Anandpur', { exact: true })).toBeVisible();
  await expect(page.locator('.atlas-maplibre').getByRole('button', { name: /Takht Sri Kesgarh Sahib/ })).toBeVisible();
  if (info.project.name === 'phone-landscape') {
    await expect(page.locator('#event-summary')).toHaveText('Guru Gobind Singh initiates the Panj Piare and is initiated by them.');
    expect((await thumbnail.boundingBox()).width).toBeGreaterThanOrEqual(138);
  }
  expect((await thumbnail.boundingBox()).width).toBeGreaterThanOrEqual(120);
  const card = await page.locator('#event-panel').boundingBox();
  const dock = await page.locator('#chronology').boundingBox();
  expect(card.y + card.height).toBeLessThan(dock.y);
  if (info.project.name === 'phone-landscape') {
    await expect(labels.getByText('Kahlur (Bilaspur)', { exact: true })).toHaveCount(0);
  }
  await expectTouchTarget(page.getByRole('button', { name: 'Read the story' }));
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('anandpur-manuscript.jpg'), quality: 85 });
  }
  await page.getByRole('button', { name: 'Read the story' }).click();
  await expect(page.locator('#image-credit')).toContainText('Anandpuri Hazuri Bir');
  await expect(page.locator('#image-credit').getByRole('link', { name: 'License', exact: true })).toHaveAttribute('href', 'https://creativecommons.org/publicdomain/mark/1.0/');
});

test('fits both Harappa seals in the tablet and short landscape cards', async ({ page }, info) => {
  test.skip(!['tablet', 'phone-landscape'].includes(info.project.name), 'These sizes use the ratio-fitted seal image');
  await page.goto('/#harappa-city');
  const panel = page.locator('#event-panel');
  const image = panel.locator('#event-preview[data-art-state=ready] img');
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('src', /harappan-seal\.webp$/);
  await expect(image).toHaveCSS('object-fit', 'contain');
  const landscape = info.project.name === 'phone-landscape';
  if (landscape) {
    await expect(image).toHaveCSS('scale', '1.12');
    expect((await image.boundingBox()).width).toBeGreaterThanOrEqual(120);
  } else {
    const bounds = await image.boundingBox();
    expect(bounds.width / bounds.height).toBeCloseTo(2.3, 2);
  }
  await expect(panel.locator('#event-summary')).toHaveCSS('-webkit-line-clamp', 'none');
  const card = await panel.boundingBox();
  const dock = await page.locator('#chronology').boundingBox();
  expect(card.y + card.height).toBeLessThan(dock.y);
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath(landscape ? 'harappa-landscape.jpg' : 'harappa-tablet.jpg'), quality: 85 });
  }
});

test('keeps the Duleep Singh portrait and full summary in landscape', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-landscape', 'The short-screen art layout has its own breakpoint');
  await page.goto('/#punjab-annexed');
  const panel = page.locator('#event-panel');
  const art = panel.locator('#event-preview[data-art-state=ready] img');
  const summary = panel.locator('#event-summary');
  await expect(art).toBeVisible();
  await expect(art).toHaveAttribute('src', /duleep-singh-lithograph\.webp$/);
  await expect(art).toHaveCSS('object-position', '50% 44%');
  await expect(summary).toHaveCSS('-webkit-line-clamp', 'none');
  await expect(summary).toHaveText(/ends the sovereignty of the Lahore kingdom\.$/);
  const card = await panel.boundingBox();
  const dock = await page.locator('#chronology').boundingBox();
  expect(card.y + card.height).toBeLessThan(dock.y);
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('annexation-landscape.jpg'), quality: 85 });
  }
});
