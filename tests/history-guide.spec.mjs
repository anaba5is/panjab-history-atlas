import { expect, test } from '@playwright/test';
import { mapPlates, partitionBoundaryPlate } from '../src/data/map-library.mjs';
import { chapters, journeys } from '../src/data/history-guide.mjs';
import { defaultEventId, eras, history } from '../src/data/chronology.mjs';

const defaultEvent = history.find(event => event.id === defaultEventId);
const firstChapter = chapters[0];
const defaultChapter = chapters.find(chapter => chapter.id === defaultEvent.era);
const water = journeys.find(journey => journey.id === 'water');
const eventFor = id => history.find(event => event.id === id);

test('reads a chapter and browses the full era in the event index', async ({ page }, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue to atlas' }).click();
  const map = page.locator('.atlas-maplibre');
  await expect(map).toHaveAttribute('data-camera', /.+/);
  const camera = await map.getAttribute('data-camera');
  await page.getByRole('button', { name: 'Explore history', exact: true }).click();
  const guide = page.getByRole('dialog', { name: 'History guide' });
  await expect(guide).toHaveAttribute('data-presentation', page.viewportSize().width >= 960 ? 'side' : 'modal');
  await expect(guide.getByRole('heading', { level: 2, name: defaultChapter.title })).toBeFocused();
  await expect(page.locator('#event-title')).toHaveText(defaultEvent.title);
  await expect(map).toHaveAttribute('data-camera', camera);
  await guide.getByRole('button', { name: 'Chapters', exact: true }).click();
  await expect(guide.getByRole('heading', { level: 2, name: 'A history of Panjab' })).toBeFocused();
  await expect(guide.locator('.guide-card')).toHaveCount(eras.length);
  const chapter = guide.getByRole('button', { name: new RegExp(firstChapter.title) });
  const seals = chapter.locator('img');
  await expect(seals).toHaveCSS('object-fit', 'contain');
  await expect.poll(() => seals.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await expect.poll(() => guide.locator('.guide-card-image img').evaluateAll(images =>
      images.slice(0, 2).filter(image => image.complete && image.naturalWidth > 0).length
    )).toBe(2);
    await page.screenshot({ path: info.outputPath('guide-seals.jpg'), quality: 85 });
  }
  await chapter.click();
  await expect(page).toHaveURL(new RegExp('#history/chapters/' + firstChapter.id));
  await expect(guide.locator('.guide-stop')).toHaveCount(firstChapter.stops.length);
  await expect(page.locator('#event-title')).toHaveText(defaultEvent.title);
  await expect(map).toHaveAttribute('data-camera', camera);
  await guide.getByRole('button', { name: 'Browse this era' }).click();
  const index = page.getByRole('dialog', { name: 'Explore events' });
  await expect(index).toBeVisible();
  await expect(index.locator('#index-era')).toHaveValue(firstChapter.id);
  await expect(index.locator('#index-list li')).toHaveCount(history.filter(event => event.era === firstChapter.id).length);
});

