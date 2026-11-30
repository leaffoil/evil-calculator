// Builds dist/evil-calculator.html: one self-contained file that also works when
// opened directly from disk (browsers block ES modules on file://).
// Source modules must use single-line `import ... from './x.js';` statements and
// `export` only in front of declarations, and top-level names must be unique.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

// Collect modules depth-first so dependencies come before the modules that use them.
const ordered = [];
const seen = new Set();
function visit(path) {
  if (seen.has(path)) return;
  seen.add(path);
  const source = read(path);
  for (const [, spec] of source.matchAll(/^import\s.+?from\s+'(\.[^']+)';\s*$/gm)) {
    visit(join(dirname(path), spec).replaceAll('\\', '/'));
  }
  ordered.push({ path, source });
}
visit('js/main.js');

const names = new Map();
const code = ordered.map(({ path, source }) => {
  for (const [, name] of source.matchAll(/^(?:export\s+)?(?:async\s+)?(?:function|class|const|let)\s+([A-Za-z_$][\w$]*)/gm)) {
    if (names.has(name)) throw new Error(`Duplicate top-level name "${name}" in ${path} and ${names.get(name)}`);
    names.set(name, path);
  }
  const body = source
    .replace(/^import\s.+?from\s+'\.[^']+';\s*$/gm, '')
    .replace(/^export\s+/gm, '');
  return `// ---- ${path} ----\n${body.trim()}`;
}).join('\n\n');

let html = read('index.html');

// Inline favicon assets as data URIs so the built file stays self-contained
// and works when opened directly from disk (file://).
const assetUri = (path, mime) =>
  `data:${mime};base64,${readFileSync(join(root, path)).toString('base64')}`;
const faviconUris = [
  ['assets/favicon.ico', 'image/x-icon'],
  ['assets/favicon-32x32.png', 'image/png'],
  ['assets/favicon-16x16.png', 'image/png'],
  ['assets/apple-touch-icon.png', 'image/png'],
];
for (const [path, mime] of faviconUris) {
  html = html.replace(`href="${path}"`, `href="${assetUri(path, mime)}"`);
}
// The web manifest also refers to icon files; inline those and the manifest itself.
const manifest = JSON.parse(read('assets/site.webmanifest'));
manifest.icons = manifest.icons.map((icon) => ({
  ...icon,
  src: assetUri(join('assets', icon.src), 'image/png'),
}));
const manifestUri =
  `data:application/manifest+json;base64,${Buffer.from(JSON.stringify(manifest)).toString('base64')}`;
html = html.replace('href="assets/site.webmanifest"', `href="${manifestUri}"`);

html = html.replace(/<link rel="stylesheet" href="(css\/[^"]+)">/g, (_, href) => `<style>\n${read(href).trim()}\n</style>`);
html = html.replace(/<script type="module" src="js\/main\.js"><\/script>\n?/, '');
html = html.replace('</body>', `<script>\n(() => {\n'use strict';\n${code}\n})();\n</script>\n</body>`);

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/evil-calculator.html'), html);
console.log(`dist/evil-calculator.html  ${(html.length / 1024).toFixed(1)} KB, ${ordered.length} modules`);
