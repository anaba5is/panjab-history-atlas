import assert from 'node:assert/strict';
import { open, stat } from 'node:fs/promises';
import { borders, bounds, rivers } from '../assets/map-geometry.mjs';
import { artwork } from '../src/artwork.mjs';
import { defaultEventId, eras, history, isSikhEvent } from '../src/data/chronology.mjs';
import { eventScopes } from '../src/data/event-framing.mjs';
import { chapters, journeys } from '../src/data/history-guide.mjs';
import { mapPlates, mapSnapshots } from '../src/data/map-library.mjs';
import { riverNames, worldLabels } from '../src/data/map-labels.mjs';
import { territorySnapshot } from '../src/data/territories.mjs';
import { createEventSearch } from '../src/event-index.mjs';
import { riverLabelAnchors, wrapLongitude } from '../src/globe-path.mjs';
import { mapSources } from '../src/map.mjs';

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const categories = new Set(['culture', 'faith', 'power', 'society']);
const watercourses = ['Indus', 'Jhelum', 'Chenab', 'Ravi', 'Beas', 'Sutlej', 'Panjnad'];
const [west, south, east, north] = bounds;
const eventsById = new Map();
const eraPositions = new Map();
const eraCounts = new Map();
const eventYears = new Set();

function checkText(value, label) {
  assert(typeof value === 'string' && value.trim().length > 0, `${label} must contain text`);
}

function checkSource(source, label) {
  assert(source && typeof source === 'object', `${label} must be a source object`);
  checkText(source.title, `${label} title`);
  checkText(source.url, `${label} URL`);
  let url;
  assert.doesNotThrow(() => { url = new URL(source.url); }, `${label} must have a valid URL`);
  assert(url.protocol === 'https:' && !url.username && !url.password, `${label} must use a public HTTPS URL`);
}

function validCoordinates(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length !== 2 || !coordinates.every(Number.isFinite)) return false;
  const [longitude, latitude] = coordinates;
  return Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90;
}

function boundaryIncludes(polygons, [longitude, latitude]) {
  return polygons.some(polygon => polygon.some(ring => ring.slice(1).some(([endX, endY], index) => {
    const [startX, startY] = ring[index];
    const dx = endX - startX;
    const dy = endY - startY;
    const fraction = ((longitude - startX) * dx + (latitude - startY) * dy) / (dx * dx + dy * dy || 1);
    const along = Math.max(0, Math.min(1, fraction));
    return Math.hypot(longitude - startX - along * dx, latitude - startY - along * dy) <= 0.001;
  })));
}

async function checkWebP(relativePath) {
  const url = new URL(relativePath, import.meta.url);
  const { size } = await stat(url);
  assert(size > 12, `${relativePath} must contain image data`);
  const file = await open(url, 'r');
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    assert.equal(bytesRead, header.length, `${relativePath} has an incomplete header`);
    assert.equal(header.toString('ascii', 0, 4), 'RIFF', `${relativePath} is missing its RIFF signature`);
    assert.equal(header.toString('ascii', 8, 12), 'WEBP', `${relativePath} must be a WebP image`);
  } finally {
    await file.close();
  }
}

for (const [position, era] of eras.entries()) {
  assert(slug.test(era.id) && !eraPositions.has(era.id), `Invalid or duplicate era ID: ${era.id}`);
  checkText(era.title, `${era.id} title`);
  checkText(era.span, `${era.id} span`);
  eraPositions.set(era.id, position);
  eraCounts.set(era.id, 0);
}

