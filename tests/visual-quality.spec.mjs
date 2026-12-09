import { test, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { defaultEventId, history } from '../src/data/chronology.mjs';
import { chapters, journeys } from '../src/data/history-guide.mjs';
import { eraGrade } from '../src/era-grade.mjs';
import { settlements } from '../src/data/map-labels.mjs';
import { territorySnapshot } from '../src/data/territories.mjs';
import { territoryCaption } from '../src/territory-labels.mjs';

const sceneIds = ['harappa-city', 'khalsa-founded', 'misls-take-lahore', 'ranjit-singh-lahore', 'punjab-annexed', 'partition-punjab', 'punjabi-suba'];
const frames = [
  ['opening', '', defaultEventId],
  ...sceneIds.map(id => [id, id, id]),
  ...journeys.map(({ id, stops }) => ['journey-' + id, `tour/journey/${id}/${stops[0]}`, stops[0]]),
  ['guide', 'history/chapters', defaultEventId],
  ['library', 'history/maps', defaultEventId],
];
const baseline = process.env.ATLAS_VISUAL_BASELINE === '1';

async function instrument(page) {
  await page.route('**/src/maplibre-atlas.mjs', async route => {
    const response = await route.fetch();
    const source = (await response.text()).replace("view.dataset.renderer = 'maplibre';", "globalThis.__atlasAuditMap = map;\n  view.dataset.renderer = 'maplibre';");
    await route.fulfill({ response, body: source });
  });
}

async function readFrame(page) {
  return page.evaluate(() => {
    const map = globalThis.__atlasAuditMap;
    const canvas = map.getCanvas().getBoundingClientRect();
    const rect = e => {
      const {left, top, right, bottom} = e.getBoundingClientRect();
      return {left, top, right, bottom};
    };
    const visible = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
      && getComputedStyle(e).opacity !== '0';
    const nodes = selector => [...document.querySelectorAll(selector)].filter(visible);
    const ui = nodes('#event-panel, #chronology, #map-tools, .masthead-actions, .brand, dialog[open], #partition-note, #return-to-story-date, #river-opening')
      .map(e => ({ name: e.id || e.className, ...rect(e) }));
    const nativeSymbols = map.getStyle().layers.filter(layer => layer.type === 'symbol').map(layer => layer.id);
    const collision = map.style.placement?.collisionIndex;
    const nativeLabels = collision ? [collision.grid, collision.ignoredGrid].flatMap(grid =>
      grid.query(0, 0, canvas.width + 200, canvas.height + 200).flatMap(box => {
        const left = box.x1 - 100 + canvas.left, right = box.x2 - 100 + canvas.left;
        const top = box.y1 - 100 + canvas.top, bottom = box.y2 - 100 + canvas.top;
        if (right <= 0 || bottom <= 0 || left >= innerWidth || top >= innerHeight) return [];
        const hits = map.queryRenderedFeatures([(box.x1 + box.x2) / 2 - 100, (box.y1 + box.y2) / 2 - 100], { layers: nativeSymbols });
        const feature = hits[0];
        return [{ id: feature?.properties.id, name: feature?.properties.name ?? feature?.properties.label ?? '(unidentified symbol)',
          kind: feature?.layer.id ?? 'symbol', left, right, top, bottom }];
      })) : [];
    const labels = [
      ...nativeLabels,
      ...nodes('.atlas-ml-pin-label, [data-map-caption]').map(e => ({
        name: e.textContent.trim(), kind: e.dataset.labelKind ?? 'event', source: e.dataset.labelSource, ...rect(e),
      })),
    ];
    const pins = nodes('.atlas-ml-pin-dot, [data-map-dot]').map(e => {
      const button = e.closest('[data-event], [data-map-marker]');
      return { name: button?.getAttribute('aria-label') ?? '', active: button?.getAttribute('aria-current') === 'true',
        labeled: Boolean(button?.querySelector('.atlas-ml-pin-label, [data-map-caption]')), ...rect(e) };
    });
    const circleLayers = ['town-dots', 'territories-point'].filter(id => map.getLayer(id));
    const circles = circleLayers.length ? map.queryRenderedFeatures({ layers: circleLayers }) : [];
    for (const feature of circles) {
      if (feature.geometry.type !== 'Point') continue;
      const {x,y} = map.project(feature.geometry.coordinates);
      const name = feature.properties.name ?? feature.properties.id;
      const r = feature.layer.id === 'town-dots' ? 2 : 4;
      pins.push({ name, active: false, labeled: labels.some(label => label.name === name || label.id === name),
        left: x-r+canvas.left, right:x+r+canvas.left, top:y-r+canvas.top,bottom:y+r+canvas.top });
    }
    const intersects = (a,b) => a.left < b.right-.5 && b.left < a.right-.5 && a.top < b.bottom-.5 && b.top < a.bottom-.5;
    const chrome = nodes('.maplibregl-ctrl-scale,.maplibregl-ctrl-attrib,.atlas-map-scale');
    const truncated = nodes('#eras button, #event-title, .atlas-ml-pin-label, [data-map-caption], .guide-masthead button, .map-year-status')
      .filter(e => e.scrollWidth > e.clientWidth + 1 && !e.closest('[data-allow-truncation]')).map(e => e.textContent.trim());
    const eraWindow = rect(document.querySelector('.era-scroll'));
    for (const label of nodes('#eras button span:first-child')) {
      const box = rect(label);
      if (box.left < eraWindow.left - .5 || box.right > eraWindow.right + .5) truncated.push(label.textContent.trim());
    }
    return {
      labels, pins, zoom: map.getZoom(),
      overlapping: labels.flatMap((label,index) => labels.slice(index+1).filter(other => intersects(label,other)).map(other => label.name+' / '+other.name)),
      pinHits: pins.flatMap(pin => labels.filter(label => intersects(pin,label)).map(label => (pin.name || '(unlabeled pin)')+' / '+label.name)),
      hiddenByUi: labels.flatMap(label => ui.filter(area => intersects(label,area)).map(area => label.name+' / '+area.name)),
      clipped: labels.filter(a => a.left < -.5 || a.top < -.5 || a.right > innerWidth+.5 || a.bottom > innerHeight+.5).map(a => a.name),
      truncated,
      chrome: chrome.map(e => e.className),
      chromeHits: chrome.flatMap(e => labels.filter(label => intersects(rect(e),label)).map(label => label.name)),
      glass: nodes('#atlas .glass').length,
      motion: map.isMoving() ? ['Camera moving'] : document.getAnimations()
        .filter(animation => animation.playState === 'running' && animation.effect.getTiming().duration > 300)
        .map(animation => animation.animationName ?? animation.transitionProperty ?? 'Scripted animation'),
    };
  });
}

function auditMessages(page) {
  const messages = [];
  page.on('pageerror', error => messages.push(error.message));
  page.on('console', message => { if (['warning','error'].includes(message.type())) messages.push(message.text()); });
  return messages;
}

for (const [name, hash, id] of frames) {
  test(`audits label geometry and chrome at ${name}`, async ({ page }, info) => {
    await instrument(page);
    const messages = auditMessages(page);
    await page.goto('/' + (hash ? '#' + hash : ''));
    await page.locator('.atlas-maplibre[data-ready=true]').waitFor();
    await page.waitForFunction(() => globalThis.__atlasAuditMap?.loaded() && !globalThis.__atlasAuditMap.isMoving());
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => !document.querySelector('#event-preview[data-art-state="loading"]'));
    const state = await readFrame(page);
    const year = history.find(event => event.id === id).year;
    const allowedTowns = new Set(settlements.filter(([, , , , from, to = Infinity]) => year >= from && year <= to).map(([name]) => name));
    const allowedPolities = new Set(territorySnapshot(year).territories.flatMap(record => [record.name, territoryCaption(record).title]));
    const invalid = state.labels.filter(label => ((label.kind === 'name-town' || label.source === 'settlement') && !allowedTowns.has(label.name))
      || ((label.kind.startsWith('territory') || label.source === 'territory') && !allowedPolities.has(label.name)
        && label.name !== '(unidentified symbol)'));
    const names = new Map();
    for (const label of state.labels) {
      if (label.name === '(unidentified symbol)') continue;
      const group = names.get(label.name) ?? [];
      group.push(label.kind);
      names.set(label.name, group);
    }
    const duplicates = [...names].filter(([,kinds]) => kinds.length > 1
      && !(kinds.length === 2 && kinds.some(kind => kind === 'name-town' || kind === 'town')
        && kinds.some(kind => kind === 'name-river' || kind === 'river'))).map(([name]) => name);
    const failures = {
      overlap:state.overlapping, pinOnText:state.pinHits, orphanPins:state.pins.filter(p => !p.labeled && !p.active).map(p => p.name || '(unlabeled)'),
      duplicates, clipping:state.clipped, hiddenUnderUi:state.hiddenByUi, invalidDate:invalid.map(a => a.name),
      budget:state.labels.length > (state.zoom < 5 ? 12 : 18) ? [state.labels.length] : [],
      chrome:state.zoom < 5 ? state.chrome : state.chromeHits,
      truncation:state.truncated, glass:state.glass > 4 ? [state.glass] : [],
      console:[...new Set(messages)], motion:state.motion,
    };
    await recordAudit(info, name, failures);
    if (baseline || process.env.ATLAS_VISUAL_CAPTURE === '1') {
      await page.screenshot({ path:info.outputPath(name+'.jpg'),quality:82 });
    }
  });
}

