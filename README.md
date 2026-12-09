# Panjab History Atlas

A historical globe of the five rivers and the communities around them, from the stone tools of the Soan Valley to Panjab in 2026.

**163 events across eight eras** · **57 stops on the Sikh history trail** · **47 illustrated entries**

**[Open the atlas](https://anaba5is.github.io/panjab-history-viz/)** · [Report a bug or correction](https://github.com/anaba5is/panjab-history-viz/issues/new/choose) · [Browse the map sources](https://github.com/anaba5is/panjab-history-viz/blob/main/site/assets/territory-sources.md)

[![The atlas at Chandigarh in 1966, with separate outlines for Punjab, Haryana, and Himachal Pradesh](docs/screenshots/punjab-1966.webp)](https://anaba5is.github.io/panjab-history-viz/#punjabi-suba)

After the five-rivers introduction, the chronology begins with stone tools from Riwat in the Soan Valley. The Anandpur scene pairs the founding of the Khalsa in 1699 with a miniature of Guru Gobind Singh from the Anandpuri Hazuri Bir manuscript. [Open the Anandpur scene](https://anaba5is.github.io/panjab-history-viz/#khalsa-founded) · [Manuscript image and provenance](https://commons.wikimedia.org/wiki/File:Painting_of_Guru_Gobind_Singh,_found_within_the_Anandpuri_Hazuri_Bir_codex_of_the_Dasam_Granth,_ca.1690%27s%E2%80%931700%27s.jpg)

## The same rivers, two different maps

- **Lahore, 1765.** Sikh chiefs take Lahore. The map places the city among the misls and neighboring powers. [Open Lahore in 1765](https://anaba5is.github.io/panjab-history-viz/#misls-take-lahore)
- **Chandigarh, 1966.** India reorganizes Punjab, creates Haryana, and makes Chandigarh a union territory and shared capital. [Open Chandigarh in 1966](https://anaba5is.github.io/panjab-history-viz/#punjabi-suba)

The relief and rivers show present-day physical geography. Territory shading reconstructs political control from dated sources. Where a source supports a location more clearly than an outline, the atlas uses a marker. [Physical cartography](https://github.com/anaba5is/panjab-history-viz/blob/main/site/assets/map-sources.md) · [Territory sources and methods](https://github.com/anaba5is/panjab-history-viz/blob/main/site/assets/territory-sources.md)

## Browse the atlas

- **Read a chapter.** Choose Explore history on the event card for an illustrated introduction to its era. Browse other chapters in the guide or use Era events for the full list of dated stops.
- **Follow a theme.** Guided journeys connect scenes across eras, from Lahore and the five rivers to Sikh community, Partition and the region’s languages. Journey controls appear in the event card alongside the regular chronology.
- **Examine a map.** The Maps section pairs credited archival material with dated globe views. Inspect a plan or map sheet, then open the relevant place and year on the globe.
- **Follow a date.** Pick a dated era, scrub through its events, or play the chronology. Era events opens the current era’s searchable list. In Explore events, choose Sikh trail to browse its stops or follow them on the globe.
- **Explore the five rivers.** Use Globe to place Panjab among the continents and oceans, then switch to Punjab for the river confluences, plains, and mountain ranges.
- **Read beside the globe.** Open an entry to bring its location into focus beside the desktop reader. On phones, use **View map** from the full-screen reader.
- **Compare territories.** The map shows all dated territories by default. Open Territory to narrow the view, enter a different year, or recenter on a territory. The key describes the available coverage and links to the map sources.
- **Orient with a modern border.** In Layers, select **Present-day India–Pakistan border** to add a dashed reference line south of Jammu to any dated map.

## Cite an atlas scene

Include the scene title, the atlas name, the bookmarked URL, and the date you accessed it. Use the sources in the scene reader to follow the historical evidence and the image credit for the creator and reuse terms. [Map sources](https://github.com/anaba5is/panjab-history-viz/blob/main/site/assets/territory-sources.md)

<!-- source-only -->

## Develop locally

Use Node.js 22 and Python 3. The atlas is a static site with no runtime service or API keys. Its MapLibre globe uses local relief, elevation tiles, and fonts. A built-in fallback supports browsers that cannot start MapLibre.

```sh
npm run check
npm run build
python3 -m http.server 8042 --directory dist
```

Open [the local atlas](http://127.0.0.1:8042). The build also creates `dist/panjab-history-viz.html`, a standalone copy that includes the map, fonts, artwork, and timeline. GitHub Actions also uploads the standalone copy from the desktop browser job.

```sh
npm ci
npx playwright install chromium
npm test
```

The suite exercises desktop, tablet, phone portrait, and phone landscape layouts, along with the offline copy and the GitHub Pages project path.

## Sources and project files

| For | See |
| --- | --- |
| Dated events and Sikh trail membership | [Chronology](src/data/chronology.mjs) |
| Rivers and shaded relief | [Physical cartography](assets/map-sources.md) |
| Historical regions and present-day subdivisions | [Territory sources and methods](assets/territory-sources.md) |
| Historical settlement and river names | [Map labels](src/data/map-labels.mjs) |
| Artwork, photograph licenses, and captions | [Artwork credits](src/artwork.mjs) |
| Globe, timeline, and reader design references | [Design notes](design-references.md) |

The bundled [Newsreader](assets/newsreader-OFL.txt) and [Public Sans](assets/public-sans-OFL.txt) fonts are under the SIL Open Font License. [MapLibre GL JS](assets/maplibre/LICENSE.txt) has its own license. The event dates within an era are spaced evenly so dates close together stay selectable.

## Reuse terms

The atlas's original implementation, build scripts, and tests are available under the [MIT License](LICENSE). The [map sources](assets/map-sources.md) and [artwork credits](src/artwork.mjs) identify the terms for third-party material.

## Contribute

See the [contributor guide](CONTRIBUTING.md) for local checks, historical corrections, and pull requests.

## Publish the demo

Run from the source checkout with an authenticated GitHub CLI session that can write to the Pages repository. The publishing command uses Git and `rsync`.

```sh
npm run publish:pages
```

The command builds from the current commit and pushes the public site, this overview, and its screenshots to the [Pages repository](https://github.com/anaba5is/panjab-history-viz). GitHub Actions publishes updates to the [live atlas](https://anaba5is.github.io/panjab-history-viz/). [Deployment status](https://github.com/anaba5is/panjab-history-viz/actions/workflows/pages.yml)

The Partition scene shows an approximate excerpt of the 1947 boundary on the globe. The reader includes a 1946 map of the largest communities recorded in the 1941 census, before the border was drawn. Its sources link to the archival boundary map and a photograph of a refugee train.