test('follows a cross-era journey alongside the existing chronology', async ({ page }) => {
  await page.goto('/#history/journeys/' + water.id);
  const guide = page.getByRole('dialog', { name: 'History guide' });
  await guide.getByRole('button', { name: 'Follow on the map' }).click();
  const guided = page.locator('#guided-tour');
  await expect(guided.getByRole('heading', { name: water.title })).toBeVisible();
  await guided.getByRole('button', { name: 'Begin journey' }).press('Enter');
  const timeline = page.getByRole('region', { name: 'Historical timeline' });
  const assertControlsAboveTimeline = () => expect.poll(async () => {
    const journeyBox = await guided.boundingBox();
    const timelineBox = await timeline.boundingBox();
    return journeyBox && timelineBox ? journeyBox.y + journeyBox.height - timelineBox.y : Infinity;
  }).toBeLessThanOrEqual(1);
  await expect(guided).toBeVisible();
  await expect(page.locator('#event-summary')).toBeHidden();
  await expect(guided.locator('#guided-caption')).toBeVisible();
  await expect(timeline).toBeVisible();
  await assertControlsAboveTimeline();
  await expect(timeline.getByRole('button', { name: 'Era events' })).toBeVisible();
  await expect(timeline.getByRole('button', { name: /Sikh trail|Sikh history trail/ })).toHaveCount(0);
  await expect(guided.locator('#guided-position')).toHaveText(`1 of ${water.stops.length}`);
  await expect(page.locator('#event-title')).toHaveText(eventFor(water.stops[0]).title);
  await expect(guided.getByRole('button', { name: 'Previous guided stop' })).toBeDisabled();
  await guided.getByRole('button', { name: 'Next guided stop' }).click();
  const second = eventFor(water.stops[1]);
  await expect(page.locator('#event-title')).toHaveText(second.title);
  await expect(page.locator('#guided-caption')).toHaveText(water.captions[second.id]);
  await expect(timeline.locator('#timeline-current')).toHaveText(second.date);
  const eraEvents = history.filter(event => event.era === second.era);
  const slider = timeline.getByRole('slider', { name: 'Events within the current era' });
  await expect(slider).toHaveValue(String(eraEvents.indexOf(second)));
  await expect(page.locator('.atlas-maplibre')).toHaveAttribute('data-mode', 'playback');
  await expect(page).toHaveURL(new RegExp(`#tour/journey/${water.id}/${second.id}`));
  await page.reload();
  await expect(guided.locator('#guided-position')).toHaveText(`2 of ${water.stops.length}`);
  await expect(page.locator('#event-title')).toHaveText(second.title);
  await assertControlsAboveTimeline();
  await guided.getByRole('button', { name: 'Read overview' }).click();
  await expect(guide.getByRole('heading', { name: water.title })).toBeVisible();
  await guide.getByRole('button', { name: 'Follow on the map' }).click();
  await expect(guided.locator('#guided-position')).toHaveText(`2 of ${water.stops.length}`);
  await expect(guided.getByRole('button', { name: 'Read overview' })).toBeFocused();
  await guided.getByRole('button', { name: 'Exit guided map' }).click();
  await expect(guided).toBeHidden();
  await expect(timeline).toBeVisible();
  await expect(page).toHaveURL(new RegExp('#' + second.id + '$'));

  await page.goto(`/#tour/journey/${water.id}/${second.id}`);
  await expect(guided).toBeVisible();
  const next = history[history.indexOf(second) + 1];
  await timeline.getByRole('button', { name: 'Next event', exact: true }).click();
  await expect(guided).toBeHidden();
  await expect(page.locator('#event-title')).toHaveText(next.title);
  await expect(timeline.locator('#timeline-current')).toHaveText(next.date);
  await expect(page).toHaveURL(new RegExp('#' + next.id + '$'));
});

test('reads each story in the order of its guided journey', async ({ page }) => {
  await page.goto(`/#tour/journey/${water.id}/${water.stops[0]}`);
  await expect(page.locator('#guided-position')).toHaveText(`1 of ${water.stops.length}`);
  await page.locator('#read').click();
  const reader = page.locator('#story');
  const title = reader.getByRole('heading', { level: 2 });
  const previous = reader.getByRole('button', { name: 'Previous story' });
  const next = reader.getByRole('button', { name: 'Next story' });
  await expect(previous).toBeDisabled();
  await expect(reader.locator('#story-progress')).toHaveText(`${water.title} · 1 of ${water.stops.length}`);

  await next.press('Enter');
  await expect(title).toHaveText(eventFor(water.stops[1]).title);
  await expect(title).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`#tour/journey/${water.id}/${water.stops[1]}$`));
  await expect(reader.locator('#story-progress')).toHaveText(`${water.title} · 2 of ${water.stops.length}`);
  await previous.press('Enter');
  await expect(title).toHaveText(eventFor(water.stops[0]).title);
  await expect(previous).toBeDisabled();

  const last = water.stops.at(-1);
  await page.goto(`/#tour/journey/${water.id}/${last}`);
  await expect(reader).toBeHidden();
  await page.locator('#read').click();
  await expect(title).toHaveText(eventFor(last).title);
  await expect(reader.locator('#story-progress')).toHaveText(`${water.title} · ${water.stops.length} of ${water.stops.length}`);
  await expect(next).toBeDisabled();
  await reader.getByRole('button', { name: 'Close story' }).click();
  await expect(page.locator('#guided-position')).toHaveText(`${water.stops.length} of ${water.stops.length}`);
  await expect(page.getByRole('button', { name: 'Finish journey' })).toBeVisible();
});

