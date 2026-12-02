import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { toRows } from '../src/register-model.js';
import {
  NO_FILTERS,
  acceptances,
  actionStats,
  averageScore,
  bandCounts,
  controlTotals,
  daysBetween,
  decisionCounts,
  filterRows,
  filterSummary,
  formatDays,
  hasFilters,
  heatGrid,
  heatTableRows,
  reductionPercent,
  summarize,
  upcoming,
} from '../src/dashboard-model.js';

const data = JSON.parse(readFileSync(new URL('../data/risks.json', import.meta.url), 'utf8'));
const risks = data.risks;
const asOf = data.company.as_of;
const rows = toRows(risks);
const ids = (list) => list.map((r) => r.id);

describe('dates', () => {
  test('daysBetween counts whole days, across months, years and leap days', () => {
    assert.equal(daysBetween('2026-11-25', '2026-11-25'), 0);
    assert.equal(daysBetween('2026-11-25', '2026-12-04'), 9);
    assert.equal(daysBetween('2026-11-25', '2027-02-18'), 85);
    assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2);
    assert.equal(daysBetween('2027-02-28', '2027-03-01'), 1);
    assert.equal(daysBetween('2026-12-04', '2026-11-25'), -9);
  });

  test('formatDays reads naturally', () => {
    assert.equal(formatDays(0), 'today');
    assert.equal(formatDays(1), 'tomorrow');
    assert.equal(formatDays(9), 'in 9 days');
    assert.equal(formatDays(-1), '1 day overdue');
    assert.equal(formatDays(-3), '3 days overdue');
  });
});

describe('summary figures', () => {
  test('risks move down the bands once controls are counted', () => {
    assert.deepEqual(bandCounts(risks, 'inherent'), { Low: 0, Medium: 0, High: 3, Critical: 2 });
    assert.deepEqual(bandCounts(risks, 'residual'), { Low: 0, Medium: 3, High: 2, Critical: 0 });
  });

  test('every risk is counted exactly once in each view', () => {
    for (const view of ['inherent', 'residual']) {
      const total = Object.values(bandCounts(risks, view)).reduce((a, b) => a + b, 0);
      assert.equal(total, risks.length);
    }
  });

  test('average scores and the reduction', () => {
    assert.equal(averageScore(risks, 'inherent'), 16.6);
    assert.equal(averageScore(risks, 'residual'), 9.4);
    assert.equal(reductionPercent(risks), 43);
    assert.equal(averageScore([], 'inherent'), 0);
    assert.equal(reductionPercent([]), 0);
  });

  test('controls: 19 in total, 9 in place, 6 partial, 4 planned', () => {
    assert.deepEqual(controlTotals(risks), { total: 19, 'in place': 9, partial: 6, planned: 4 });
  });

  test('decisions: four mitigate, one accept', () => {
    assert.deepEqual(decisionCounts(risks), { mitigate: 4, accept: 1, transfer: 0, avoid: 0 });
  });

  test('actions: 12 open, none overdue, the next due is R-005 on 4 Dec 2026', () => {
    const stats = actionStats(risks, asOf);
    assert.equal(stats.total, 12);
    assert.equal(stats.open, 12);
    assert.equal(stats.overdue, 0);
    assert.deepEqual([stats.next.date, stats.next.riskId], ['2026-12-04', 'R-005']);
  });

  test('actions: done ones are not open, and past-due open ones are overdue', () => {
    const copy = structuredClone(risks);
    copy[0].treatment.actions[0].status = 'done';
    copy[1].treatment.actions[0].due = '2026-11-01';
    const stats = actionStats(copy, asOf);
    assert.equal(stats.open, 11);
    assert.equal(stats.overdue, 1);
    assert.equal(stats.next.riskId, 'R-002');
    assert.equal(stats.next.date, '2026-11-01');
  });

  test('actions with no open items give no next action', () => {
    const copy = structuredClone(risks);
    for (const r of copy) for (const a of r.treatment.actions) a.status = 'done';
    assert.equal(actionStats(copy, asOf).next, null);
  });

  test('acceptances: R-005 ends in 85 days', () => {
    assert.deepEqual(acceptances(risks, asOf), [{ riskId: 'R-005', expires_on: '2027-02-18', days: 85 }]);
  });

  test('summarize puts it all together', () => {
    const s = summarize(risks, asOf);
    assert.equal(s.total, 5);
    assert.equal(s.reductionPct, 43);
    assert.equal(s.controls.total, 19);
    assert.equal(s.acceptances.length, 1);
  });
});

describe('upcoming items', () => {
  const items = upcoming(risks, asOf, 10);

  test('are in date order, with ties broken by kind and then ID', () => {
    const keys = items.map((i) => `${i.date} ${i.riskId}`);
    assert.deepEqual(keys, [...keys].sort());
    assert.deepEqual(items.slice(0, 3).map((i) => [i.date, i.riskId, i.kind]), [
      ['2026-12-04', 'R-005', 'Action due'],
      ['2026-12-18', 'R-002', 'Action due'],
      ['2026-12-18', 'R-004', 'Action due'],
    ]);
  });

  test('respect the limit and carry days from the as-of date', () => {
    assert.equal(items.length, 10);
    assert.equal(items[0].days, 9);
    assert.equal(upcoming(risks, asOf, 3).length, 3);
  });

  test('include reviews and acceptance expiries when there is room', () => {
    const all = upcoming(risks, asOf, 100);
    assert.equal(all.filter((i) => i.kind === 'Review due').length, 5);
    assert.equal(all.filter((i) => i.kind === 'Acceptance expires').length, 1);
    assert.equal(all.filter((i) => i.kind === 'Action due').length, 12);
    assert.deepEqual(all.find((i) => i.kind === 'Acceptance expires').riskId, 'R-005');
  });

  test('on the same date an action comes before an acceptance expiry, then a review', () => {
    const copy = structuredClone(risks);
    const r5 = copy[4];
    r5.treatment.actions[0].due = '2027-02-18';
    r5.acceptance.expires_on = '2027-02-18';
    r5.next_review = '2027-02-18';
    const same = upcoming(copy, asOf, 100).filter((i) => i.date === '2027-02-18' && i.riskId === 'R-005');
    assert.deepEqual(same.map((i) => i.kind), ['Action due', 'Acceptance expires', 'Review due']);
  });
});

