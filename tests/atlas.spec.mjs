import { expect, test } from '@playwright/test';
import { eras, history } from '../src/data/chronology.mjs';

const firstStory = history[0];
const illustratedStory = history.find(event => event.id === 'khalsa-founded');
const ancientPin = history.find(event => event.id === 'kunal-village');
const mapLibreRuntime = '**/assets/maplibre/maplibre-gl.mjs';

// The SVG-specific geometry assertions exercise the automatic fallback.
test.beforeEach(async ({ page }) => {
  await page.route(mapLibreRuntime, route => route.fulfill({
    contentType: 'text/javascript',
    body: 'throw new Error("MapLibre unavailable in fallback test");',
  }));
});

async function screenshot(page, testInfo, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: testInfo.outputPath(name + '.png'), animations: 'disabled' });
}

async function openMapTools(page) {
  const toggle = page.getByRole('button', { name: 'Map controls', exact: true });
  if (await toggle.isVisible()) await toggle.click();
}

async function mapCamera(map) {
  return (await map.getAttribute('data-camera')).split(' ').map(Number);
}

test('opens the atlas with the map and timeline available', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => errors.push(`${request.url()} ${request.failure()?.errorText}`));
  await page.goto('/');
  await expect(page).toHaveTitle('Panjab History Atlas');
  await expect(page.locator('.brand-title')).toHaveText('Panjab History Atlas');
  await expect(page.locator('.brand-title')).toHaveCSS('font-family', /Newsreader/);
  await expect.poll(async () => ({ title: await page.locator('#event-title').textContent(), errors })).toEqual({
    title: firstStory.title,
    errors: [],
  });

  const map = page.locator('.atlas-map-svg');
  const surface = page.locator('.atlas-globe-surface');
  await expect(surface).toHaveAttribute('data-terrain', 'ready');
  await expect(surface).toHaveAttribute('data-renderer', /^(webgl|canvas)$/);
  await expect(map).toHaveAttribute('data-camera', /.+/);
  await expect(map).toHaveAttribute('data-mode', 'region');
  await expect(map.locator('.atlas-graticule')).toBeHidden();
  if (testInfo.project.name === 'desktop') {
    await expect(map.locator('.atlas-panjab-name')).toBeVisible();
    await expect(map.locator('.atlas-place-name:visible')).toHaveCount(0);
    const rivers = await map.locator('.atlas-river-name:visible text').allTextContents();
    expect(rivers.filter(name => ['Jhelum', 'Chenab', 'Ravi', 'Beas', 'Sutlej'].includes(name)).length).toBeGreaterThanOrEqual(2);
  }
  const previousCamera = await map.getAttribute('data-camera');
  await map.press('ArrowRight');
  await expect(map).not.toHaveAttribute('data-camera', previousCamera);
  await openMapTools(page);
  await page.getByRole('button', { name: 'Reset map view' }).click();
  await expect(map).toHaveAttribute('data-camera', previousCamera);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(map).not.toHaveAttribute('data-camera', previousCamera);
  await page.getByRole('button', { name: 'Reset map view' }).click();
  await expect(map).toHaveAttribute('data-camera', previousCamera);
  await expect(page.locator('#event-preview')).toBeHidden();
  expect(await page.locator('#atlas .glass:visible').count()).toBeLessThanOrEqual(4);
  const toggle = page.locator('#toggle-map-tools');
  if (await toggle.isVisible()) await toggle.click();
  const handle = page.getByRole('button', { name: 'Expand event summary' });
  if (await handle.isVisible()) {
    await expect(page.locator('#event-summary')).toBeHidden();
    await handle.click();
    await expect(page.locator('#event-summary')).toBeVisible();
    await page.getByRole('button', { name: 'Collapse event summary' }).click();
    await expect(page.locator('#event-summary')).toBeHidden();
  }
  await page.mouse.move(4, 4);

  const viewport = page.viewportSize();
  const timeline = page.getByRole('region', { name: 'Historical timeline' });
  const dock = await timeline.boundingBox();
  expect(dock.x + dock.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(dock.y + dock.height).toBeLessThanOrEqual(viewport.height + 1);
  const picker = timeline.getByRole('combobox', { name: 'Choose historical era' });
  if (testInfo.project.name === 'phone') {
    await expect(picker).toBeVisible();
    await expect(picker).toHaveValue(firstStory.era);
    await expect(picker.locator('option')).toHaveCount(eras.length);
    const pickerBox = await picker.boundingBox();
    const scrubberBox = await timeline.getByRole('slider').boundingBox();
    expect(pickerBox.height).toBeGreaterThanOrEqual(44);
    expect(pickerBox.y + pickerBox.height).toBeLessThanOrEqual(scrubberBox.y);
  } else {
    await expect(picker).toBeHidden();
    const eraButtons = timeline.locator('#eras button');
    expect(await eraButtons.count()).toBe(eras.length);
    for (const [index, era] of eras.entries()) {
      await expect(eraButtons.nth(index)).toHaveAccessibleName(era.title);
      await expect(eraButtons.nth(index)).toContainText(era.span);
    }
  }
  await expect(timeline.locator('#timeline-current')).toHaveText(firstStory.date);
  await expect(timeline.getByRole('button', { name: 'Previous event' })).toBeDisabled();
  await expect(timeline.getByRole('button', { name: 'Next event' })).toBeEnabled();
  await expect(timeline.getByRole('button', { name: 'Era events' })).toBeVisible();
  await expect(timeline.getByRole('button', { name: /Sikh trail|Sikh history trail/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  expect(errors).toEqual([]);
  await screenshot(page, testInfo, 'atlas');
});

test('explores territory snapshots independently from the story and filters the event index by era', async ({ page }) => {
  await page.goto('/');
  const map = page.locator('.atlas-map-svg');
  await expect(map).toHaveAttribute('data-mode', 'region');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const [, , regionalRadius] = await mapCamera(map);
  await page.getByRole('button', { name: 'Globe', exact: true }).click();
  await expect(map).toHaveAttribute('data-mode', 'globe');
  await expect(map.locator('.atlas-world-reference')).toBeVisible();
  await expect(map.locator('.atlas-rivers')).toBeHidden();
  expect(await map.locator('.atlas-world-name--water:visible text').count()).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Punjab', exact: true }).click();
  await expect(map).toHaveAttribute('data-mode', 'region');
  await expect(map.locator('.atlas-world-reference')).toBeHidden();
  await expect(map.locator('[data-river="Panjnad"]')).toHaveAttribute('d', /.+/);
  await openMapTools(page);
  await page.locator('#territories summary').click();
  const key = page.locator('#territories');
  await expect(key.getByRole('checkbox', { name: 'All dated territories' })).toBeChecked();
  await expect(key.getByRole('button', { name: 'Riwat · Soan Valley', exact: true })).toBeVisible();
  const year = key.getByRole('spinbutton', { name: 'Map year' });
  await key.getByRole('combobox', { name: 'Calendar era' }).selectOption('ce');
  await year.fill('1818');
  await key.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(key.getByRole('button', { name: 'Sikh Empire', exact: true })).toBeVisible();
  await expect(page.locator('#territory-title')).toContainText('1818 CE');
  await expect(page.locator('#event-title')).toHaveText(firstStory.title);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect.poll(async () => (await mapCamera(map))[2]).toBeCloseTo(regionalRadius * 1.35, 1);
  const zoomedCamera = await map.getAttribute('data-camera');
  const [, , zoomedRadius] = await mapCamera(map);
  await key.getByRole('button', { name: 'Sikh Empire', exact: true }).click();
  await expect(key.getByRole('button', { name: 'Sikh Empire', exact: true })).toHaveAttribute('aria-current', 'true');
  await expect(map).not.toHaveAttribute('data-camera', zoomedCamera);
  expect((await mapCamera(map))[2]).toBe(zoomedRadius);
  await expect(page.locator('#territory-source a').first()).toHaveAttribute('href', /^https:\/\//);
  await page.locator('#territories summary').click();
  await page.getByRole('button', { name: 'Map: 1818 CE' }).click();
  await expect(page.locator('#territory-title')).toContainText('43,000 BCE');

  await page.getByRole('button', { name: 'Search events' }).click();
  const index = page.getByRole('dialog', { name: 'Explore events' });
  await index.getByRole('combobox', { name: 'Historical era', exact: true }).selectOption(firstStory.era);
  await index.getByRole('searchbox').fill(firstStory.title);
  await expect(index.getByRole('button', { name: new RegExp(firstStory.title) })).toBeVisible();
});

test('distinguishes territorial captions from historical point markers', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.goto('/#misls-take-lahore');
  const map = page.locator('.atlas-map-svg');
  const empire = map.getByRole('button', { name: 'Durrani Empire', exact: true });
  await expect(empire).toBeVisible();
  await expect(empire).toHaveAttribute('data-label-placement', /^(area|callout)$/);

  await page.locator('#territories summary').click();
  const misl = page.locator('#territories').getByRole('button', { name: 'Sukerchakia misl', exact: true });
  await expect(misl).toHaveAttribute('data-marker', '');
  await page.locator('#territories summary').click();
  await page.goto('/#partition-punjab');
  const kashmir = map.locator('[data-territory-button="kashmir-disputed"]');
  await expect(kashmir).toBeVisible();
  await expect(kashmir.locator('.atlas-polity-label-title')).toHaveText('Kashmir');
  await expect(kashmir.locator('.atlas-polity-label-qualifier')).toContainText(/disput/i);
});

test('shows both Punjab outlines in the fallback and labels a selected territory', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'The regional label check uses the desktop map');
  await page.goto('/#kartarpur-corridor');
  await page.getByRole('button', { name: 'Punjab', exact: true }).click();
  const key = page.locator('#territories');
  await key.locator('summary').click();
  const scope = key.getByRole('checkbox', { name: 'All dated territories' });
  await expect(scope).toBeChecked();
  const map = page.locator('.atlas-map-svg');
  for (const name of ['Punjab · India', 'Punjab · Pakistan', 'Haryana']) {
    await expect(map.locator(`[data-polity="${name}"] .atlas-polity-outline`)).toHaveAttribute('d', /.+/);
  }
  const rajasthan = map.locator('[data-polity="Rajasthan"] .atlas-polity-outline');
  await expect(rajasthan).toBeVisible();
  await scope.uncheck();
  await expect(rajasthan).toBeHidden();
  await expect(key.getByRole('button', { name: 'Rajasthan', exact: true })).toBeVisible();
  await scope.check();
  await expect(rajasthan).toBeVisible();
  await key.getByRole('button', { name: 'Haryana', exact: true }).click();
  await key.locator('summary').click();
  const caption = map.locator('[data-territory-button="haryana"] .atlas-polity-label-title');
  await expect(caption).toBeVisible();
  await expect(caption).toHaveText('Haryana');
});

