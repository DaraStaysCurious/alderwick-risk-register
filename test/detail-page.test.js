import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

import { mountDetail } from '../js/detail-render.js';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const html = readFileSync(new URL('../detail.html', import.meta.url), 'utf8');
const data = JSON.parse(readFileSync(new URL('../data/risks.json', import.meta.url), 'utf8'));

function loadDetail(id, risks = data.risks) {
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const shown = mountDetail(dom.window.document, risks, id);
  return { dom, doc: dom.window.document, shown };
}

const headings = (doc, tag) => [...doc.querySelectorAll(tag)].map((h) => h.textContent);
const section = (doc, title) => [...doc.querySelectorAll('section')].find((s) => s.querySelector('h2').textContent === title);
const rowsOf = (table) => [...table.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim()));

describe('detail page: R-001 (AT-10)', () => {
  const { doc, shown } = loadDetail('R-001');
  const risk = data.risks[0];

  test('shows the risk', () => {
    assert.equal(shown, true);
    assert.equal(doc.getElementById('risk-heading').textContent, risk.title);
    assert.equal(doc.getElementById('risk-id').textContent, 'R-001');
    assert.equal(doc.getElementById('risk-id').hidden, false);
    assert.equal(doc.getElementById('error').hidden, true);
  });

  test('cause, event and consequence are all shown', () => {
    const text = section(doc, 'What could go wrong').textContent;
    for (const part of [risk.statement.cause, risk.statement.event, risk.statement.consequence]) {
      assert.ok(text.includes(part), part);
    }
    assert.ok(text.includes('Scanned chart document storage'));
  });

  test('both scores are calculated and shown with their rationale', () => {
    const rows = rowsOf(section(doc, 'Risk scores'));
    assert.equal(rows.length, 2);
    assert.match(rows[0][0], /^Inherent$/);
    assert.match(rows[0][1], /^4 \(Likely\)$/);
    assert.match(rows[0][2], /^5 \(Severe\)$/);
    assert.match(rows[0][3], /^20 Critical \(4 × 5\)$/);
    assert.equal(rows[0][4], risk.inherent.rationale);
    assert.match(rows[1][0], /^Residual$/);
    assert.match(rows[1][1], /^2 \(Unlikely\)$/);
    assert.match(rows[1][2], /^4 \(Major\)$/);
    assert.match(rows[1][3], /^8 Medium \(2 × 4\)$/);
    assert.equal(rows[1][4], risk.residual.rationale);
  });

  test('four controls are listed, each with its ISO 27001 reference', () => {
    const rows = rowsOf(section(doc, 'Controls'));
    assert.equal(rows.length, 4);
    rows.forEach((row, i) => {
      assert.equal(row[0], risk.controls[i].id);
      assert.equal(row[1], risk.controls[i].description);
      assert.equal(row[4], risk.controls[i].iso_ref);
    });
    assert.equal(rows[2][3], 'Partial');
    assert.match(section(doc, 'Controls').textContent, /4 controls: 3 in place, 1 partial/);
  });

  test('treatment shows recommendation, decision, rationale and two actions with owners and dates', () => {
    const treatment = section(doc, 'Treatment');
    assert.ok(treatment.textContent.includes(risk.treatment.analyst_recommendation));
    assert.ok(treatment.textContent.includes(risk.treatment.rationale));
    assert.match(treatment.querySelector('dl').textContent, /Owner decision\s*Mitigate/);
    const rows = rowsOf(treatment);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], ['Extend code scanning to the remaining 4 release pipelines', 'Priya Raman', '29 Jan 2027', 'In progress']);
    assert.deepEqual(rows[1], ['Run a storage exposure test and report results to the CISO', 'Priya Raman', '26 Feb 2027', 'Planned']);
  });

  test('regulatory drivers and review history are shown; there is no acceptance section', () => {
    assert.match(section(doc, 'Regulatory drivers').textContent, /45 CFR 164\.312\(a\)\(1\)/);
    assert.deepEqual(rowsOf(section(doc, 'Review history')), [['10 Nov 2026', 'Dara', 'Initial assessment']]);
    assert.equal(section(doc, 'Risk acceptance'), undefined);
  });

  test('the page title names the risk', () => {
    assert.equal(doc.title, 'R-001: Cloud storage misconfiguration exposes patient data | Alderwick Chart');
  });
});

describe('detail page: R-005 (AT-11)', () => {
  const { doc } = loadDetail('R-005');
  const acceptance = data.risks[4].acceptance;

  test('shows the acceptance record with approver, expiry date and conditions', () => {
    const block = section(doc, 'Risk acceptance');
    assert.ok(block, 'expected a Risk acceptance section');
    const text = block.textContent.replace(/\s+/g, ' ');
    // dt and dd text sit side by side with no space between them in textContent.
    assert.match(text, /Approved by\s*Dr\. Elena Voss, CISO/);
    assert.match(text, /Approved on\s*20 Nov 2026/);
    assert.match(text, /Expires on\s*18 Feb 2027/);
    assert.ok(text.includes(acceptance.conditions));
    assert.equal(block.querySelectorAll('time').length, 2);
    assert.equal(block.querySelectorAll('time')[1].getAttribute('datetime'), '2027-02-18');
  });

  test('shows the disagreement between analyst recommendation and owner decision', () => {
    const treatment = section(doc, 'Treatment').textContent.replace(/\s+/g, ' ');
    assert.match(treatment, /Analyst recommendation\s*Mitigate now\./);
    assert.match(treatment, /Owner decision\s*Accept/);
  });

  test('review history is newest first', () => {
    const rows = rowsOf(section(doc, 'Review history'));
    assert.deepEqual(rows.map((r) => r[0]), ['20 Nov 2026', '10 Nov 2026']);
  });
});

