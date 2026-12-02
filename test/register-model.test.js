import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { COLUMNS, DEFAULT_SORT, formatDate, nextSort, sortRows, toRows } from '../src/register-model.js';

const data = JSON.parse(readFileSync(new URL('../data/risks.json', import.meta.url), 'utf8'));
const rows = toRows(data.risks);
const ids = (list) => list.map((r) => r.id);

describe('register model', () => {
  test('AT-03: default order is residual score high to low, ties by inherent score, then ID', () => {
    const sorted = sortRows(rows, DEFAULT_SORT.key, DEFAULT_SORT.direction);
    assert.deepEqual(ids(sorted), ['R-004', 'R-002', 'R-003', 'R-001', 'R-005']);
  });

  test('AT-05: sorting by owner runs A to Z by owner name, and flips back', () => {
    assert.deepEqual(ids(sortRows(rows, 'owner', 'asc')), ['R-005', 'R-003', 'R-002', 'R-001', 'R-004']);
    assert.deepEqual(ids(sortRows(rows, 'owner', 'desc')), ['R-004', 'R-001', 'R-002', 'R-003', 'R-005']);
  });

  test('sorting does not change the original list', () => {
    const before = ids(rows);
    sortRows(rows, 'owner', 'desc');
    assert.deepEqual(ids(rows), before);
  });

  test('every column sorts in both directions without losing or repeating a row', () => {
    for (const column of COLUMNS) {
      for (const direction of ['asc', 'desc']) {
        const sorted = ids(sortRows(rows, column.key, direction));
        assert.deepEqual([...sorted].sort(), ['R-001', 'R-002', 'R-003', 'R-004', 'R-005'], `${column.key} ${direction}`);
      }
    }
  });

  test('score columns sort by number, not by text', () => {
    assert.deepEqual(ids(sortRows(rows, 'residual', 'asc')), ['R-005', 'R-001', 'R-003', 'R-004', 'R-002']);
    // R-001 and R-004 both score 20 inherent; the one with the higher residual score comes first.
    assert.deepEqual(ids(sortRows(rows, 'inherent', 'desc')).slice(0, 2), ['R-004', 'R-001']);
  });

  test('next review sorts by date', () => {
    // Same-date risks keep the default order: R-004 before R-002, and R-003 before R-001.
    assert.deepEqual(ids(sortRows(rows, 'next_review', 'asc')), ['R-005', 'R-004', 'R-002', 'R-003', 'R-001']);
  });

  test('equal values fall back to the default order, so results are stable', () => {
    // Four risks share the status "In treatment". They must stay in default order
    // whichever way the column is sorted.
    assert.deepEqual(ids(sortRows(rows, 'status', 'asc')), ['R-005', 'R-004', 'R-002', 'R-003', 'R-001']);
    assert.deepEqual(ids(sortRows(rows, 'status', 'desc')), ['R-004', 'R-002', 'R-003', 'R-001', 'R-005']);
  });

  test('clicking a header: same column flips, new column starts at its natural direction', () => {
    assert.deepEqual(nextSort({ key: 'residual', direction: 'desc' }, 'residual'), { key: 'residual', direction: 'asc' });
    assert.deepEqual(nextSort({ key: 'residual', direction: 'asc' }, 'residual'), { key: 'residual', direction: 'desc' });
    assert.deepEqual(nextSort({ key: 'residual', direction: 'desc' }, 'owner'), { key: 'owner', direction: 'asc' });
    assert.deepEqual(nextSort({ key: 'owner', direction: 'asc' }, 'inherent'), { key: 'inherent', direction: 'desc' });
  });

  test('scores in rows are calculated from likelihood and impact', () => {
    const r001 = rows.find((r) => r.id === 'R-001');
    assert.deepEqual(r001.inherent, { likelihood: 4, impact: 5, score: 20, band: 'Critical' });
    assert.deepEqual(r001.residual, { likelihood: 2, impact: 4, score: 8, band: 'Medium' });
  });

  test('decisions are shown with a capital letter', () => {
    assert.equal(rows.find((r) => r.id === 'R-005').treatment, 'Accept');
    assert.equal(rows.find((r) => r.id === 'R-001').treatment, 'Mitigate');
  });

  test('dates are formatted from the text, with no time zone shift', () => {
    assert.equal(formatDate('2027-05-10'), '10 May 2027');
    assert.equal(formatDate('2027-02-04'), '4 Feb 2027');
    assert.equal(formatDate('2026-12-31'), '31 Dec 2026');
    assert.equal(formatDate('2027-01-01'), '1 Jan 2027');
  });
});