let previousYear = -Infinity;
let previousEra = -1;
for (const event of history) {
  const { id, year, era, coordinates } = event;
  assert(typeof id === 'string' && slug.test(id) && !eventsById.has(id), `Invalid or duplicate event ID: ${id}`);
  eventsById.set(id, event);
  assert(Number.isInteger(year) && year !== 0 && year >= previousYear, `${id} has an invalid or out-of-order year`);
  previousYear = year;
  eventYears.add(year);
  const eraPosition = eraPositions.get(era);
  assert(eraPosition !== undefined && eraPosition >= previousEra, `${id} has an unknown or out-of-order era: ${era}`);
  previousEra = eraPosition;
  eraCounts.set(era, eraCounts.get(era) + 1);
  assert(categories.has(event.category), `${id} has an unknown category: ${event.category}`);

  for (const field of ['title', 'date', 'place', 'summary']) checkText(event[field], `${id} ${field}`);
  assert(Array.isArray(event.body) && event.body.length > 0, `${id} must have a body`);
  for (const paragraph of event.body) checkText(paragraph, `${id} body paragraph`);
  assert(Array.isArray(event.sources) && event.sources.length > 0, `${id} must cite at least one source`);
  for (const [index, source] of event.sources.entries()) checkSource(source, `${id} source ${index + 1}`);
  for (const flag of ['featured', 'sikh']) {
    if (flag in event) assert(typeof event[flag] === 'boolean', `${id} ${flag} must be boolean`);
  }

  assert(validCoordinates(coordinates), `${id} must have a longitude and latitude within Earth’s geographic range`);
  const [longitude, latitude] = coordinates;
  const outsideRegion = longitude < west || longitude > east || latitude < south || latitude > north;
  if (outsideRegion || event.mapNote !== undefined) checkText(event.mapNote, `${id} map note`);
  if (event.sikh) assert(isSikhEvent(event), `${id} should appear on the Sikh history trail`);
}

for (const [era, count] of eraCounts) assert(count > 0, `Era ${era} must contain at least one event`);

const framingScopes = new Set(['basin', 'regional', 'district', 'landmark']);
for (const [id, scope] of eventScopes) {
  assert(eventsById.has(id), `Camera framing references an unknown event: ${id}`);
  assert(framingScopes.has(scope), `Unknown camera framing ${scope} for ${id}`);
}

const firstEvent = eventsById.get(defaultEventId);
assert.equal(firstEvent, history[0], 'The atlas must open at the beginning of the chronology');
assert.equal(firstEvent.era, 'origins', 'The atlas must open in the Origins era');
const trail = history.filter(isSikhEvent);
assert(!trail.includes(firstEvent), 'The first chronological stop must be outside the Sikh history trail');
assert(trail.length > 1 && trail.length < history.length, 'The Sikh history trail must be a navigable subset of the chronology');

const searchEvents = createEventSearch(history, eras, isSikhEvent);
assert.deepEqual(searchEvents(), history, 'The unfiltered event index must retain chronological order');
assert.deepEqual(searchEvents({ trail: true }), trail, 'The index trail must match the timeline trail');
assert.deepEqual(searchEvents({ query: 'Gandhara—Hindus' }).map(event => event.id), ['darius-indus']);
for (const query of ['2,600 B.C.', '2600BCE']) {
  assert.equal(searchEvents({ query })[0]?.id, 'harappa-city', `The index must recognize ${query}`);
}
assert.equal(searchEvents({ query: '1604 A.D.' })[0]?.id, 'adi-granth', 'The index must prioritize a matching date');

assert(bounds.every(Number.isFinite) && west < east && south < north, 'The map must have ordered geographic bounds');
for (const [layer, geometry] of Object.entries({ rivers, borders })) {
  assert(Array.isArray(geometry) && geometry.length > 0, `The map ${layer} layer must contain geometry`);
}
const riverByName = new Map(rivers.map(({ name, lines }) => [name, lines]));
for (const name of watercourses) assert(riverByName.get(name)?.length > 0, `Missing river geometry for the ${name}`);
const [panjnad] = riverByName.get('Panjnad');
const sameCoordinate = ([firstLon, firstLat], [secondLon, secondLat]) => firstLon === secondLon && firstLat === secondLat;
const hasEndpoint = (name, point) => riverByName.get(name).some(line =>
  sameCoordinate(point, line[0]) || sameCoordinate(point, line.at(-1)));
assert(hasEndpoint('Sutlej', panjnad[0]) && hasEndpoint('Chenab', panjnad[0]),
  'Panjnad must begin at a shared endpoint of the Sutlej and Chenab');
assert(riverByName.get('Indus').some(line => line.some(point => sameCoordinate(point, panjnad.at(-1)))),
  'Panjnad must end on the Indus');
