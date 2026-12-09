import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { artwork } from '../src/artwork.mjs';

const root = new URL('../', import.meta.url);
const pages = process.argv.includes('--pages');
const destination = pages ? 'dist/panjab-history-viz/' : 'dist/';
const output = new URL(destination, root);
const publicArtwork = Object.fromEntries(Object.entries(artwork).map(([id, art]) => [id, art.pages ?? art]));
const storyFiles = new Set(pages
  ? Object.values(publicArtwork).map(art => art.file)
  : Object.values(artwork).flatMap(art => art.pages ? [art.file, art.pages.file] : [art.file]));
const storyDirectory = fileURLToPath(new URL('assets/stories', root));

if (pages) await rm(output, { recursive: true, force: true });
else {
  for (const directory of ['src/', 'assets/']) {
    await rm(new URL(directory, output), { recursive: true, force: true });
  }
}
await mkdir(output, { recursive: true });

for (const path of ['index.html', '.nojekyll', 'src', 'assets']) {
  await cp(new URL(path, root), new URL(path, output), {
    recursive: true,
    filter: file => dirname(file) !== storyDirectory || storyFiles.has(basename(file)),
  });
}

if (pages) {
  await writeFile(new URL('src/artwork.mjs', output), 'export const artwork = ' + JSON.stringify(publicArtwork, null, 2) + ';\n');
}

console.log('Built ' + destination + 'index.html');