test('returns from a Guide story to the same stop and reading position', async ({ page }, info) => {
  const phone = info.project.name.startsWith('phone');
  const narrow = info.project.name === 'phone';
  if (narrow) await page.setViewportSize({ width: 320, height: 740 });
  const [tab, entry, back] = phone ? ['journeys', water, 'Back to journey'] : ['chapters', firstChapter, 'Back to chapter'];
  const route = `#history/${tab}/${entry.id}`;
  const lastStop = eventFor(entry.stops.at(-1));
  const launchedFromMap = info.project.name === 'desktop';
  const previousHash = '#' + entry.stops[0];
  await page.goto('/' + (launchedFromMap ? previousHash : route));
  if (launchedFromMap) {
    await expect(page.locator('.atlas-maplibre[data-ready="true"]')).toBeVisible();
    await page.getByRole('button', { name: 'Explore history', exact: true }).press('Enter');
  }
  const guide = page.getByRole('dialog', { name: 'History guide' });
  const read = guide.getByRole('button', { name: 'Read ' + lastStop.title, exact: true });
  const scroll = guide.locator('.guide-scroll');
  await read.scrollIntoViewIfNeeded();
  const position = await scroll.evaluate(node => node.scrollTop);
  const historyLength = await page.evaluate(() => window.history.length);
  expect(position).toBeGreaterThan(0);

  if (phone) await read.tap();
  else await read.press('Enter');
  const story = page.getByRole('dialog', { name: lastStop.title });
  await expect(story).toBeVisible();
  await expect(guide).toBeHidden();
  const returnToGuide = story.getByRole('button', { name: back });
  if (launchedFromMap) {
    const pin = page.locator(`.atlas-maplibre button[data-event="${lastStop.id}"][aria-current="true"]`);
    await expect(pin).toBeVisible();
    await pin.press('Enter');
    await expect(returnToGuide).toBeVisible();
  }
  if (narrow) {
    const bounds = await Promise.all([
      returnToGuide.boundingBox(),
      story.getByRole('button', { name: 'View map', exact: true }).boundingBox(),
      story.getByRole('button', { name: 'Close story' }).boundingBox(),
    ]);
    for (const [index, box] of bounds.entries()) {
      expect(box.x).toBeGreaterThanOrEqual(index ? bounds[index - 1].x + bounds[index - 1].width : 0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y).toBe(bounds[0].y);
    }
  }
  if (phone) await returnToGuide.tap();
  else await returnToGuide.press('Enter');
  await expect(story).toBeHidden();
  await expect(guide.getByRole('heading', { level: 2, name: entry.title })).toBeVisible();
  await expect(read).toBeFocused();
  await expect(page).toHaveURL(new RegExp(route + '$'));
  await expect.poll(async () => Math.abs(await scroll.evaluate(node => node.scrollTop) - position)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => window.history.length)).toBe(historyLength);

  if (launchedFromMap) {
    await page.goBack();
    await expect(guide).toBeHidden();
    await expect(page).toHaveURL(new RegExp(previousHash + '$'));
    await page.goForward();
    await expect(read).toBeVisible();
  }

  await read.press('Enter');
  await story.getByRole('button', { name: 'Close story' }).press('Enter');
  await expect(story).toBeHidden();
  await expect(guide).toBeHidden();
  await expect(page).toHaveURL(new RegExp('#' + lastStop.id + '$'));
});