async function recordAudit(info, name, checks) {
  const failures = Object.fromEntries(Object.entries(checks).filter(([, items]) => items.length));
  await writeFile(info.outputPath('quality.json'), JSON.stringify({ name, failures }, null, 2) + '\n');
  if (!baseline) expect(failures).toEqual({});
}

test('audits motion and console while playing and navigating an era and journey', async ({ page }, info) => {
  await instrument(page);
  const messages = auditMessages(page);
  await page.goto('/');
  await page.locator('.atlas-maplibre[data-ready=true]').waitFor();
  await page.getByRole('button', { name: 'Continue to atlas' }).click();
  const opening = await page.locator('#event-title').textContent();
  await page.getByRole('button', { name: 'Play timeline', exact: true }).click();
  await expect(page.locator('#event-title')).not.toHaveText(opening);
  await page.getByRole('button', { name: 'Pause timeline', exact: true }).click();
  const picker = page.getByRole('combobox', { name: 'Choose historical era' });
  if (await picker.isVisible()) await picker.selectOption('crossroads');
  else await page.locator('#eras [data-era="crossroads"]').click();
  await expect(page).toHaveURL(/#hydaspes$/);
  const era = await readFrame(page);
  await page.goto('/#tour/journey/lahore/hujwiri-lahore');
  await page.locator('#guided-next').click();
  await expect(page).toHaveURL(/wazir-khan-mosque$/);
  const journey = await readFrame(page);
  await recordAudit(info, 'play-era-and-journey', {
    console: [...new Set(messages)],
    motion: [...new Set([...era.motion, ...journey.motion])],
  });
});

test('credits are reachable in About without an on-map box', async ({ page }) => {
  await page.goto('/');
  await page.locator('.atlas-maplibre[data-ready=true]').waitFor();
  await expect(page.locator('.maplibregl-ctrl-scale, .maplibregl-ctrl-attrib')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue to atlas' }).click();
  await page.locator('#method').click();
  const guide = page.locator('#atlas-guide[open]');
  await expect(guide.getByRole('link', { name:'NOAA ETOPO 2022' })).toBeVisible();
  await expect(guide.getByRole('link', { name:'Natural Earth shaded relief' })).toBeVisible();
});

test('grades the land and atmosphere across the eight eras while keeping labels legible', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'One viewport is enough to measure the shared relief palette');
  test.setTimeout(65000);
  await instrument(page);
  const messages = [];
  page.on('pageerror', error => messages.push(error.message));
  page.on('console', message => {
    if (['warning', 'error'].includes(message.type())) messages.push(message.text());
  });
  const skyColors = new Set();
  const cardColors = new Set();
  const observations = [];

  for (const [index, chapter] of chapters.entries()) {
    await page.goto('/#' + chapter.cover);
    await expect(page.locator('.atlas-maplibre[data-ready=true]')).toHaveAttribute('data-scene', chapter.cover);
    await page.waitForFunction(era => {
      const map = globalThis.__atlasAuditMap;
      return map.loaded() && !map.isMoving() && map.getSource('era-land').tiles[0].endsWith('era=' + era);
    }, chapter.id);
    await page.evaluate(() => document.fonts.ready);
    const colors = await page.evaluate(() => {
      const map = globalThis.__atlasAuditMap;
      const titles = [...document.querySelectorAll('[data-map-caption]')].filter(node =>
        !node.hidden && getComputedStyle(node).visibility !== 'hidden');
      function luminance(rgb) {
        const linear = rgb.slice(0, 3).map(channel => {
          const color = channel / 255;
          return color <= .04045 ? color / 12.92 : ((color + .055) / 1.055) ** 2.4;
        });
        return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
      }
      const contrast = titles.map(node => {
        const { color, textShadow } = getComputedStyle(node);
        const fill = luminance(color.match(/\d+/g).map(Number));
        const halo = luminance(textShadow.match(/rgba?\(([^)]+)\)/)[1].match(/\d+/g).map(Number));
        return (Math.max(fill, halo) + .05) / (Math.min(fill, halo) + .05);
      });
      return {
        sky: map.getSky()['sky-color'],
        opacity: map.getPaintProperty('era-land', 'raster-opacity'),
        card: getComputedStyle(document.querySelector('#event-panel')).backgroundColor,
        minContrast: Math.min(...contrast),
      };
    });
    expect(colors.opacity).toBe(eraGrade(chapter.id).amount);
    expect(colors.minContrast).toBeGreaterThanOrEqual(4.5);
    skyColors.add(colors.sky);
    cardColors.add(colors.card);
    observations.push({ era: chapter.id, ...colors });
    if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
      await page.screenshot({ path: info.outputPath((index + 1) + '-' + chapter.id + '.jpg'), quality: 84 });
    }
  }
  expect(skyColors.size).toBe(chapters.length);
  expect(cardColors.size).toBe(1);

  // Keep the pixel sample independent of the Guide's illustration choices.
  await page.goto('/#partition-punjab');
  await expect(page.locator('.atlas-maplibre[data-ready=true]')).toHaveAttribute('data-scene', 'partition-punjab');

  const samples = await page.evaluate(() => {
    const map = globalThis.__atlasAuditMap;
    map.jumpTo({ center: [73, 28], zoom: 3, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    return [[77, 27], [65, 17]].map(point => {
      const { x, y } = map.project(point);
      return { x: Math.round(x) - 5, y: Math.round(y) - 5, width: 10, height: 10 };
    });
  });
  await page.waitForFunction(() => globalThis.__atlasAuditMap.loaded());
  async function sample(clip) {
    const bytes = await page.screenshot({ clip });
    return page.evaluate(async png => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), char => char.charCodeAt(0))], { type: 'image/png' }));
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      const averages = [0, 0, 0];
      for (let index = 0; index < data.length; index += 4) {
        for (let channel = 0; channel < 3; channel++) averages[channel] += data[index + channel];
      }
      return averages.map(value => value / (bitmap.width * bitmap.height));
    }, bytes.toString('base64'));
  }

  const before = [];
  for (const clip of samples) before.push(await sample(clip));
  await page.evaluate(() => globalThis.__atlasAuditMap.setLayoutProperty('era-land', 'visibility', 'none'));
  await page.waitForFunction(() => globalThis.__atlasAuditMap.loaded());
  const after = [];
  for (const clip of samples) after.push(await sample(clip));
  const distance = (a, b) => Math.hypot(...a.map((value, channel) => value - b[channel]));
  const landChange = distance(before[0], after[0]);
  const oceanChange = distance(before[1], after[1]);
  expect(landChange).toBeGreaterThan(2);
  expect(oceanChange).toBeLessThan(.5);
  expect(messages).toEqual([]);
  if (process.env.ATLAS_VISUAL_CAPTURE === '1') {
    const report = { eras: observations, landChange, oceanChange, messages };
    await writeFile(info.outputPath('era-grades.json'), JSON.stringify(report, null, 2) + '\n');
  }
});