describe('detail page: every risk renders', () => {
  for (const risk of data.risks) {
    test(`${risk.id} shows all its controls, actions and history`, () => {
      const { doc, shown } = loadDetail(risk.id);
      assert.equal(shown, true);
      assert.equal(rowsOf(section(doc, 'Controls')).length, risk.controls.length);
      assert.equal(rowsOf(section(doc, 'Treatment')).length, risk.treatment.actions.length);
      assert.equal(rowsOf(section(doc, 'Review history')).length, risk.history.length);
      assert.equal(Boolean(section(doc, 'Risk acceptance')), risk.acceptance !== null);
    });
  }
});

describe('detail page: risk not found', () => {
  for (const [label, id] of [['unknown ID', 'R-999'], ['missing ID', null], ['malformed ID', 'banana'], ['empty ID', '']]) {
    test(`${label} shows a clear message and no risk content`, () => {
      const { doc, shown } = loadDetail(id);
      assert.equal(shown, false);
      assert.equal(doc.getElementById('risk-heading').textContent, 'Risk not found');
      assert.equal(doc.title, 'Risk not found | Alderwick Chart');
      const error = doc.getElementById('error');
      assert.equal(error.hidden, false);
      assert.equal(error.getAttribute('role'), 'alert');
      assert.match(error.textContent, /Go back to the register/);
      assert.equal(doc.getElementById('content').children.length, 0);
      assert.equal(doc.getElementById('risk-id').hidden, true);
      assert.equal(doc.querySelector('nav.back a').getAttribute('href'), 'index.html');
    });
  }

  test('the ID from the address is never echoed into the page', () => {
    const attack = '<img src=x onerror=alert(1)>';
    const { doc } = loadDetail(attack);
    assert.equal(doc.body.textContent.includes('onerror'), false);
    assert.equal(doc.querySelectorAll('img').length, 0);
  });
});

describe('detail page: structure and safety', () => {
  test('one main heading, a skip link first, a back link, banner before main', () => {
    const { dom, doc } = loadDetail('R-002');
    assert.equal(doc.querySelectorAll('h1').length, 1);
    assert.equal(doc.documentElement.lang, 'en');
    const first = doc.querySelector('a[href], button, [tabindex]');
    assert.equal(first.getAttribute('href'), '#main');
    assert.match(doc.querySelector('.banner').textContent, /Synthetic data for demonstration\. Do not enter real patient or company information\./);
    assert.ok(doc.querySelector('.banner').compareDocumentPosition(doc.querySelector('main')) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
    assert.equal(doc.querySelector('nav.back a').getAttribute('href'), 'index.html');
  });

  test('every section is labelled by its heading, and every table has a name and row/column headers', () => {
    const { doc } = loadDetail('R-002');
    for (const s of doc.querySelectorAll('section')) {
      const heading = doc.getElementById(s.getAttribute('aria-labelledby'));
      assert.ok(heading, 'section must point at a real heading');
      assert.equal(heading.tagName, 'H2');
    }
    for (const wrap of doc.querySelectorAll('.table-wrap')) {
      assert.equal(wrap.getAttribute('role'), 'region');
      assert.equal(wrap.getAttribute('tabindex'), '0');
      assert.ok(wrap.getAttribute('aria-label'));
      assert.ok(wrap.querySelector('caption'));
      for (const th of wrap.querySelectorAll('thead th')) assert.equal(th.getAttribute('scope'), 'col');
    }
    assert.deepEqual(headings(doc, 'h3'), ['Actions']);
  });

  test('AT-26: markup in any field is shown as plain text and nothing runs', () => {
    const attack = '<img src=x onerror=alert(1)>';
    const risks = structuredClone(data.risks);
    const r = risks[4];
    r.title = attack;
    r.statement.cause = '<script>window.__pwned = true</script>';
    r.controls[0].description = attack;
    r.controls[0].iso_ref = '<b onmouseover=alert(1)>A.8.2</b>';
    r.treatment.actions[0].owner = attack;
    r.acceptance.conditions = '<iframe src=javascript:alert(1)></iframe>';
    r.regulatory_drivers = [attack];
    r.history[0].summary = attack;
    const { dom, doc } = loadDetail('R-005', risks);
    assert.equal(doc.querySelectorAll('main img, main script, main iframe, main b').length, 0);
    assert.equal(doc.getElementById('risk-heading').textContent, attack);
    assert.ok(section(doc, 'Controls').textContent.includes(attack));
    assert.ok(section(doc, 'Risk acceptance').textContent.includes('<iframe src=javascript:alert(1)></iframe>'));
    assert.equal(dom.window.__pwned, undefined);
  });

  for (const id of ['R-001', 'R-005', 'R-999']) {
    test(`AT-25 (structure): axe finds no WCAG 2.2 AA failures for ${id}`, async () => {
      const { dom } = loadDetail(id);
      dom.window.eval(axeSource);
      const results = await dom.window.axe.run(dom.window.document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
        rules: { 'color-contrast': { enabled: false } }, // checked in contrast.test.js
      });
      const summary = results.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`).join('; ');
      assert.equal(summary, '');
    });
  }
});