test('inspects a credited archival map and opens a dated globe snapshot', async ({ page }) => {
  await page.goto('/panjab-history-viz/#history/maps');
  const guide = page.getByRole('dialog', { name: 'History guide' });
  await guide.getByRole('button', { name: /Panjab in 1765/ }).click();
  await expect(guide.getByRole('link', { name: 'View original source' })).toHaveAttribute('href', /India1765and1805b\.jpg#filehistory$/);
  await expect(guide.locator('figure img')).toHaveAttribute('src', /panjab-in-1765\.webp$/);
  await expect(guide.locator('figcaption')).toContainText('J. G. Bartholomew');
  await expect.poll(() => guide.locator('figure img').evaluate(image => image.naturalWidth)).toBe(414);
  await guide.getByRole('button', { name: 'Back to maps' }).click();
  const partition = guide.getByRole('button', { name: /Lines drawn across Panjab/ });
  await partition.click();
  await expect(guide.getByRole('heading', { name: 'Lines drawn across Panjab' })).toBeFocused();
  await expect(guide.getByRole('link', { name: 'View source image' })).toHaveAttribute('href', partitionBoundaryPlate.url);
  await expect(guide.locator('figure img')).toHaveCount(0);
  await guide.getByRole('button', { name: 'Back to maps' }).click();
  await expect(partition).toBeFocused();
  await guide.getByRole('button', { name: /Punjab, Haryana and Chandigarh/ }).click();
  if (page.viewportSize().width >= 960) {
    await expect(guide).toBeVisible();
    await expect(page).toHaveURL(/#history\/maps$/);
  } else await expect(guide).toBeHidden();
  await expect(page.locator('#event-title')).toHaveText(eventFor('punjabi-suba').title);
  await expect(page.locator('#territory-title')).toContainText('1966');
  await expect(page.locator('#territories')).toHaveAttribute('open', '');
});

test('keeps the globe interactive beside an open chapter', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('phone'), 'The reading pane docks only on wide screens');
  await page.goto('/#history/chapters/' + firstChapter.id);
  const guide = page.getByRole('dialog', { name: 'History guide' });
  const map = page.locator('.atlas-maplibre');
  await expect(guide).not.toHaveJSProperty('open', false);
  expect(await guide.evaluate(element => element.matches(':modal'))).toBe(false);
  await expect(page.locator('#map')).toHaveCSS('filter', 'brightness(0.62) saturate(0.75) contrast(0.7)');
  await expect(map.locator('.atlas-label-plane')).toHaveCSS('opacity', '0.42');
  await expect(page.locator('#map-tools')).toHaveCSS('opacity', '0.42');
  const play = page.getByRole('button', { name: 'Play timeline' });
  const chronology = page.getByRole('region', { name: 'Historical timeline' });
  await expect(chronology).toHaveCSS('opacity', '0.58');
  await expect(play).toHaveCSS('color', 'rgb(185, 180, 173)');
  await play.focus();
  await expect(chronology).toHaveCSS('opacity', '1');
  await expect(play).toHaveCSS('color', 'rgb(233, 169, 87)');
  await guide.getByRole('button', { name: 'Chapters', exact: true }).focus();
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: testInfo.outputPath('chapter subdued.jpg'), quality: 85 });
  }
  const visiblePins = map.locator('.atlas-ml-pin:visible');
  await expect(visiblePins).toHaveCount(0);
  const stop = eventFor(firstChapter.stops.at(-1));
  await guide.getByRole('button', { name: `Show ${stop.title} on the map` }).click();
  await expect(guide).toBeVisible();
  await expect(page.locator('#event-title')).toHaveText(stop.title);
  await expect(page).toHaveURL(new RegExp(`#history/chapters/${firstChapter.id}$`));
  const pin = map.locator(`[data-event="${stop.id}"]`);
  await expect(pin).toBeVisible();
  await expect(page.locator('#map')).toHaveCSS('filter', 'brightness(0.76) saturate(0.83)');
  await expect(map.locator('.atlas-label-plane')).toHaveCSS('opacity', '0.54');
  await expect(page.locator('#map-tools')).toHaveCSS('opacity', '1');
  await expect(chronology).toHaveCSS('opacity', '1');
  await expect(play).toHaveCSS('color', 'rgb(233, 169, 87)');
  await expect.poll(async () => {
    const pinBox = await pin.boundingBox();
    const paneBox = await guide.boundingBox();
    return pinBox && paneBox ? pinBox.x - (paneBox.x + paneBox.width) : -Infinity;
  }).toBeGreaterThan(0);
  const camera = await map.getAttribute('data-camera');
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(map).not.toHaveAttribute('data-camera', camera);
  await expect(guide).toBeVisible();
  await guide.getByRole('button', { name: 'Maps', exact: true }).click();
  await expect(visiblePins).toHaveCount(0);
  await expect(page.locator('#map-tools')).toHaveCSS('opacity', '0.42');
  await expect(chronology).toHaveCSS('opacity', '0.58');
  await expect(play).toHaveCSS('color', 'rgb(185, 180, 173)');
  await expect(page.locator('#map')).toHaveCSS('filter', 'brightness(0.62) saturate(0.75) contrast(0.7)');
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    const previews = guide.locator('.map-library-thumbnail');
    await expect.poll(() => previews.evaluateAll(images =>
      images.slice(0, 2).filter(image => image.complete && image.naturalWidth > 0).length
    )).toBe(2);
    await page.screenshot({ path: testInfo.outputPath('archive subdued.jpg'), quality: 85 });
  }
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(chronology).toHaveCSS('opacity', '1');
  await expect(play).toHaveCSS('color', 'rgb(233, 169, 87)');
  await expect(page.locator('#map')).toHaveCSS('filter', 'none');
});

