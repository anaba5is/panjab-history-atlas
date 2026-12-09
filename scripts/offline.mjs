import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { artwork } from '../src/artwork.mjs';

const root = new URL('../', import.meta.url);
const index = new URL('index.html', root);
const output = new URL('dist/panjab-history-viz.html', root);
const mimeTypes = new Map([
  ['.mjs', 'text/javascript'],
  ['.png', 'image/png'],
  ['.woff2', 'font/woff2'],
  ['.svg', 'image/svg+xml'],
  ['.webp', 'image/webp'],
]);
const dependencies = new Map();
const assets = new Map();
const moduleAssetIndices = new Map();
const moduleAssets = [];
const resolving = new Set();
const modules = [];

function localFile(path, parent) {
  if (!path) throw new Error(`Missing asset path in ${parent.pathname}`);
  const file = new URL(path, parent);
  if (!file.href.startsWith(root.href)) throw new Error(`Asset ${path} is outside the atlas source tree`);
  return file;
}

function assetData(url) {
  if (assets.has(url.href)) return assets.get(url.href);
  const type = mimeTypes.get(url.pathname.slice(url.pathname.lastIndexOf('.')));
  if (!type) throw new Error(`Unknown asset type for ${url.pathname}`);
  const data = readFile(url).then(bytes => `data:${type};base64,${bytes.toString('base64')}`);
  assets.set(url.href, data);
  return data;
}

async function replaceAsync(text, expression, replace) {
  const results = await Promise.all([...text.matchAll(expression)].map(match => replace(...match)));
  let index = 0;
  return text.replace(expression, () => results[index++]);
}

function assetReference(url) {
  if (!moduleAssetIndices.has(url.href)) {
    moduleAssetIndices.set(url.href, moduleAssets.length);
    moduleAssets.push(assetData(url));
  }
  return moduleAssetIndices.get(url.href);
}

function embedArtwork(art) {
  const src = art.file ? assetReference(new URL(`assets/stories/${art.file}`, root)) : art.remote;
  if (!art.pages) return { ...art, src };
  return { ...art, src, pages: embedArtwork(art.pages) };
}

