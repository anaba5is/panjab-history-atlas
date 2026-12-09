# Contributing to Panjab History Atlas

Use the [public report form](https://github.com/anaba5is/panjab-history-viz/issues/new/choose) for bugs, historical corrections, and image credit corrections. Include the bookmark for the affected scene. For a bug, give the browser, device, and steps to reproduce it. For a historical correction, link the relevant source and identify the date, place, label, or outline.

## Run the atlas

Use Node.js 22 and Python 3. From the repository root, check the content and build the site.

```sh
npm run check
npm run build
python3 -m http.server 8042 --directory dist
```

Open [the local atlas](http://127.0.0.1:8042/). Stop the local server before running the browser suite, which starts its own server.

```sh
npm ci
npx playwright install chromium
npm test
```

## Open a pull request

Keep the change focused and link the issue when one exists. Tell reviewers which checks and viewport sizes you exercised. The browser suite covers desktop, tablet, phone portrait, and phone landscape.

For changes to historical geography, record the date range and identify the source for each reconstruction. Give added media an alt description and record its creator, source, reuse terms, and any edits such as cropping or resizing. Use authentic photographs, scans, or human-made artwork. Prefer historical illustrations, prints, and maps for modern scenes. Check that the rights statement applies to the copy being bundled and permits sharing on the public site and in the standalone atlas. Identify later depictions in the caption. See the [map methods](assets/territory-sources.md) and [artwork credits](src/artwork.mjs).