test('links to the Partition plate from the standalone atlas', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'One browser is enough to verify the standalone package');
  await page.goto('/panjab-history-viz.html#history/maps');
  const guide = page.getByRole('dialog', { name: 'History guide' });
  await guide.getByRole('button', { name: /Panjab in 1765/ }).click();
  const plate = guide.locator('figure img');
  await expect(plate).toHaveAttribute('src', /^data:image\/webp;base64,/);
  await expect.poll(() => plate.evaluate(image => image.naturalWidth)).toBe(414);
  await expect(guide.locator('figcaption')).toContainText('J. G. Bartholomew');
  await guide.getByRole('button', { name: 'Back to maps' }).click();
  await guide.getByRole('button', { name: /Lines drawn across Panjab/ }).click();
  await expect(guide.getByRole('link', { name: 'View source image' })).toHaveAttribute('href', partitionBoundaryPlate.url);
  await expect(plate).toHaveCount(0);
  await page.goto('/panjab-history-viz.html#partition-punjab');
  await page.getByRole('button', { name: 'Read the story' }).click();
  const illustration = page.locator('#story-scene img');
  await expect(illustration).toHaveAttribute('src', /^data:image\/webp;base64,/);
  await expect.poll(() => illustration.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('#image-credit')).toContainText('April 1946');
});

test('keeps the first chapter choices above the fold beside the map and in landscape', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'The portrait guide uses its own reading layout');
  await page.goto('/#history/chapters');
  const guide = page.getByRole('dialog', { name: 'History guide' });
  await expect(guide).toBeVisible();
  const landscape = info.project.name === 'phone-landscape';
  if (landscape) await expect(page.locator('.masthead')).toHaveCSS('visibility', 'hidden');
  await page.evaluate(() => document.fonts.ready);
  const scroll = guide.locator('.guide-scroll');
  const viewport = await scroll.boundingBox();
  const frontispiece = guide.locator('.guide-frontispiece');
  await expect(frontispiece.getByRole('link', { name: 'Imperial Gazetteer of India, 1909' })).toHaveAttribute('href', /Punjab_1909\.jpg$/);
  await expect(frontispiece.getByRole('link', { name: 'Rights information' })).toBeVisible();
  const chapterCount = landscape ? 4 : 2;
  for (const chapter of chapters.slice(0, chapterCount)) {
    const button = guide.getByRole('button', { name: new RegExp(chapter.title) });
    const image = button.locator('img');
    await expect(image).toHaveJSProperty('complete', true);
    await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
    const title = button.locator('.guide-card-title');
    await expect(title).toHaveText(chapter.title);
    const box = await title.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(viewport.y);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.y + viewport.height);
    const bounds = await button.boundingBox();
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.y + viewport.height);
  }
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('guide-first-fold.jpg'), quality: 85 });
  }
  if (landscape) {
    await page.keyboard.press('Escape');
    await expect(page.locator('.masthead')).toHaveCSS('visibility', 'visible');
  }
});