async function loadModule(url) {
  if (dependencies.has(url.href)) return dependencies.get(url.href);
  if (resolving.has(url.href)) throw new Error(`Circular import in the offline build at ${url.pathname}`);
  resolving.add(url.href);
  const imports = [];
  let source = await readFile(url, 'utf8');
  let usesAssets = false;
  if (url.pathname.endsWith('/artwork.mjs')) {
    usesAssets = true;
    const embedded = Object.fromEntries(Object.entries(artwork).map(([id, art]) => [id, embedArtwork(art)]));
    source = `const restore = art => ({
      ...art,
      src: typeof art.src === 'number' ? offlineAssets[art.src] : art.src,
      ...(art.pages && { pages: restore(art.pages) }),
    });
    export const artwork = Object.fromEntries(Object.entries(${JSON.stringify(embedded)}).map(([id, art]) => [id, restore(art)]));`;
  }
  source = source.replace(/new URL\(['"]([^'"]+)['"], import\.meta\.url\)/g, (_, path) => {
    usesAssets = true;
    return `new URL(offlineAssets[${assetReference(localFile(path, url))}])`;
  });
  // Record the specifier offsets so only module declarations change in the browser.
  const declarations = /^[\t ]*(?:import\s+(?:(?:[\w$*,\s]|\{[^}]*\})+?\s+from\s+)?|export\s+(?:\{[^}]*\}|\*(?:\s+as\s+[\w$]+)?)\s+from\s+)(['"])([^'"\r\n]+)\1/gm;
  // Literal dynamic imports need a blob URL too, but remain lazy in the browser.
  const dynamicImports = /\bimport\(\s*(['"])(\.[^'"\r\n]+)\1(?=\s*\))/g;
  const specifiers = [...source.matchAll(declarations), ...source.matchAll(dynamicImports)];
  for (const match of specifiers) {
    const [, , specifier] = match;
    const end = match.index + match[0].length;
    const start = end - specifier.length - 2;
    const dependencyIndex = await loadModule(localFile(specifier, url));
    imports.push([start, end, dependencyIndex]);
  }
  const index = modules.length;
  dependencies.set(url.href, index);
  modules.push({ source, imports: imports.sort(([start], [other]) => other - start), usesAssets });
  resolving.delete(url.href);
  return index;
}

function safeJSON(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

function attributes(markup) {
  const tokens = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+)))?/g;
  const values = new Map();
  for (const match of markup.matchAll(tokens)) {
    const [raw, name, doubleQuoted, singleQuoted, bare] = match;
    const key = name.toLowerCase();
    if (!values.has(key)) values.set(key, {
      raw, offset: match.index, value: doubleQuoted ?? singleQuoted ?? bare ?? '',
    });
  }
  return values;
}

function retainedAttributes(values, ...names) {
  return names.map(name => values.has(name) ? ` ${values.get(name).raw}` : '').join('');
}

function inlineCSS(css, parent) {
  // Consume comments and string literals without interpreting examples as URLs.
  const assets = /\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(@import\b)|\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^\s"')]+))\s*\)/gi;
  return replaceAsync(css, assets, async (rule, imported, doubleQuoted, singleQuoted, bare) => {
    if (imported) throw new Error(`CSS @import is unsupported in the offline build (${parent.pathname})`);
    const path = doubleQuoted ?? singleQuoted ?? bare;
    if (!path || /^(data:|#)/i.test(path)) return rule;
    return `url("${await assetData(localFile(path, parent))}")`;
  });
}

async function bootstrap(entry, attrs) {
  const resources = 'export const offlineAssets = ' + JSON.stringify(await Promise.all(moduleAssets)) + ';';
  return `<script type="module"${retainedAttributes(attrs, 'nonce', 'id')}>
    const assetModule = URL.createObjectURL(new Blob([${safeJSON(resources)}], { type: 'text/javascript' }));
    const urls = [];
    for (const {source, imports, usesAssets} of ${safeJSON(modules)}) {
      let code = source;
      for (const [start, end, index] of imports) {
        code = code.slice(0, start) + JSON.stringify(urls[index]) + code.slice(end);
      }
      if (usesAssets) code = 'import { offlineAssets } from ' + JSON.stringify(assetModule) + ';\\n' + code;
      urls.push(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    }
    import(urls[${entry}]).catch(error => {
      const status = document.getElementById('atlas-startup');
      if (status) status.textContent = 'The atlas could not load. Reload the page to try again.';
      console.error(error);
    });
  </script>`;
}

let entryFound = false;
const tags = /<!--[\s\S]*?-->|<(script|style)\b((?:"[^"]*"|'[^']*'|[^"'<>])*)>([\s\S]*?)<\/\1\s*>|<link\b((?:"[^"]*"|'[^']*'|[^"'<>])*)>/gi;
const html = await replaceAsync(await readFile(index, 'utf8'), tags, async (tag, element, markup, contents, link) => {
  if (element?.toLowerCase() === 'style') return `<style${markup}>${await inlineCSS(contents, index)}</style>`;
  if (element?.toLowerCase() === 'script') {
    const attrs = attributes(markup);
    const src = attrs.get('src');
    const type = attrs.get('type')?.value.trim().toLowerCase();
    if (type !== 'module') {
      if (src) throw new Error('External classic scripts are unsupported in the offline build');
      return tag;
    }
    if (entryFound || !src?.value) throw new Error('The offline build requires exactly one module script with a source');
    entryFound = true;
    return bootstrap(await loadModule(localFile(src.value, index)), attrs);
  }
  if (link === undefined) return tag;
  const attrs = attributes(link);
  const rel = attrs.get('rel')?.value.toLowerCase().split(/\s+/) ?? [];
  const href = attrs.get('href');
  if (rel.includes('stylesheet')) {
    if (rel.includes('alternate')) throw new Error('Alternate stylesheets are unsupported in the offline build');
    const url = localFile(href?.value, index);
    return `<style${retainedAttributes(attrs, 'media', 'title', 'nonce')}>\n${await inlineCSS(await readFile(url, 'utf8'), url)}\n</style>`;
  }
  if (rel.includes('icon') && !/^data:/i.test(href?.value ?? '')) {
    const data = await assetData(localFile(href?.value, index));
    return `<link${link.slice(0, href.offset)}href="${data}"${link.slice(href.offset + href.raw.length)}>`;
  }
  return tag;
});
if (!entryFound) throw new Error('The offline build requires exactly one module script with a source');

await mkdir(new URL('.', output), { recursive: true });
const pending = new URL(`.offline-${randomUUID()}.html`, output);
try {
  await writeFile(pending, html, { flag: 'wx' });
  await rename(pending, output);
} finally {
  await rm(pending, { force: true });
}
console.log('Built dist/panjab-history-viz.html');