for (const [name, tier, anchors] of riverNames) {
  assert(riverByName.has(name) && [1, 2, 3].includes(tier) && anchors.length > 0, `Invalid river label for ${name}`);
  assert(anchors.every(validCoordinates), `${name} must have valid label coordinates`);
  const snapped = riverLabelAnchors(anchors, riverByName.get(name));
  for (const [index, [lon, lat, , tangent]] of snapped.entries()) {
    const [anchorLon, anchorLat] = anchors[index];
    assert(Math.hypot(wrapLongitude(lon - anchorLon), lat - anchorLat) < .006, `${name} label is off the river`);
    assert(tangent?.length === 2 && !sameCoordinate(...tangent), `${name} label must have a river direction`);
  }
}
const [[dateLine, dateLineLat, , dateLineTangent]] = riverLabelAnchors([[-180, .1]], [[[-179, 0], [179, 0]]]);
assert.equal(dateLine, -180);
assert.equal(dateLineLat, 0);
assert(dateLineTangent[0][0] < -179 && dateLineTangent[1][0] > 179,
  'River labels should follow the short path across the antimeridian');
const worldNames = new Set();
for (const [name, kind, anchors] of worldLabels) {
  assert(!worldNames.has(name) && ['land', 'water'].includes(kind), `Invalid or duplicate world label ${name}`);
  assert(anchors.length > 0 && anchors.every(validCoordinates), `${name} must have valid world label coordinates`);
  worldNames.add(name);
}
for (const name of ['Asia', 'North America', 'Indian Ocean', 'Atlantic Ocean', 'Pacific Ocean']) {
  assert(worldNames.has(name), `Missing overview label for ${name}`);
}
for (const [name, source] of Object.entries(mapSources)) checkSource(source, `Map source ${name}`);
await checkWebP('../assets/globe-relief.webp');
await checkWebP('../assets/globe-detail.webp');

const checkedShapes = new Set();
for (const [year, expected] of [[1999, []], [2000, ['uttaranchal']], [2006, ['uttaranchal']], [2007, ['uttarakhand']]]) {
  const records = territorySnapshot(year).territories.filter(({ id }) => id === 'uttaranchal' || id === 'uttarakhand');
  assert.deepEqual(records.map(({ id }) => id), expected, `Incorrect Uttaranchal or Uttarakhand coverage for ${year}`);
  assert(records.every(({ polygons }) => polygons.length), `Missing outline for ${year}`);
}
for (const [year, dynasty] of [[1289, 'mamluks'], [1290, 'khaljis'], [1319, 'khaljis'], [1320, 'tughlaqs'],
  [1326, 'tughlaqs'], [1414, 'sayyids'], [1451, 'lodis']]) {
  const rulers = territorySnapshot(year).territories.filter(territory => territory.id.startsWith('delhi-sultanate-'));
  assert.deepEqual(rulers.map(territory => territory.id), [`delhi-sultanate-${dynasty}`], `Incorrect Delhi dynasty for ${year}`);
}
// Sample contacts on both sides of shared source edges in the affected early scenes.
for (const [year, point, neighbors] of [
  [85, [66.100970, 29.800142], ['indo-parthians', 'indo-scythians']],
  [631, [68.4625, 37.158], ['western-gokturks', 'karkota-dynasty']],
  [750, [79.756176, 31.026520], ['tibetan-empire', 'kannauj-varman-dynasty']],
  [750, [77.3215, 32.78], ['kannauj-varman-dynasty', 'kashmir']],
]) {
  const { territories } = territorySnapshot(year);
  for (const id of neighbors) {
    const territory = territories.find(record => record.id === id);
    assert(territory && boundaryIncludes(territory.polygons, point), `Missing shared boundary for ${id} in ${year} at ${point}`);
  }
}
for (const year of eventYears) {
  const { title, note, source, window, territories } = territorySnapshot(year);
  checkText(title, `Map title for ${year}`);
  checkText(note, `Map note for ${year}`);
  checkSource(source, `Map snapshot ${year}`);
  assert(window[0] <= year && year <= window[1], `Map snapshot window excludes ${year}`);
  assert(territories.length > 0, `No territory or archaeological record for timeline year ${year}`);
  const ids = new Set();
  for (const territory of territories) {
    const { id, name, from, to, polygons, label, source: attribution } = territory;
    assert(slug.test(id) && !ids.has(id), `Duplicate or invalid territory ${id} in ${year}`);
    ids.add(id);
    checkText(name, `Territory ${id}`);
    checkSource(attribution, `Territory ${id}`);
    assert(from <= year && year <= to, `Territory ${id} does not cover ${year}`);
    assert(validCoordinates(label), `Invalid territory label location for ${id}`);
    if (checkedShapes.has(polygons)) continue;
    checkedShapes.add(polygons);
    for (const polygon of polygons) {
      assert(polygon.length > 0, `Missing territory polygon rings for ${id}`);
      for (const ring of polygon) {
        assert(ring.length >= 4 && ring.every(validCoordinates), `Invalid territory polygon ring for ${id}`);
        assert.deepEqual(ring[0], ring.at(-1), `Unclosed territory polygon ring for ${id}`);
      }
    }
  }
}