test('shows the first archive titles and previews above the compact fold', async ({ page }, info) => {
  test.skip(!['tablet', 'phone-landscape'].includes(info.project.name), 'These layouts have compact plate grids');
  await page.goto('/#history/maps');
  const guide = page.getByRole('dialog', { name: 'History guide' });
  await expect(guide).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const viewport = await guide.locator('.guide-scroll').boundingBox();
  const tablet = info.project.name === 'tablet';
  if (!tablet) await expect(page.locator('.masthead')).toHaveCSS('visibility', 'hidden');
  for (const plate of mapPlates.slice(0, tablet ? 4 : 3)) {
    const button = guide.getByRole('button', { name: new RegExp(plate.title) });
    const title = button.locator('.map-library-card-title');
    const image = button.locator('img');
    await expect(title).toHaveText(plate.title);
    await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
    if (tablet) expect((await image.boundingBox()).height).toBeGreaterThanOrEqual(86);
    else {
      await expect(image).toHaveCSS('object-fit', 'contain');
      expect((await image.boundingBox()).height).toBeGreaterThanOrEqual(106);
    }
    const bounds = await title.boundingBox();
    expect(bounds.y).toBeGreaterThanOrEqual(viewport.y);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.y + viewport.height);
  }
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('library-first-fold.jpg'), quality: 85 });
  }

  const first = guide.getByRole('button', { name: /Panjab in 1765/ });
  await first.click();
  await expect(guide.getByRole('heading', { name: 'Panjab in 1765' })).toBeFocused();
  await guide.getByRole('button', { name: 'Back to maps' }).click();
  await expect(first).toBeFocused();
});

test('fits each journey title and step controls at tablet and landscape sizes', async ({ page }, info) => {
  test.skip(!['tablet', 'phone-landscape'].includes(info.project.name), 'These sizes use the wide and short journey headers');
  for (const journey of journeys) {
    const id = journey.id;
    await page.goto('/#tour/journey/' + id + '/' + journey.stops[0]);
    const guided = page.locator('#guided-tour');
    const title = guided.locator('#guided-title');
    await expect(title).toHaveText(journey.title);
    const overview = guided.getByRole('button', { name: 'Read overview' });
    await expect(overview).toBeVisible();
    const titleBox = await title.boundingBox();
    const footer = await guided.boundingBox();
    const nextBox = await guided.getByRole('button', { name: 'Next guided stop' }).boundingBox();
    const dock = await page.locator('#chronology').boundingBox();
    if (info.project.name === 'tablet') {
      expect(titleBox.width).toBeGreaterThanOrEqual(footer.width - 16);
      expect(titleBox.y + titleBox.height).toBeLessThan(nextBox.y);
    } else {
      const count = await guided.locator('#guided-position').boundingBox();
      expect(titleBox.y + titleBox.height).toBeLessThanOrEqual(count.y + 1);
      expect(titleBox.x + titleBox.width).toBeLessThan(nextBox.x);
      expect(nextBox.y - (await overview.boundingBox()).y).toBeLessThan(8);
      expect(nextBox.width).toBeGreaterThanOrEqual(44);
      expect(nextBox.height).toBeGreaterThanOrEqual(44);
      if (['water', 'lahore', 'punjabi-words'].includes(id)) {
        const panel = await page.locator('#event-panel').boundingBox();
        const caption = await guided.locator('#guided-caption').boundingBox();
        const date = await page.locator('#event-date').boundingBox();
        expect(Math.round(titleBox.y - panel.y)).toBeGreaterThanOrEqual(9);
        expect(titleBox.height).toBeLessThan(18);
        expect(date.y - caption.y - caption.height).toBeGreaterThanOrEqual(8);
      }
    }
    expect(footer.y + footer.height).toBeLessThanOrEqual(dock.y);
    if (id === 'water') {
      await expect(guided.locator('#guided-caption')).toBeVisible();
      await expect(guided.locator('#guided-caption')).toContainText('Ravi floodplain');
    }
    if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
      await page.screenshot({ path: info.outputPath(id + '-full-title.jpg'), quality: 85 });
    }
  }
});

