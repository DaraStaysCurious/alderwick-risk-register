// Builds dist/alderwick-risk-register.html: one file with the data, styles and
// script inside it, so it opens by double-click with no server and no internet.
//
//   node scripts/build-standalone.js
//
// The script modules are joined into one classic script (imports removed). The
// Content-Security-Policy allows only the exact inline script and style written
// here, identified by their SHA-256 hashes, and nothing from the network.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

const IMPORT = /^import\s[\s\S]*?\sfrom\s+'([^']+)';\n/gm;

/** Put the modules in dependency order, imports first. */
export function orderModules(entry, load = read) {
  const order = [];
  const seen = new Set();
  const visit = (path, from) => {
    const full = from ? resolve(dirname(resolve(root, from)), path).slice(root.length + 1) : path;
    if (seen.has(full)) return;
    seen.add(full);
    const source = load(full);
    for (const match of source.matchAll(IMPORT)) visit(match[1], full);
    order.push({ path: full, source });
  };
  visit(entry);
  return order;
}

/** Names declared at the top level of a module. */
export function topLevelNames(source) {
  const names = [];
  for (const match of source.matchAll(/^(?:export\s+)?(?:async\s+)?(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm)) names.push(match[1]);
  return names;
}

/** Join modules into one script. Throws if two modules declare the same top-level name. */
export function bundle(modules) {
  const owner = new Map();
  for (const { path, source } of modules) {
    for (const name of topLevelNames(source)) {
      if (owner.has(name)) throw new Error(`"${name}" is declared in both ${owner.get(name)} and ${path}`);
      owner.set(name, path);
    }
  }
  const parts = modules.map(({ path, source }) => {
    const body = source.replace(IMPORT, '').replace(/^export\s+/gm, '');
    if (/^\s*(import|export)\s/m.test(body.replace(/\/\/.*$/gm, ''))) throw new Error(`Unsupported import or export syntax in ${path}`);
    return `// ---- ${path}\n${body.trim()}\n`;
  });
  return `(function () {\n'use strict';\n${parts.join('\n')}})();\n`;
}

const sha256 = (text) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

/** Make JSON safe to put inside a script element. */
export function escapeJson(json) {
  return json
    .replace(/</g, '\\u003c')
    .replaceAll(String.fromCharCode(0x2028), '\\u2028')
    .replaceAll(String.fromCharCode(0x2029), '\\u2029');
}

export function build() {
  const script = bundle(orderModules('js/standalone.js'));
  const style = `${read('css/styles.css').trim()}\n${read('css/dashboard.css').trim()}\n`;
  const data = escapeJson(JSON.stringify(JSON.parse(read('data/risks.json'))));
  if (/<\/script/i.test(script)) throw new Error('The script contains "</script".');

  const csp = [
    "default-src 'none'",
    `script-src ${sha256(script)}`,
    `style-src ${sha256(style)}`,
    'img-src data:',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');

  let html = read('standalone/template.html');
  // Replace with functions so "$" in the content is never treated as a pattern.
  html = html.replace('{{CSP}}', () => csp).replace('{{STYLE}}', () => style).replace('{{DATA}}', () => data).replace('{{SCRIPT}}', () => script);
  return html;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const html = build();
  mkdirSync(resolve(root, 'dist'), { recursive: true });
  writeFileSync(resolve(root, 'dist/alderwick-risk-register.html'), html);
  // GitHub Pages serves docs/index.html, so the live demo is the same file.
  mkdirSync(resolve(root, 'docs'), { recursive: true });
  writeFileSync(resolve(root, 'docs/index.html'), html);
  console.log(`Wrote dist/alderwick-risk-register.html and docs/index.html (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
}