for (const [id, art] of Object.entries(artwork)) {
  assert(eventsById.has(id), `Artwork is assigned to an unknown event: ${id}`);
  for (const version of art.pages ? [art, art.pages] : [art]) {
    assert(typeof version.file === 'string' && /^[a-z0-9-]+\.webp$/i.test(version.file), `Invalid artwork filename for ${id}`);
    checkText(version.alt, `${id} artwork description`);
    checkSource({ title: version.credit, url: version.url }, `${id} artwork credit`);
    checkSource({ title: 'License', url: version.licenseUrl }, `${id} artwork license`);
    await checkWebP(`../assets/stories/${version.file}`);
  }
}

assert.deepEqual(chapters.map(chapter => chapter.id), eras.map(era => era.id), 'The guide must have a chapter for every era, in order');
for (const entries of [chapters, journeys]) {
  const ids = new Set();
  for (const entry of entries) {
    const { id, title, intro, paragraphs, cover, stops, captions } = entry;
    assert(slug.test(id) && !ids.has(id), `Invalid or duplicate guide ID: ${id}`);
    ids.add(id);
    checkText(title, `${id} title`);
    checkText(intro, `${id} introduction`);
    assert(Array.isArray(paragraphs) && paragraphs.length, `${id} needs a narrative`);
    for (const paragraph of paragraphs) checkText(paragraph, `${id} paragraph`);
    assert(Array.isArray(stops) && stops.length >= 2 && new Set(stops).size === stops.length, `${id} needs unique, navigable stops`);
    assert(stops.includes(cover) && artwork[cover], `${id} needs an illustrated stop as a cover`);
    let previous = -Infinity;
    for (const stop of stops) {
      const event = eventsById.get(stop);
      assert(event && event.year >= previous, `${id} contains an unknown or out-of-order stop: ${stop}`);
      if (entries === chapters) assert.equal(event.era, id, `${stop} must belong to chapter ${id}`);
      previous = event.year;
    }
    if (entries === journeys) {
      checkText(entry.span, `${id} span`);
      assert.deepEqual(Object.keys(captions).sort(), [...stops].sort(), `${id} needs a caption for each stop`);
      for (const caption of Object.values(captions)) checkText(caption, `${id} stop caption`);
    }
  }
}

for (const plate of mapPlates) {
  assert(eventsById.has(plate.eventId), `Missing event for map plate ${plate.title}`);
  if (plate.source) {
    checkSource(plate.source, `Map plate ${plate.title}`);
  } else {
    const art = artwork[plate.eventId];
    assert(plate.variant === 'map' ? art?.pages?.file : art?.file, `${plate.title} needs its credited map artwork`);
  }
}
const snapshotEras = new Set(mapSnapshots.map(snapshot => {
  const event = eventsById.get(snapshot.eventId);
  assert(event, `Missing event for snapshot ${snapshot.title}`);
  return event.era;
}));
assert.deepEqual([...snapshotEras], eras.map(era => era.id), 'The map library must cover every era in order');

console.log(`Verified ${history.length} events across ${eras.length} eras, with ${trail.length} on the Sikh history trail.`);
console.log(`Verified globe layers and snapshots for ${eventYears.size} timeline years, and credited images for ${Object.keys(artwork).length} stories.`);
console.log(`Verified ${chapters.length} chapters, ${journeys.length} journeys, ${mapPlates.length} archival maps and ${mapSnapshots.length} globe views.`);
