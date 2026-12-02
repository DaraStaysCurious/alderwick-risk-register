import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Rules about what ships to the browser: size, safe rendering, no outside requests.

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');

function filesIn(folder) {
  return readdirSync(join(root, folder)).map((name) => `${folder}/${name}`);
}

const pages = ['index.html', 'detail.html'];
const pageFiles = [...pages, 'favicon.svg', ...filesIn('css'), ...filesIn('js'), ...filesIn('src'), ...filesIn('data')];
const codeFiles = [...filesIn('js'), ...filesIn('src')];

describe('what ships to the browser', () => {
  test('total weight is under 200 KB', () => {
    const bytes = pageFiles.reduce((sum, file) => sum + statSync(join(root, file)).size, 0);
    assert.ok(bytes < 200 * 1024, `site is ${(bytes / 1024).toFixed(1)} KB`);
  });

  test('no web addresses in the page, styles or scripts, so nothing is requested from another domain', () => {
    for (const file of [...pages, ...filesIn('css'), ...codeFiles]) {
      assert.doesNotMatch(read(file), /(https?:)?\/\/[a-z0-9-]+\.[a-z]{2,}/i, file);
    }
  });

  test('no third-party fonts, images or scripts are referenced', () => {
    for (const page of pages) {
      assert.doesNotMatch(read(page), /<(script|link|img|iframe)[^>]+(src|href)="(https?:)?\/\//i, page);
    }
    assert.doesNotMatch(read('css/styles.css'), /@import|url\(/);
  });

  test('a Content Security Policy blocks inline and outside scripts and styles', () => {
    for (const page of pages) {
      const policy = read(page).match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];
      assert.match(policy, /default-src 'none'/, page);
      assert.match(policy, /script-src 'self'(;|$)/, page);
      assert.match(policy, /style-src 'self'(;|$)/, page);
      assert.match(policy, /connect-src 'self'/, page);
      assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|\*|https?:/, page);
    }
  });

  test('pages use no inline scripts, inline styles or inline event handlers', () => {
    for (const page of pages) {
      const html = read(page);
      assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${page}: inline script`);
      assert.doesNotMatch(html, /\sstyle\s*=/i, `${page}: inline style attribute`);
      assert.doesNotMatch(html, /\son[a-z]+\s*=/i, `${page}: inline event handler`);
    }
  });

  test('scripts never turn data into HTML', () => {
    const banned = /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval|new Function|setTimeout\(\s*['"`])/;
    for (const file of codeFiles) {
      assert.doesNotMatch(read(file), banned, file);
    }
  });

  test('every page carries the synthetic-data banner, a skip link, a main landmark and its own title', () => {
    const titles = new Set();
    for (const page of pages) {
      const html = read(page);
      assert.match(html, /Synthetic data for demonstration\./, page);
      assert.match(html, /<a class="skip-link" href="#main">/, page);
      assert.match(html, /<main id="main">/, page);
      assert.match(html, /<html lang="en">/, page);
      titles.add(html.match(/<title>([^<]+)<\/title>/)[1]);
    }
    assert.equal(titles.size, pages.length, 'each page needs a different title');
  });
});