test('re-centers a clicked place at the current zoom', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.goto('/');
  const map = page.locator('.atlas-map-svg');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const [, , normalRadius] = await mapCamera(map);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect.poll(async () => (await mapCamera(map))[2]).toBeCloseTo(normalRadius * 1.35 ** 2, 1);
  const [, , zoomedRadius] = await mapCamera(map);

  const place = ancientPin;
  const pin = map.locator(`[data-event="${place.id}"] .atlas-pin-core`);
  await pin.click();
  await expect(page.locator('#event-title')).toHaveText(place.title);
  await expect.poll(async () => (await mapCamera(map))[0]).toBeCloseTo(place.coordinates[0], 3);
  const [, latitude, radius] = await mapCamera(map);
  expect(latitude).toBeCloseTo(place.coordinates[1], 3);
  expect(radius).toBe(zoomedRadius);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await map.locator(`[data-event="${firstStory.id}"]`).press('Enter');
  await expect(page.locator('#event-title')).toHaveText(firstStory.title);
  await expect.poll(async () => (await mapCamera(map))[2]).toBeCloseTo(radius * 1.35, 1);

  await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
  await map.locator(`[data-event="${place.id}"]`).press('Enter');
  await expect(page.locator('#event-title')).toHaveText(place.title);
  await expect.poll(() => mapCamera(map)).toEqual([place.coordinates[0], place.coordinates[1], radius]);
});

