import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

import { build, bundle, escapeJson, orderModules } from '../scripts/build-standalone.js';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const html = build();
const data = JSON.parse(readFileSync(new URL('../data/risks.json', import.meta.url), 'utf8'));

/** Open the built file as a browser would, scripts included. */
function open(source = html, hash = '') {
  return new JSDOM(source, {
    runScripts: 'dangerously',
    url: `file:///alderwick-risk-register.html${hash}`,
    beforeParse(win) {
      // jsdom has no layout, so scrolling does nothing here.
      win.scrollTo = () => {};
      win.Element.prototype.scrollIntoView = () => {};
    },
  });
}
const text = (doc, selector) => doc.querySelector(selector).textContent.replace(/\s+/g, ' ').trim();
const ids = (doc) => [...doc.querySelectorAll('#register tbody th')].map((th) => th.textContent);
// The page's own hashchange handler is registered first, so ours runs after it.
const go = (dom, hash) =>
  new Promise((resolve) => {
    dom.window.addEventListener('hashchange', resolve, { once: true });
    dom.window.location.hash = hash;
  });

describe('the built file', () => {
  test('is one self-contained file under 200 KB with no external addresses', () => {
    assert.ok(Buffer.byteLength(html) < 200 * 1024);
    const stripped = html.replace(/http:\/\/www\.w3\.org\/\d+\/\w+/g, '');
    assert.doesNotMatch(stripped, /https?:\/\//);
    assert.doesNotMatch(html, /<script[^>]+src=/i);
    assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"/i);
    assert.doesNotMatch(html, /\{\{[A-Z]+\}\}/);
  });

  test('CSP allows only the inline script and style it contains, by hash', () => {
    const dom = new JSDOM(html);
    const doc = dom.window.document;
    const csp = doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
    const hash = (t) => `'sha256-${createHash('sha256').update(t, 'utf8').digest('base64')}'`;
    const scripts = [...doc.querySelectorAll('script:not([type])')];
    const styles = [...doc.querySelectorAll('style')];
    assert.equal(scripts.length, 1);
    assert.equal(styles.length, 1);
    assert.ok(csp.includes(`script-src ${hash(scripts[0].textContent)}`));
    assert.ok(csp.includes(`style-src ${hash(styles[0].textContent)}`));
    assert.match(csp, /default-src 'none'/);
    assert.doesNotMatch(csp, /unsafe-/);
    assert.doesNotMatch(csp, /connect-src|https?:/);
    assert.equal(doc.querySelectorAll('[onclick],[onload],[style]').length, 0);
  });

  test('the script never uses innerHTML, eval or document.write', () => {
    const script = new JSDOM(html).window.document.querySelector('script:not([type])').textContent;
    assert.doesNotMatch(script, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/);
  });

  test('bundler refuses two modules that declare the same name', () => {
    const modules = [
      { path: 'a.js', source: 'export const same = 1;\n' },
      { path: 'b.js', source: 'export function same() {}\n' },
    ];
    assert.throws(() => bundle(modules), /"same" is declared in both a\.js and b\.js/);
  });

  test('bundler puts imported modules first', () => {
    const order = orderModules('js/standalone.js').map((m) => m.path);
    assert.ok(order.indexOf('src/scoring.js') < order.indexOf('src/dashboard-model.js'));
    assert.equal(order.at(-1), 'js/standalone.js');
  });

  test('escapeJson cannot close the script element', () => {
    const out = escapeJson(JSON.stringify({ a: '</script><!--' }));
    assert.doesNotMatch(out, /</);
    assert.deepEqual(JSON.parse(out), { a: '</script><!--' });
  });
});

describe('dashboard', () => {
  const doc = open().window.document;

  test('summary tiles show the figures from the data', () => {
    const tiles = [...doc.querySelectorAll('#tiles .tile')].map((t) => [...t.children].map((c) => c.textContent).join(' '));
    assert.equal(tiles.length, 7);
    assert.match(tiles[0], /Risks on the register 5/);
    assert.match(tiles[1], /before controls 5 2 Critical, 3 High/);
    assert.match(tiles[2], /after controls 2 0 Critical, 2 High/);
    assert.match(tiles[3], /16\.6 → 9\.4.*43%/);
    assert.match(tiles[4], /9 of 19.*6 partly in place, 4 planned/);
    assert.match(tiles[5], /Open actions 12 0 overdue\. Next: 4 Dec 2026 \(R-005\)/);
    assert.match(tiles[6], /Accepted risks 1 R-005 acceptance ends 18 Feb 2027, in 85 days/);
    assert.match(text(doc, '#as-of'), /as of 25 Nov 2026/);
  });

  test('effect of controls lists every band with counts before and after', () => {
    const rows = [...doc.querySelectorAll('#effect-table tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent.trim()));
    assert.deepEqual(rows, [['Critical', '2', '0'], ['High', '3', '2'], ['Medium', '0', '3'], ['Low', '0', '0']]);
    assert.match(text(doc, '#effect-lead'), /Before controls, 5 risks rate High or Critical\. After controls, 2 do, and none are Critical/);
  });

  test('coming up lists the next ten dated items, soonest first, each linking to a risk', () => {
    const rows = [...doc.querySelectorAll('#upcoming-table tbody tr')];
    assert.equal(rows.length, 10);
    assert.equal(rows[0].querySelector('a').getAttribute('href'), '#risk/R-005');
    assert.match(rows[0].textContent, /Action due/);
    assert.match(rows[0].textContent, /in 9 days/);
  });
});

describe('heat map', () => {
  test('AT-06: residual cell (likelihood 3, impact 4) holds R-002 and R-004, score 12 High', () => {
    const doc = open().window.document;
    const rows = doc.querySelectorAll('#heat-table tbody tr');
    const cell = rows[5 - 3].querySelectorAll('td')[4 - 1];
    assert.match(cell.textContent, /2.*R-002, R-004/);
    assert.match(cell.textContent, /score 12, High/);
  });

  test('AT-07: the inherent toggle moves the risks and says which view is shown', async () => {
    const dom = open();
    const doc = dom.window.document;
    doc.getElementById('heat-inherent').click();
    assert.equal(doc.getElementById('heat-inherent').getAttribute('aria-pressed'), 'true');
    assert.equal(doc.getElementById('heat-residual').getAttribute('aria-pressed'), 'false');
    const cell = doc.querySelectorAll('#heat-table tbody tr')[5 - 4].querySelectorAll('td')[5 - 1];
    assert.match(cell.textContent, /R-001, R-004/);
    assert.match(text(doc, '#heat-caption'), /inherent/);
    assert.match(text(doc, '#status'), /inherent risk, before controls/);
  });

  test('AT-08: choosing a cell filters the register, and choosing it again clears it', () => {
    const dom = open();
    const doc = dom.window.document;
    const button = doc.querySelectorAll('#heat-table tbody tr')[2].querySelectorAll('td')[3].querySelector('button');
    button.click();
    assert.deepEqual(ids(doc).sort(), ['R-002', 'R-004']);
    assert.match(text(doc, '#count'), /Showing 2 of 5 risks\./);
    assert.equal(doc.getElementById('heat-filter').hidden, false);
    assert.equal(doc.getElementById('filters-clear').disabled, false);
    doc.querySelectorAll('#heat-table .heat-btn[aria-pressed=true]')[0].click();
    assert.equal(ids(doc).length, 5);
    assert.equal(doc.getElementById('heat-filter').hidden, true);
  });

  test('switching view drops a cell filter that belonged to the other view', () => {
    const doc = open().window.document;
    doc.querySelectorAll('#heat-table .heat-btn')[0].click();
    assert.ok(ids(doc).length < 5);
    doc.getElementById('heat-inherent').click();
    assert.equal(ids(doc).length, 5);
  });

  test('AT-09: a plain table lists every risk with likelihood, impact, score and band', () => {
    const doc = open().window.document;
    const rows = [...doc.querySelectorAll('#heat-text-table tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent.trim()).join(' | '));
    assert.equal(rows.length, 5);
    assert.match(rows[0], /^R-002 .* \| 3 Possible \| 4 Major \| 12 High$/);
    doc.getElementById('heat-inherent').click();
    assert.match(doc.querySelector('#heat-text-table tbody tr').textContent, /R-001|R-004/);
  });

  test('every cell states its score and band as text, not only by colour', () => {
    const doc = open().window.document;
    for (const td of doc.querySelectorAll('#heat-table .heat-cell')) {
      assert.match(td.textContent, /score \d+, (Low|Medium|High|Critical)/);
    }
  });
});

describe('register', () => {
  test('AT-03: opens in residual order, with a live row count', () => {
    const doc = open().window.document;
    assert.deepEqual(ids(doc), ['R-004', 'R-002', 'R-003', 'R-001', 'R-005']);
    assert.match(text(doc, '#count'), /Showing 5 of 5 risks\./);
    assert.equal(doc.querySelector('th[data-key=residual]').getAttribute('aria-sort'), 'descending');
  });

  test('AT-04: filtering by residual band High leaves R-004 and R-002', () => {
    const doc = open().window.document;
    const select = doc.getElementById('f-band');
    select.value = 'High';
    select.dispatchEvent(new doc.defaultView.Event('change'));
    assert.deepEqual(ids(doc), ['R-004', 'R-002']);
    assert.match(text(doc, '#count'), /Filters: Residual band High/);
    assert.match(text(doc, '#status'), /Showing 2 risks of 5/);
  });

  test('filters combine and an empty result says so', () => {
    const doc = open().window.document;
    const set = (id, value) => {
      const select = doc.getElementById(id);
      select.value = value;
      select.dispatchEvent(new doc.defaultView.Event('change'));
    };
    set('f-band', 'High');
    set('f-category', 'AI');
    assert.match(text(doc, '#register tbody'), /No risks match the filters/);
    doc.getElementById('filters-clear').click();
    assert.equal(ids(doc).length, 5);
    assert.equal(doc.getElementById('filters-clear').disabled, true);
    assert.equal(doc.activeElement.id, 'register-heading');
  });

  test('AT-05: sorting by owner works with the filtered rows and states the direction', () => {
    const doc = open().window.document;
    doc.querySelector('th[data-key=owner] button').click();
    assert.equal(doc.querySelector('th[data-key=owner]').getAttribute('aria-sort'), 'ascending');
    assert.match(text(doc, 'th[data-key=owner] .sort-state'), /sorted ascending/);
    assert.match(text(doc, '#status'), /Sorted by Owner, ascending/);
  });
});

describe('detail view and navigation', () => {
  test('AT-11: selecting a title shows that risk, hides the list, moves focus and sets the title', async () => {
    const dom = open();
    const doc = dom.window.document;
    const link = [...doc.querySelectorAll('#register tbody a')].find((a) => a.textContent.includes('Ransomware'));
    assert.equal(link.getAttribute('href'), '#risk/R-004');
    await go(dom, '#risk/R-004');
    assert.equal(doc.getElementById('view-list').hidden, true);
    assert.equal(doc.getElementById('view-detail').hidden, false);
    assert.equal(doc.activeElement.id, 'risk-heading');
    assert.match(doc.title, /^R-004: .* \| Alderwick Chart$/);
    assert.equal(doc.querySelectorAll('h1:not([hidden])').length >= 1, true);
    assert.match(text(doc, '#content'), /Review history/);
  });

  test('the back link returns to the register, keeping filters and sort', async () => {
    const dom = open();
    const doc = dom.window.document;
    doc.querySelector('th[data-key=owner] button').click();
    doc.getElementById('f-band').value = 'Medium';
    doc.getElementById('f-band').dispatchEvent(new dom.window.Event('change'));
    const before = ids(doc);
    await go(dom, '#risk/R-001');
    await go(dom, '#register-section');
    assert.equal(doc.getElementById('view-list').hidden, false);
    assert.equal(doc.getElementById('view-detail').hidden, true);
    assert.deepEqual(ids(doc), before);
    assert.equal(doc.title, 'Risk register | Alderwick Chart');
    assert.equal(doc.activeElement.id, 'register-heading');
  });

  test('opening the file with a risk address goes straight to that risk', () => {
    const doc = open(html, '#risk/R-002').window.document;
    assert.equal(doc.getElementById('view-detail').hidden, false);
    assert.match(text(doc, '#risk-heading'), /Subprocessor/i);
  });

  test('unknown, malformed and script-like addresses show a safe message and never echo the input', async () => {
    const dom = open();
    const doc = dom.window.document;
    for (const hash of ['#risk/R-999', '#risk/%E0%A4%A', '#risk/<img src=x onerror=alert(1)>', '#risk/']) {
      await go(dom, hash);
      assert.equal(text(doc, '#risk-heading'), 'Risk not found');
      assert.equal(doc.getElementById('error').hidden, false);
      assert.doesNotMatch(doc.getElementById('view-detail').textContent, /onerror|R-999|img/);
      assert.equal(doc.getElementById('view-detail').querySelector('img'), null);
    }
  });
});

describe('security', () => {
  test('AT-26: markup in the data is shown as text everywhere and nothing runs', () => {
    const evil = structuredClone(data);
    const payload = '<img src=x onerror="window.pwned=1"><script>window.pwned=1</script>';
    const r = evil.risks[0];
    r.title = payload;
    r.owner.name = payload;
    r.description = payload;
    r.controls[0].name = payload;
    r.treatment.actions[0].action = payload;
    r.history[0].summary = payload;
    evil.risks[4].acceptance.reason = payload;
    const source = html.replace(/(<script type="application\/json" id="risk-data">)[\s\S]*?(<\/script>)/, (_, a, b) => `${a}${escapeJson(JSON.stringify(evil))}${b}`);
    const dom = open(source);
    const doc = dom.window.document;
    assert.equal(dom.window.pwned, undefined);
    assert.equal(doc.querySelectorAll('img').length, 0);
    assert.ok(doc.getElementById('register').textContent.includes(payload));
    return go(dom, `#risk/${r.id}`).then(() => {
      assert.equal(doc.getElementById('view-detail').querySelectorAll('img, script').length, 0);
      assert.ok(doc.getElementById('view-detail').textContent.includes(payload));
      assert.equal(dom.window.pwned, undefined);
    });
  });

  test('a broken data block shows a message instead of an empty page', () => {
    const source = html.replace(/(<script type="application\/json" id="risk-data">)[\s\S]*?(<\/script>)/, (_, a, b) => `${a}{not json${b}`);
    const doc = open(source).window.document;
    assert.match(text(doc, '#main'), /could not be read/);
  });
});

describe('accessibility', () => {
  const rules = {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
    // jsdom has no layout engine, so contrast is checked in contrast.test.js and in real Chrome.
    rules: { 'color-contrast': { enabled: false } },
  };
  const violations = async (dom) => {
    dom.window.eval(axeSource);
    const results = await dom.window.axe.run(dom.window.document, rules);
    return results.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`).join('; ');
  };

  test('AT-25: axe finds nothing on the dashboard view', async () => {
    assert.equal(await violations(open()), '');
  });

  test('AT-25: axe finds nothing on the heat map inherent view with a filter on', async () => {
    const dom = open();
    dom.window.document.getElementById('heat-inherent').click();
    dom.window.document.querySelector('#heat-table .heat-btn').click();
    assert.equal(await violations(dom), '');
  });

  test('AT-25: axe finds nothing on the detail view', async () => {
    assert.equal(await violations(open(html, '#risk/R-005')), '');
  });

  test('structure: one h1 per view, skip link, banner, labelled filters and a status region', () => {
    const doc = open().window.document;
    assert.equal(doc.querySelectorAll('#view-list h1').length, 1);
    assert.equal(doc.querySelector('.skip-link').getAttribute('href'), '#main');
    assert.match(text(doc, 'header .banner'), /Synthetic data for demonstration/);
    for (const select of doc.querySelectorAll('select')) assert.ok(doc.querySelector(`label[for="${select.id}"]`));
    assert.equal(doc.getElementById('status').getAttribute('role'), 'status');
    for (const wrap of doc.querySelectorAll('.table-wrap')) {
      assert.equal(wrap.getAttribute('tabindex'), '0');
      assert.ok(wrap.getAttribute('aria-label'));
    }
  });
});