test('keeps the journey header ahead of the event details on a portrait phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Portrait uses the compact journey sheet');
  for (const journey of journeys) {
    await page.goto('/#tour/journey/' + journey.id + '/' + journey.stops[0]);
    const panel = page.locator('#event-panel');
    const controls = panel.locator('#guided-tour');
    await expect(controls.locator('#guided-title')).toHaveText(journey.title);
    await page.evaluate(() => document.fonts.ready);
    await expect(panel.locator('#event-handle')).toBeHidden();
    await expect(panel.getByRole('button', { name: /Read the (story|entry)/ })).toBeVisible();
    const overview = controls.getByRole('button', { name: 'Read overview' });
    await overview.focus();
    await page.keyboard.press('Tab');
    await expect(controls.getByRole('button', { name: 'Previous guided stop' })).toBeFocused();
    const header = await controls.boundingBox();
    const details = await panel.locator('.event-details').boundingBox();
    const card = await panel.boundingBox();
    const dock = await page.locator('#chronology').boundingBox();
    expect(header.y + header.height).toBeLessThanOrEqual(details.y + 1);
    expect(card.y + card.height).toBeLessThanOrEqual(dock.y);
    expect(card.height).toBeLessThanOrEqual(270);
    if (journey.id === 'water') {
      expect((await controls.locator('#guided-title').boundingBox()).height).toBeLessThanOrEqual(20);
    }
    if (journey.id === 'punjabi-words') {
      const art = panel.locator('#event-preview[data-art-state=ready] img');
      await expect(art).toBeVisible();
      expect((await art.boundingBox()).width).toBeGreaterThanOrEqual(120);
    }
    if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
      await page.screenshot({ path: info.outputPath(journey.id + '-portrait-journey.jpg'), quality: 85 });
    }
  }
});

test('keeps both event actions intact beneath the landscape journey header', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-landscape', 'These journey titles used to clip the landscape action row');
  const archives = {
    'punjabi-words': /pakpattan-shrine\.webp$/,
    'sikh-places': /kartarpur-sahib\.webp$/,
    water: /harappan-seal\.webp$/,
  };
  for (const id of ['border', 'punjabi-words', 'sikh-places', 'water']) {
    const journey = journeys.find(item => item.id === id);
    await page.goto('/#tour/journey/' + id + '/' + journey.stops[0]);
    const panel = page.locator('#event-panel');
    const guided = panel.locator('#guided-tour');
    await expect(guided.locator('#guided-title')).toHaveText(journey.title);
    const header = await guided.boundingBox();
    const card = await panel.boundingBox();
    const dock = await page.locator('#chronology').boundingBox();
    const actions = panel.locator('.event-actions');
    for (const action of [actions.getByRole('button', { name: /Read the (story|entry)/ }), actions.getByRole('button', { name: 'Explore history' })]) {
      await expect(action).toBeVisible();
      const bounds = await action.boundingBox();
      expect(bounds.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(card.y + card.height + 1);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(dock.y);
    }
    if (archives[id]) {
      const art = panel.locator('#event-preview[data-art-state=ready] img');
      await expect(art).toBeVisible();
      await expect(art).toHaveAttribute('src', archives[id]);
      if (id === 'water') {
        await expect(art).toHaveCSS('scale', '1.12');
        const preview = await panel.locator('#event-preview').boundingBox();
        expect(preview.width).toBeGreaterThan(114);
        expect(preview.width / preview.height).toBeCloseTo(2, 2);
        expect((await panel.getByRole('heading', { name: 'Harappa becomes a city' }).boundingBox()).height).toBeLessThan(26);
        expect(card.height).toBeLessThan(220);
      }
    }
    if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
      await page.screenshot({ path: info.outputPath(id + '-landscape-journey.jpg'), quality: 85 });
    }
  }
});

test('keeps both second-row archive titles in the initial tablet view', async ({ page }, info) => {
  test.skip(info.project.name !== 'tablet', 'Tablet has the narrow side archive');
  await page.goto('/#history/maps');
  const guide = page.getByRole('dialog', { name: 'History guide' });
  await expect(guide).toHaveAttribute('data-presentation', 'side');
  await page.evaluate(() => document.fonts.ready);
  const viewport = await guide.locator('.guide-scroll').boundingBox();
  for (const plate of mapPlates.slice(2, 4)) {
    const title = guide.getByRole('button', { name: new RegExp(plate.title) }).locator('.map-library-card-title');
    await expect(title).toHaveText(plate.title);
    const bounds = await title.boundingBox();
    expect(bounds.y).toBeGreaterThanOrEqual(viewport.y);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.y + viewport.height);
  }
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    await page.screenshot({ path: info.outputPath('tablet-archive-rows.jpg'), quality: 85 });
  }
});