test('moves in when a map pin is chosen from the opening overview', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.goto('/');
  const map = page.locator('.atlas-map-svg');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const [, , overviewRadius] = await mapCamera(map);
  const place = ancientPin;
  await map.locator(`[data-event="${place.id}"] .atlas-pin-core`).click();
  await expect(page.locator('#event-title')).toHaveText(place.title);
  await expect(map).toHaveAttribute('data-mode', 'event');
  await expect.poll(async () => (await mapCamera(map))[2]).toBeGreaterThan(overviewRadius * 2);
});

test('zoom controls reach the deeper map scale without exceeding it', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const map = page.locator('.atlas-map-svg');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const [, , regionalRadius] = await mapCamera(map);
  await page.getByRole('button', { name: 'Globe', exact: true }).click();
  await expect.poll(async () => (await mapCamera(map))[2]).toBeLessThan(regionalRadius * .5);
  const [, , worldRadius] = await mapCamera(map);
  await page.getByRole('button', { name: 'Punjab', exact: true }).click();
  await expect.poll(async () => (await mapCamera(map))[2]).toBe(regionalRadius);

  for (let step = 0; step < 10; step++) await map.press('+');
  await expect.poll(async () => (await mapCamera(map))[2]).toBeCloseTo(worldRadius * 28, 0);
  const maximum = await map.getAttribute('data-camera');

  await page.mouse.move(960, 390);
  await page.mouse.wheel(0, -140);
  await expect(map).toHaveAttribute('data-camera', maximum);
  await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
  await expect(map).not.toHaveAttribute('data-camera', maximum);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(map).toHaveAttribute('data-camera', maximum);
});