describe('heat map grid', () => {
  test('is 5 by 5, starting at likelihood 5 at the top and impact 1 on the left', () => {
    const grid = heatGrid(risks, 'residual');
    assert.equal(grid.length, 5);
    for (const row of grid) assert.equal(row.length, 5);
    assert.deepEqual([grid[0][0].likelihood, grid[0][0].impact], [5, 1]);
    assert.deepEqual([grid[4][4].likelihood, grid[4][4].impact], [1, 5]);
  });

  test('every cell score is likelihood x impact and bands match the scoring rules', () => {
    for (const view of ['inherent', 'residual']) {
      for (const cell of heatGrid(risks, view).flat()) {
        assert.equal(cell.score, cell.likelihood * cell.impact);
      }
    }
    const cell = (grid, l, i) => grid[5 - l][i - 1];
    const grid = heatGrid(risks, 'residual');
    assert.equal(cell(grid, 5, 5).band, 'Critical');
    assert.equal(cell(grid, 1, 1).band, 'Low');
    assert.equal(cell(grid, 3, 4).band, 'High');
  });

  test('AT-06: residual cell for likelihood 3 and impact 4 holds R-002 and R-004', () => {
    const cell = heatGrid(risks, 'residual')[5 - 3][4 - 1];
    assert.deepEqual(cell.ids, ['R-002', 'R-004']);
  });

  test('AT-07: inherent cell for likelihood 4 and impact 5 holds R-001 and R-004', () => {
    const cell = heatGrid(risks, 'inherent')[5 - 4][5 - 1];
    assert.deepEqual(cell.ids, ['R-001', 'R-004']);
  });

  test('every risk appears in exactly one cell per view', () => {
    for (const view of ['inherent', 'residual']) {
      const placed = heatGrid(risks, view).flat().flatMap((c) => c.ids).sort();
      assert.deepEqual(placed, ['R-001', 'R-002', 'R-003', 'R-004', 'R-005']);
    }
  });

  test('AT-09: the text table lists every risk with its scores, matching the grid', () => {
    for (const view of ['inherent', 'residual']) {
      const table = heatTableRows(risks, view);
      assert.equal(table.length, 5);
      for (const row of table) {
        const cell = heatGrid(risks, view).flat().find((c) => c.ids.includes(row.id));
        assert.deepEqual([row.likelihood, row.impact, row.score, row.band], [cell.likelihood, cell.impact, cell.score, cell.band]);
      }
    }
    assert.deepEqual(ids(heatTableRows(risks, 'residual')), ['R-002', 'R-004', 'R-003', 'R-001', 'R-005']);
  });
});

describe('register filters', () => {
  test('no filters keeps every row', () => {
    assert.deepEqual(ids(filterRows(rows, NO_FILTERS)), ids(rows));
    assert.equal(hasFilters(NO_FILTERS), false);
    assert.deepEqual(filterSummary(NO_FILTERS), []);
  });

  test('AT-04: residual band High leaves R-002 and R-004', () => {
    assert.deepEqual(ids(filterRows(rows, { ...NO_FILTERS, band: 'High' })).sort(), ['R-002', 'R-004']);
  });

  test('category, status and owner filters', () => {
    assert.deepEqual(ids(filterRows(rows, { ...NO_FILTERS, category: 'AI' })), ['R-003']);
    assert.deepEqual(ids(filterRows(rows, { ...NO_FILTERS, status: 'Accepted' })), ['R-005']);
    assert.deepEqual(ids(filterRows(rows, { ...NO_FILTERS, owner: 'Priya Raman' })), ['R-001']);
  });

  test('AT-08: a heat map cell filter leaves the risks in that cell', () => {
    const cell = { view: 'residual', likelihood: 3, impact: 4 };
    assert.deepEqual(ids(filterRows(rows, { ...NO_FILTERS, cell })).sort(), ['R-002', 'R-004']);
    const inherentCell = { view: 'inherent', likelihood: 4, impact: 5 };
    assert.deepEqual(ids(filterRows(rows, { ...NO_FILTERS, cell: inherentCell })).sort(), ['R-001', 'R-004']);
  });

  test('filters combine, and can leave nothing', () => {
    assert.deepEqual(ids(filterRows(rows, { ...NO_FILTERS, band: 'High', category: 'Resilience' })), ['R-004']);
    assert.deepEqual(filterRows(rows, { ...NO_FILTERS, band: 'Critical' }), []);
  });

  test('filters keep the order they were given', () => {
    assert.deepEqual(ids(filterRows(rows, { ...NO_FILTERS, band: 'Medium' })), ['R-001', 'R-003', 'R-005']);
  });

  test('summary names each active filter in plain words', () => {
    const filters = { category: 'Cloud', band: 'High', status: '', owner: '', cell: { view: 'residual', likelihood: 3, impact: 4 } };
    assert.equal(hasFilters(filters), true);
    assert.deepEqual(filterSummary(filters), ['Category Cloud', 'Residual band High', 'Heat map cell (residual) likelihood 3, impact 4']);
  });
});
