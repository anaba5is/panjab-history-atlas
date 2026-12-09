import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'atlas-offline-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const path of ['scripts', 'src', 'assets', 'assets/stories']) await mkdir(join(root, path));
  const script = join(root, 'scripts/offline.mjs');
  const save = (path, contents) => writeFile(join(root, path), contents);
  await copyFile(new URL('./offline.mjs', import.meta.url), script);
  await save('src/artwork.mjs', 'export const artwork = {};\n');
  await save('src/entry.mjs', 'export const marker = "fixture entry";\n');
  return {
    save,
    build: () => spawnSync(process.execPath, [script], { encoding: 'utf8' }),
    bundle: () => readFile(join(root, 'dist/panjab-history-viz.html'), 'utf8'),
  };
}

test('the offline build embeds the entry and assets named by the HTML', async t => {
  const { save, build, bundle } = await fixture(t);
  await save('assets/icon.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await save('src/print.css', 'main { background: url(../assets/icon.svg); content: "url(example.svg)"; }');
  await save('index.html', `<!doctype html>
<link href=./src/print.css REL='stylesheet' media="print">
<link href='./assets/icon.svg' rel=icon>
<!-- <script type="module" src="./missing.mjs"></script> -->
<SCRIPT nonce='fixture' SRC='./src/entry.mjs' Type = MODULE></SCRIPT>`);

  const result = build();
  assert.equal(result.status, 0, result.stderr);
  const html = await bundle();
  assert.match(html, /<style media="print">/);
  assert.match(html, /background: url\("data:image\/svg\+xml;base64,/);
  assert.match(html, /content: "url\(example\.svg\)"/);
  assert.match(html, /<link href="data:image\/svg\+xml;base64,[^"]+" rel=icon>/);
  assert.match(html, /<script type="module" nonce='fixture'>/);
  assert.match(html, /fixture entry/);
  assert.doesNotMatch(html, /src\/print\.css|src\/entry\.mjs/);
});

test('a failed offline build keeps the last successful standalone file', async t => {
  const { save, build, bundle } = await fixture(t);
  const script = '<script type="module" src="./src/entry.mjs"></script>';
  await save('index.html', script);
  const initial = build();
  assert.equal(initial.status, 0, initial.stderr);
  const previous = await bundle();

  for (const [html, message] of [
    ['<main>No entry</main>', /exactly one module script/],
    [script.repeat(2), /exactly one module script/],
    [`<style>@import './src/print.css';</style>${script}`, /CSS @import is unsupported/],
  ]) {
    await save('index.html', html);
    const failed = build();
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, message);
    assert.equal(await bundle(), previous);
  }
});

test('the offline bundle stores a shared module or artwork asset only once', async t => {
  const { save, build, bundle } = await fixture(t);
  await save('assets/stories/shared.svg', '<svg/>');
  await save('src/entry.mjs', [
    "export const load = () => import('./secondary.mjs');",
    "import './artwork.mjs';",
    "export const icon = new URL('../assets/stories/shared.svg', import.meta.url);",
  ].join('\n'));
  await save('src/secondary.mjs', "export const second = new URL('../assets/stories/shared.svg', import.meta.url);");
  await save('src/artwork.mjs', "export const artwork = { sample: { file: 'shared.svg' } };");
  await save('index.html', '<script type="module" src="./src/entry.mjs"></script>');
  const result = build();
  assert.equal(result.status, 0, result.stderr);
  const html = await bundle();
  assert.equal(html.match(/data:image\/svg\+xml;base64,/g).length, 1);
  assert.match(html, /import\('\.\/secondary\.mjs'\)/);
  assert.equal(html.match(/new URL\(offlineAssets\[0\]\)/g).length, 2);
});
