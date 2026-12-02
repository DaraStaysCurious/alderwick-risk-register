import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

import { mountRegister } from '../js/render.js';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const data = JSON.parse(readFileSync(new URL('../data/risks.json', import.meta.url), 'utf8'));

function loadPage(risks = data.risks) {
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  mountRegister(dom.window.document, risks);
  return dom;
}

const rowIds = (doc) => [...doc.querySelectorAll('tbody th')].map((th) => th.textContent);

describe('register page', () => {
  let dom;
  let doc;
  beforeEach(() => {
    dom = loadPage();
    doc = dom.window.document;
  });

  test('AT-03: rows open in the order R-004, R-002, R-003, R-001, R-005', () => {
    assert.deepEqual(rowIds(doc), ['R-004', 'R-002', 'R-003', 'R-001', 'R-005']);
  });

  test('the default sort is shown on the Residual score header', () => {
    assert.equal(doc.querySelector('th[data-key=residual]').getAttribute('aria-sort'), 'descending');
    assert.equal(doc.querySelector('th[data-key=owner]').getAttribute('aria-sort'), 'none');
  });

  test('AT-05: activating the Owner button sorts by owner and states the direction in text', () => {
    const button = doc.querySelector('th[data-key=owner] button');
    button.click();
    assert.deepEqual(rowIds(doc), ['R-005', 'R-003', 'R-002', 'R-001', 'R-004']);
    const header = doc.querySelector('th[data-key=owner]');
    assert.equal(header.getAttribute('aria-sort'), 'ascending');
    assert.match(header.textContent, /sorted ascending/);
    assert.equal(doc.querySelector('th[data-key=residual]').getAttribute('aria-sort'), 'none');
    assert.doesNotMatch(doc.querySelector('th[data-key=residual]').textContent, /sorted/);

    button.click();
    assert.equal(header.getAttribute('aria-sort'), 'descending');
    assert.match(header.textContent, /sorted descending/);
  });

  test('sort result is announced in a live region, and the button stays in place', () => {
    const status = doc.getElementById('status');
    assert.equal(status.getAttribute('role'), 'status');
    const button = doc.querySelector('th[data-key=owner] button');
    button.click();
    assert.equal(status.textContent, 'Sorted by Owner, ascending.');
    assert.ok(button.isConnected, 'the header button must not be rebuilt, or focus would be lost');
  });

  test('every column header is a real button', () => {
    const headers = doc.querySelectorAll('thead th');
    assert.equal(headers.length, 9);
    for (const th of headers) {
      assert.equal(th.getAttribute('scope'), 'col');
      assert.equal(th.querySelectorAll('button[type=button]').length, 1);
    }
  });

  test('AT-24: every band is written out as text next to its score', () => {
    const first = doc.querySelector('tbody tr');
    const bands = [...first.querySelectorAll('.band')].map((b) => b.textContent);
    assert.deepEqual(bands, ['Critical', 'High']);
    for (const cell of doc.querySelectorAll('.band')) {
      assert.match(cell.textContent, /^(Low|Medium|High|Critical)$/);
    }
  });

  test('each row has a row header, and dates use the time element', () => {
    for (const th of doc.querySelectorAll('tbody th')) {
      assert.equal(th.getAttribute('scope'), 'row');
    }
    const time = doc.querySelector('tbody tr time');
    assert.equal(time.getAttribute('datetime'), '2027-02-10');
    assert.equal(time.textContent, '10 Feb 2027');
  });

  test('each risk title links to its own detail page', () => {
    const links = [...doc.querySelectorAll('.risk-title a')].map((a) => [a.textContent, a.getAttribute('href')]);
    assert.equal(links.length, 5);
    assert.deepEqual(links[0], ['Ransomware locks hospitals out of the system', 'detail.html?id=R-004']);
    assert.deepEqual(links.map((l) => l[1]).sort(), ['R-001', 'R-002', 'R-003', 'R-004', 'R-005'].map((id) => `detail.html?id=${id}`));
  });

  test('links stay correct after sorting', () => {
    doc.querySelector('th[data-key=owner] button').click();
    const first = doc.querySelector('.risk-title a');
    assert.equal(first.textContent, 'Privileged access reviews lapse');
    assert.equal(first.getAttribute('href'), 'detail.html?id=R-005');
  });

  test('AT-28: the synthetic-data banner sits at the top, before the main content', () => {
    const banner = doc.querySelector('.banner');
    assert.match(banner.textContent, /Synthetic data for demonstration\. Do not enter real patient or company information\./);
    const position = banner.compareDocumentPosition(doc.querySelector('main'));
    assert.ok(position & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, 'banner must come before main');
  });

  test('page has one main heading, a title, a language and a skip link that targets main', () => {
    assert.equal(doc.querySelectorAll('h1').length, 1);
    assert.equal(doc.title, 'Risk register | Alderwick Chart');
    assert.equal(doc.documentElement.lang, 'en');
    const skip = doc.querySelector('a.skip-link');
    assert.equal(skip.getAttribute('href'), '#main');
    assert.ok(doc.getElementById('main'));
    const firstFocusable = doc.querySelector('a[href], button, [tabindex]');
    assert.equal(firstFocusable, skip, 'the skip link must be the first focusable element');
  });

  test('the scrolling table box is reachable by keyboard and has a name', () => {
    const wrap = doc.querySelector('.table-wrap');
    assert.equal(wrap.getAttribute('tabindex'), '0');
    assert.ok(wrap.getAttribute('aria-label'));
    assert.equal(wrap.getAttribute('role'), 'region');
  });

  test('AT-26: markup in a title is shown as plain text and nothing runs', () => {
    const risks = structuredClone(data.risks);
    const attack = '<img src=x onerror=alert(1)>';
    risks[0].title = attack;
    risks[0].owner.name = '<script>window.__pwned = true</script>';
    const attackDom = loadPage(risks);
    const attackDoc = attackDom.window.document;
    assert.equal(attackDoc.querySelectorAll('tbody img, tbody script').length, 0);
    const texts = [...attackDoc.querySelectorAll('.risk-title')].map((c) => c.textContent);
    assert.ok(texts.includes(attack), 'the title must appear exactly as typed');
    assert.equal(attackDom.window.__pwned, undefined);
  });

  test('AT-25 (structure): axe finds no WCAG 2.2 AA failures in the rendered page', async () => {
    dom.window.eval(axeSource);
    const results = await dom.window.axe.run(dom.window.document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      // jsdom has no layout engine, so colour contrast is checked separately in contrast.test.js.
      rules: { 'color-contrast': { enabled: false } },
    });
    // The results come from the jsdom window, so compare plain values rather than arrays.
    const summary = results.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`).join('; ');
    assert.equal(summary, '');
  });
});