test('uses the timeline and follows the Sikh history trail from the event index', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#event-title')).toHaveText(firstStory.title);
  const timeline = page.getByRole('slider', { name: 'Events within the current era' });
  const earlyEvents = history.filter(event => event.era === firstStory.era);
  await expect(page.locator('#timeline-current')).toHaveText(firstStory.date);
  await expect(page.locator('#timeline-end')).toHaveText(earlyEvents.at(-1).date);
  await timeline.press('ArrowRight');
  await expect(page.locator('#event-title')).toHaveText(earlyEvents[1].title);
  await expect(page.locator('#timeline-start')).toHaveText(firstStory.date);
  await expect(page.locator('#timeline-current')).toHaveText(earlyEvents[1].date);

  const launcher = page.getByRole('button', { name: 'Search events' });
  const index = page.getByRole('dialog', { name: 'Explore events' });
  const picker = page.getByRole('combobox', { name: 'Choose historical era' });
  const origins = await picker.isVisible()
    ? picker.locator('option[value="origins"]')
    : page.locator('#eras [data-era="origins"]');
  await launcher.click();
  await expect(index.getByRole('button', { name: 'Follow Sikh trail' })).toBeHidden();
  await index.getByRole('button', { name: 'Sikh trail', exact: true }).click();
  await expect(origins).toBeEnabled();
  await index.getByRole('button', { name: 'Follow Sikh trail' }).click();
  await expect(launcher).toBeFocused();
  await expect(origins).toBeDisabled();
  await expect(page.locator('#era-index')).toBeVisible();

  await launcher.click();
  await expect(index.getByRole('button', { name: 'Sikh trail', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('searchbox').fill('kartarpur corridor');
  await page.getByRole('button', { name: /The Kartarpur Corridor opens/ }).click();
  await expect(page.getByRole('dialog', { name: 'The Kartarpur Corridor opens' })).toBeVisible();
  await expect(page).toHaveURL(/#kartarpur-corridor$/);
  await page.getByRole('button', { name: 'Close story' }).click();
  await expect(launcher).toBeFocused();
  await launcher.click();
  await index.getByRole('button', { name: 'Show full timeline' }).click();
  await expect(origins).toBeEnabled();
  await expect(page.locator('#event-title')).toHaveText(earlyEvents[1].title);
});

test('resets the trail and territory scope at the bare URL while preserving a linked Sikh event', async ({ page }) => {
  await page.goto('/');
  const title = page.locator('#event-title');
  await expect(title).toHaveText(firstStory.title);
  await openMapTools(page);
  const disclosure = page.locator('#territories summary');
  await disclosure.click();
  const scope = page.locator('#all-territories');
  await expect(scope).toBeChecked();
  await scope.uncheck();
  await disclosure.click();

  const search = page.getByRole('button', { name: 'Search events' });
  const index = page.getByRole('dialog', { name: 'Explore events' });
  const trail = index.getByRole('button', { name: 'Sikh trail', exact: true });
  await search.click();
  await trail.click();
  await index.getByRole('button', { name: 'Follow Sikh trail' }).click();
  await expect(title).not.toHaveText(firstStory.title);
  const linkedEvent = await title.textContent();
  const link = page.url();
  await page.reload();
  await expect(page).toHaveURL(link);
  await expect(title).toHaveText(linkedEvent);
  await expect(scope).toBeChecked();
  await search.click();
  await expect(trail).toHaveAttribute('aria-pressed', 'false');

  await page.goto('/');
  await page.reload();
  await expect(title).toHaveText(firstStory.title);
  await expect(scope).toBeChecked();
  await expect(page.getByRole('button', { name: 'Previous event', exact: true })).toBeDisabled();
});

test('reveals the active index filter and recovers from empty results with the keyboard', async ({ page }) => {
  await page.goto('/');
  const launcher = page.getByRole('button', { name: 'Search events' });
  await launcher.click();
  const index = page.getByRole('dialog', { name: 'Explore events' });
  const trailFilter = index.getByRole('button', { name: 'Sikh trail', exact: true });
  await trailFilter.click();
  await expect(trailFilter).toHaveAttribute('aria-pressed', 'true');
  const search = index.getByRole('searchbox');
  await search.fill('Gandhara—Hindus');
  await expect(index.getByRole('status')).toHaveText('No matching events');
  await index.getByRole('button', { name: 'Clear event search and filters' }).click();
  await expect(search).toBeFocused();
  await expect(trailFilter).toHaveAttribute('aria-pressed', 'false');
  await search.fill('Gandhara—Hindus');
  const result = index.getByRole('button', { name: /Gandāra and Hinduš in Persian records/ });
  await search.press('ArrowDown');
  await expect(result).toBeFocused();
  await result.press('Enter');
  await expect(page.locator('#story-title')).toBeFocused();
  await expect(page).toHaveURL(/#darius-indus$/);
  await page.getByRole('button', { name: 'Close story' }).click();
  await expect(launcher).toBeFocused();
});

test('keeps regional scale across the narrow controls breakpoint', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.setViewportSize({ width: 740, height: 900 });
  await page.goto('/');
  const map = page.locator('.atlas-map-svg');
  await expect(map).toHaveAttribute('data-mode', 'region');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const [, , narrowRadius] = await mapCamera(map);

  await page.setViewportSize({ width: 741, height: 900 });
  await expect(map).toHaveAttribute('viewBox', '0 0 741 900');
  const [, , wideRadius] = await mapCamera(map);
  expect(Math.abs(wideRadius - narrowRadius)).toBeLessThan(2);
});

test('frames a landmark, a site, a province, and a river basin at distinct scales', async ({ page }) => {
  await page.goto('/');
  const map = page.locator('.atlas-map-svg');
  await expect(map).toHaveAttribute('data-mode', 'region');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const [, , overviewRadius] = await mapCamera(map);

  async function focus(id) {
    const event = history.find(item => item.id === id);
    await page.goto('/#' + id);
    await expect(page.locator('#event-title')).toHaveText(event.title);
    await expect(map).toHaveAttribute('data-mode', 'event');
    await expect.poll(async () => (await mapCamera(map))[0]).toBeCloseTo(event.coordinates[0], 3);
    const [, latitude, radius] = await mapCamera(map);
    expect(latitude).toBeCloseTo(event.coordinates[1], 3);
    return radius;
  }

  const siteRadius = await focus('harappa-city');
  const landmarkRadius = await focus('wazir-khan-mosque');
  const provinceRadius = await focus('partition-punjab');
  const basinRadius = await focus('indus-waters-treaty');
  expect(basinRadius).toBeGreaterThan(overviewRadius * 1.3);
  expect(provinceRadius).toBeGreaterThan(basinRadius * 1.2);
  expect(siteRadius).toBeGreaterThan(provinceRadius * 1.6);
  expect(landmarkRadius).toBeGreaterThan(siteRadius * 1.6);
  await page.getByRole('button', { name: 'Punjab', exact: true }).click();
  await expect(map).toHaveAttribute('data-mode', 'region');
  await expect.poll(async () => (await mapCamera(map))[2]).toBeCloseTo(overviewRadius, 1);
});

test('centers overseas deep links and uses the event year when playback begins', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  const voyage = history.find(event => event.id === 'komagata-maru');
  await page.goto('/#' + voyage.id);
  const map = page.locator('.atlas-map-svg');
  await expect(map).toHaveAttribute('data-mode', 'event');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const [longitude, latitude, eventRadius] = await mapCamera(map);
  expect(longitude).toBeCloseTo(voyage.coordinates[0], 3);
  expect(latitude).toBeCloseTo(voyage.coordinates[1], 3);
  await page.getByRole('button', { name: 'Globe', exact: true }).click();
  await expect(map).toHaveAttribute('data-mode', 'globe');
  await expect.poll(async () => (await mapCamera(map))[2]).toBeLessThan(eventRadius / 3);

  await page.locator('#territories summary').click();
  await page.getByRole('spinbutton', { name: 'Map year' }).fill('1818');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(page.locator('#territory-title')).toContainText('1818 CE');
  await page.getByRole('button', { name: 'Play timeline', exact: true }).click();
  await expect(page.locator('#territory-title')).toContainText('1914 CE');
  await expect(page.locator('#return-to-story-date')).toBeHidden();
  await expect(map).toHaveAttribute('data-mode', 'playback');
  await page.getByRole('button', { name: 'Pause timeline', exact: true }).click();
});

test('pauses autoplay when exploring the map and keeps an unfinished comparison year', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.clock.install();
  await page.goto('/');
  const play = page.getByRole('button', { name: 'Play timeline', exact: true });
  const map = page.locator('.atlas-map-svg');
  const territoryKey = page.locator('#territories summary');
  const layerMenu = page.locator('#layers summary');
  const year = page.getByRole('spinbutton', { name: 'Map year' });

  await play.click();
  await expect(map).toHaveAttribute('data-mode', 'playback');
  await territoryKey.press('Enter');
  await expect(play).toBeVisible();
  await page.getByRole('combobox', { name: 'Calendar era' }).selectOption('ce');
  await year.fill('1818');
  await layerMenu.click();
  await page.getByRole('checkbox', { name: 'Terrain relief' }).uncheck();
  await territoryKey.click();
  await page.clock.runFor(4200);
  await expect(year).toHaveValue('1818');
  await expect(page.locator('#event-title')).toHaveText(firstStory.title);

  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(page.locator('#territory-title')).toContainText('1818 CE');
  await play.click();
  await map.press('ArrowRight');
  await expect(play).toBeVisible();
  await expect(map).toHaveAttribute('data-mode', 'custom');
  await page.clock.runFor(4200);
  await expect(page.locator('#event-title')).toHaveText(firstStory.title);
});

test('lists dated era events and follows the chronology at a closer playback scale', async ({ page }, testInfo) => {
  await page.clock.install();
  await page.goto('/');
  const map = page.locator('.atlas-map-svg');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const regionalRadius = Number((await map.getAttribute('data-camera')).split(' ')[2]);
  const browse = page.getByRole('button', { name: 'Era events' });
  const index = page.getByRole('dialog', { name: 'Explore events' });
  const firstStop = index.getByRole('button', { name: new RegExp(firstStory.title) });
  await expect(index).toBeHidden();
  await browse.click();
  await expect(index).toBeVisible();
  await expect(index.getByRole('combobox', { name: 'Historical era' })).toHaveValue(firstStory.era);
  await expect(index.locator('#index-list > li')).toHaveCount(history.filter(event => event.era === firstStory.era).length);
  await expect(firstStop).toContainText(firstStory.date);
  if (testInfo.project.name === 'desktop') await screenshot(page, testInfo, 'era-events');
  await page.keyboard.press('Escape');
  await expect(index).toBeHidden();
  await expect(browse).toBeFocused();

  const slider = page.getByRole('slider', { name: 'Events within the current era' });
  const eraEvents = history.filter(event => event.era === firstStory.era);
  const followup = eraEvents[2];
  await slider.evaluate((element, value) => { element.value = value; element.dispatchEvent(new Event('input', { bubbles: true })); }, eraEvents.indexOf(followup));
  await expect(page.locator('#event-title')).toHaveText(followup.title);
  await expect(slider).toHaveAttribute('aria-valuetext', `${followup.date}, ${followup.title}`);
  await expect(page.locator('#timeline-scope')).toContainText(`${eraEvents.indexOf(followup) + 1} of ${eraEvents.length}`);

  await page.getByRole('button', { name: 'Globe', exact: true }).click();
  await page.getByRole('button', { name: 'Play timeline', exact: true }).click();
  await expect(map).toHaveAttribute('data-mode', 'playback');
  const currentCamera = () => mapCamera(map);
  const currentRadius = async () => (await currentCamera())[2];
  await expect.poll(currentRadius).toBeGreaterThan(regionalRadius * 1.3);
  await page.clock.runFor(4200);
  const nextEvent = history[history.indexOf(followup) + 1];
  await expect(page.locator('#event-title')).toHaveText(nextEvent.title);
  await expect(page.locator('#timeline-current')).toHaveText(nextEvent.date);
  await expect(map).toHaveAttribute('data-mode', 'playback');
  await expect.poll(currentRadius).toBeGreaterThan(regionalRadius * 1.3);
  const [longitude, latitude] = await currentCamera();
  expect(longitude).toBeCloseTo(nextEvent.coordinates[0], 3);
  expect(latitude).toBeCloseTo(nextEvent.coordinates[1], 3);

  await browse.press('Enter');
  await expect(index.getByRole('searchbox')).toBeFocused();
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play timeline');
  await page.clock.runFor(4200);
  await expect(page.locator('#event-title')).toHaveText(nextEvent.title);
  await page.keyboard.press('Escape');
  await expect(index).toBeHidden();
  await expect(browse).toBeFocused();
  await expect.poll(currentRadius).toBeGreaterThan(regionalRadius * 1.3);
  if (testInfo.project.name === 'desktop') await screenshot(page, testInfo, 'playback');
});

test('jumps between visible eras and shows credited artwork on illustrated stops', async ({ page }, testInfo) => {
  await page.goto('/');
  const picker = page.getByRole('combobox', { name: 'Choose historical era' });
  if (testInfo.project.name === 'phone') {
    await expect(picker).toHaveValue(firstStory.era);
    await picker.selectOption('khalsa');
    await expect(page.locator('#event-title')).toHaveText(illustratedStory.title);
    await picker.selectOption('origins');
    await expect(page).toHaveURL(/#riwat-tools$/);
    await expect(page.getByRole('slider')).toHaveAccessibleDescription(/Origins · Prehistory–c\. 600 BCE · \d+ of \d+/);
  } else {
    const eraNav = page.getByRole('navigation', { name: 'Historical eras' });
    const origins = eraNav.getByRole('button', { name: /Origins & early cities/ });
    await origins.click();
    await expect(origins).toHaveAttribute('aria-current', 'true');
    await origins.press('ArrowRight');
    const crossroads = eraNav.getByRole('button', { name: /Ancient crossroads/ });
    await expect(crossroads).toBeFocused();
    await expect(crossroads).toHaveAttribute('aria-current', 'true');
    await origins.click();
  }

  const browse = page.getByRole('button', { name: 'Era events' });
  if (testInfo.project.name === 'phone') await browse.tap();
  else await browse.click();
  const index = page.getByRole('dialog', { name: 'Explore events' });
  await expect(index.getByRole('combobox', { name: 'Historical era' })).toHaveValue('origins');
  const harappa = index.getByRole('button', { name: /Life after Indus urbanism/ });
  await harappa.scrollIntoViewIfNeeded();
  await expect(harappa.locator('img')).toHaveAttribute('src', /cemetery-h-pottery\.webp$/);
  await harappa.click();
  await expect(page.locator('#event-title')).toHaveText('Life after Indus urbanism');
  const preview = page.locator('#event-preview img');
  await expect(preview).toHaveAttribute('src', /cemetery-h-pottery\.webp$/);
  await expect.poll(() => preview.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  if (testInfo.project.name === 'desktop') await screenshot(page, testInfo, 'illustrated-entry');
  await expect(page.getByRole('dialog', { name: 'Life after Indus urbanism' })).toBeVisible();
  await expect(page.locator('#image-credit')).toContainText('Avantiputra7');
});

test('renders archival artwork and restores the map after story navigation', async ({ page }, testInfo) => {
  await page.goto('/#' + illustratedStory.id);
  const map = page.locator('.atlas-map-svg');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const [, , overviewRadius] = await mapCamera(map);
  const opener = map.locator('[data-event="' + illustratedStory.id + '"]');
  await opener.press('Enter');

  const story = page.locator('#story');
  await expect(story).toBeVisible();
  await expect(story).toHaveAccessibleName(illustratedStory.title);
  await expect(page.locator('#story-title')).toBeFocused();
  await expect.poll(() => page.locator('#story-scene img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('.story-reading')).toHaveCSS('backdrop-filter', 'none');
  await expect(story).toHaveCSS('background-color', 'rgb(27, 25, 22)');
  await expect(story).toHaveCSS('backdrop-filter', 'none');
  await expect(page.locator('#story-figure #image-credit')).toBeVisible();
  const controls = await story.locator('.story-controls').boundingBox();
  const picture = await story.locator('#story-scene img').boundingBox();
  expect(controls.x >= picture.x + picture.width - 1 || controls.y + controls.height <= picture.y + 1).toBe(true);
  const panel = await story.boundingBox();
  const wide = page.viewportSize().width >= 960;
  await expect(story).toHaveAttribute('data-presentation', wide ? 'side' : 'modal');
  expect(await story.evaluate(element => element.matches(':modal'))).toBe(!wide);
  if (wide) {
    const dock = await page.locator('#chronology').boundingBox();
    expect(panel.width).toBeLessThan(page.viewportSize().width / 2);
    expect(panel.y + panel.height).toBeLessThanOrEqual(dock.y + 1);
    await expect(map).toHaveAttribute('data-mode', 'story');
    await expect.poll(async () => (await mapCamera(map))[2]).toBeGreaterThan(overviewRadius * 1.08);
    const pin = await opener.locator('.atlas-pin-core').boundingBox();
    expect(pin.x).toBeGreaterThan(panel.x + panel.width);
  } else {
    expect(panel.width).toBeGreaterThanOrEqual(page.viewportSize().width - 2);
    expect(panel.height).toBeGreaterThanOrEqual(page.viewportSize().height - 2);
    await story.evaluate(reader => { reader.scrollTop = reader.scrollHeight; });
    const close = await page.getByRole('button', { name: 'Close story' }).boundingBox();
    expect(close.y).toBeGreaterThanOrEqual(0);
    expect(close.y).toBeLessThan(60);
    await story.evaluate(reader => { reader.scrollTop = 0; });
  }
  await screenshot(page, testInfo, 'story');

  if (wide) {
    await page.getByRole('button', { name: 'Era events' }).click();
    const index = page.getByRole('dialog', { name: 'Explore events' });
    await expect(index).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(index).toBeHidden();
    await expect(story).toBeVisible();
    await page.getByRole('button', { name: 'Next event', exact: true }).click();
    await expect(story).toBeVisible();
    await expect(page.locator('#story-title')).not.toHaveText(illustratedStory.title);
    const next = history[history.indexOf(illustratedStory) + 1];
    await expect.poll(async () => (await mapCamera(map))[0]).toBeCloseTo(next.coordinates[0], 3);
    expect((await mapCamera(map))[2]).toBeLessThan(overviewRadius);
  }
  const previousTitle = await page.locator('#story-title').textContent();
  await page.getByRole('button', { name: 'Next story' }).click();
  await expect(page.locator('#story-title')).not.toHaveText(previousTitle);
  await page.keyboard.press('Escape');
  await expect(story).toBeHidden();
  const finalEvent = history.find(event => '#' + event.id === new URL(page.url()).hash);
  await expect.poll(async () => (await mapCamera(map))[0]).toBeCloseTo(finalEvent.coordinates[0], 3);
  await expect(await opener.isVisible() ? opener : map).toBeFocused();
});

test('keeps the current side reader intact and focuses a replacement from search', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.setViewportSize({ width: 1440, height: 650 });
  await page.goto('/#' + illustratedStory.id);
  await page.getByRole('button', { name: 'Read the story' }).click();
  const story = page.locator('#story');
  const sources = story.locator('.story-sources');
  await sources.locator('summary').click();
  await expect(sources).toHaveAttribute('open', '');
  const paragraph = await story.locator('#story-body p').first().elementHandle();
  const scroll = await story.evaluate(reader => {
    reader.scrollTop = 45;
    return reader.scrollTop;
  });
  expect(scroll).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Era events' }).click();
  await expect(page.getByRole('dialog', { name: 'Explore events' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sources).toHaveAttribute('open', '');
  expect(await paragraph.evaluate(node => node.isConnected)).toBe(true);
  expect(await story.evaluate(reader => reader.scrollTop)).toBe(scroll);

  const launcher = page.getByRole('button', { name: 'Search events' });
  await launcher.click();
  const search = page.getByRole('searchbox');
  await search.fill('walton');
  await search.press('Enter');
  await expect(story).toHaveAccessibleName('Walton camp receives refugees arriving in Lahore');
  await expect(page.locator('#story-title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(launcher).toBeFocused();
});

test('fits short entries and keeps adjacent state outlines distinct', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  for (const id of ['sanghol-stupa', 'punjabi-suba']) {
    await page.goto('/#' + id);
    const event = history.find(event => event.id === id);
    await expect(page.locator('#event-title')).toHaveText(event.title);
    await page.getByRole('button', { name: 'Read the entry' }).click();
    const story = page.locator('#story');
    await expect(story).toHaveAccessibleName(event.title);
    await expect(page.locator('#story-figure')).toBeHidden();
    const map = page.locator('.atlas-map-svg');
    await expect.poll(async () => (await mapCamera(map))[0]).toBeCloseTo(event.coordinates[0], 3);
    const panel = await story.boundingBox();
    const footer = await page.locator('.story-footer').boundingBox();
    const dock = await page.locator('#chronology').boundingBox();
    expect(panel.y + panel.height - footer.y - footer.height).toBeLessThan(14);
    expect(dock.y - panel.y - panel.height).toBeGreaterThan(25);
    if (id === 'sanghol-stupa') {
      await screenshot(page, testInfo, 'short-entry');
    } else {
      const punjab = page.locator('[data-polity="Punjab · India"] .atlas-polity-outline');
      const haryana = page.locator('[data-polity="Haryana"] .atlas-polity-outline');
      await expect(punjab).toHaveAttribute('d', /M.+/);
      await expect(haryana).toHaveAttribute('d', /M.+/);
      await expect(punjab).toHaveCSS('stroke-width', '1.25px');
      const punjabColor = await punjab.evaluate(element => getComputedStyle(element).stroke);
      await expect(haryana).not.toHaveCSS('stroke', punjabColor);
      await screenshot(page, testInfo, 'state-outlines');
    }
    await page.getByRole('button', { name: 'Close story' }).click();
  }
});

test('keeps the historical map note smaller than the main reading text', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.goto('/#darius-indus');
  await page.getByRole('button', { name: /^Read the (entry|story)$/ }).click();
  const note = page.locator('#story-note');
  await expect(note).toBeVisible();
  const noteSize = await note.evaluate(element => parseFloat(getComputedStyle(element).fontSize));
  const bodySize = await page.locator('#story-body p').first().evaluate(element => parseFloat(getComputedStyle(element).fontSize));
  expect(noteSize).toBeLessThan(bodySize * .88);
  expect(noteSize).toBeGreaterThanOrEqual(12);
  await note.scrollIntoViewIfNeeded();
  await screenshot(page, testInfo, 'reader-note');
});

test('opens the bundled copy without exterior assets', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  const external = [];
  page.on('request', request => {
    if (/^https?:/i.test(request.url())) external.push(request.url());
  });
  await page.context().setOffline(true);
  await page.goto(new URL('../dist/panjab-history-viz.html', import.meta.url).href);
  await page.getByRole('button', { name: 'Continue to atlas' }).click();
  await expect(page.locator('#event-title')).toHaveText(firstStory.title);
  await expect(page.locator('.atlas-maplibre')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => { location.hash = 'harappa-city'; });
  await expect(page.locator('#event-title')).toHaveText('Harappa becomes a city');
  await page.getByRole('button', { name: 'Read the story' }).click();
  const art = page.locator('#story-scene img');
  await expect.poll(() => art.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await expect(art).toHaveAttribute('src', /^data:image\/webp;base64,/);
  expect(external).toEqual([]);
});

test('opens the public atlas under the GitHub Pages project path', async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.unroute(mapLibreRuntime);
  const base = '/panjab-history-viz/';
  await page.goto(base);
  await page.getByRole('button', { name: 'Continue to atlas' }).click();
  await expect(page.locator('#event-title')).toHaveText(firstStory.title);
  await expect(page.locator('.atlas-maplibre')).toHaveAttribute('data-ready', 'true');
  await page.goto(base + '#' + illustratedStory.id);
  await expect(page.locator('#event-title')).toHaveText(illustratedStory.title);
  await page.getByRole('button', { name: 'Read the story' }).click();
  const art = page.locator('#story-scene img');
  await expect.poll(() => art.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Close story' }).click();
  await page.goto(base + '#partition-punjab');
  await expect(page.locator('#event-title')).toHaveText('Partition cuts across Punjab');
  await page.getByRole('button', { name: 'Read the story' }).click();
  await expect(art).toHaveAttribute('src', /punjab-1941-distribution\.webp$/);
  await expect.poll(() => art.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('#image-credit')).toContainText('U.S. Department of State');
  await expect(page.locator('#image-credit')).toContainText('April 1946');
  await page.getByText('Sources and further reading', { exact: true }).click();
  await expect(page.getByRole('link', { name: /1947 Punjab boundary map/ })).toHaveAttribute('href', /https:\/\/commons\.wikimedia\.org\/wiki\/File:Partition_map_of_Punjab/);
  await page.getByRole('button', { name: 'Close story' }).click();
  await page.goto(base + '#kalibangan-field');
  await page.getByRole('button', { name: 'Read the entry', exact: true }).click();
  await expect(art).toHaveAttribute('src', /kalibangan-mound\.webp$/);
  await expect(page.locator('#image-credit')).toContainText('Mohitnarayanan');
  const excluded = ['duleep-singh.webp', 'kalibangan-excavation.webp', 'khalsa-foundation.webp',
    'partition-train.webp', 'punjab-boundary-1947.webp'];
  for (const asset of excluded) {
    expect((await request.get(base + 'assets/stories/' + asset)).status()).toBe(404);
    expect((await request.get('/assets/stories/' + asset)).status()).toBe(404);
  }
});
