import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { NOT_FOUND_TITLE, capitalize, controlSummary, detailTitle, findRisk, newestFirst } from '../src/detail-model.js';

const data = JSON.parse(readFileSync(new URL('../data/risks.json', import.meta.url), 'utf8'));

describe('detail model', () => {
  test('finds a risk by ID', () => {
    assert.equal(findRisk(data.risks, 'R-003').title, 'AI documentation assistant leaks patient data');
  });

  test('returns null for unknown, missing and malformed IDs', () => {
    for (const bad of ['R-999', 'r-001', 'R-1', 'R-001 ', '', null, undefined, 42, '<img src=x onerror=alert(1)>', 'R-001&id=R-002', '__proto__']) {
      assert.equal(findRisk(data.risks, bad), null, `id ${String(bad)}`);
    }
  });

  test('capitalises the first letter only', () => {
    assert.equal(capitalize('in progress'), 'In progress');
    assert.equal(capitalize('preventive'), 'Preventive');
  });

  test('summarises controls by status, in a fixed order', () => {
    const r001 = data.risks.find((r) => r.id === 'R-001');
    assert.equal(controlSummary(r001.controls), '4 controls: 3 in place, 1 partial');
    const r002 = data.risks.find((r) => r.id === 'R-002');
    assert.equal(controlSummary(r002.controls), '4 controls: 1 in place, 2 partial, 1 planned');
    assert.equal(controlSummary([{ status: 'planned' }]), '1 control: 1 planned');
  });

  test('history is shown newest first without changing the original', () => {
    const r005 = data.risks.find((r) => r.id === 'R-005');
    const before = r005.history.map((h) => h.date);
    assert.deepEqual(newestFirst(r005.history).map((h) => h.date), ['2026-11-20', '2026-11-10']);
    assert.deepEqual(r005.history.map((h) => h.date), before);
  });

  test('every page title is unique and says which risk it is', () => {
    const titles = data.risks.map((r) => detailTitle(r));
    assert.equal(new Set(titles).size, 5);
    assert.equal(detailTitle(data.risks[0]), 'R-001: Cloud storage misconfiguration exposes patient data | Alderwick Chart');
    assert.notEqual(NOT_FOUND_TITLE, 'Risk detail | Alderwick Chart');
  });
});
