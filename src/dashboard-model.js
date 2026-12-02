// Figures for the summary dashboard, the heat map and the register filters.
// Pure functions: no DOM and no clock. "Today" is always the as-of date in the
// data, so the same data always gives the same page.

import { BANDS, assess } from './scoring.js';

export const BAND_NAMES = Object.freeze(BANDS.map((band) => band.name));

const KIND_ORDER = ['Action due', 'Acceptance expires', 'Review due'];

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/** Whole days from one YYYY-MM-DD date to another (negative when the second is earlier). */
export function daysBetween(fromIso, toIso) {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

/** 9 becomes "in 9 days"; -3 becomes "3 days overdue". */
export function formatDays(days) {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return '1 day overdue';
  return days > 0 ? `in ${days} days` : `${-days} days overdue`;
}

// ---------------------------------------------------------------------------
// Summary figures
// ---------------------------------------------------------------------------

const scoreOf = (risk, view) => assess(risk[view].likelihood, risk[view].impact);

/** How many risks sit in each band, for the "inherent" or "residual" view. */
export function bandCounts(risks, view) {
  const counts = Object.fromEntries(BAND_NAMES.map((name) => [name, 0]));
  for (const risk of risks) counts[scoreOf(risk, view).band] += 1;
  return counts;
}

function scoreSum(risks, view) {
  return risks.reduce((sum, risk) => sum + scoreOf(risk, view).score, 0);
}

/** Average score to one decimal place. */
export function averageScore(risks, view) {
  if (risks.length === 0) return 0;
  return Math.round((scoreSum(risks, view) / risks.length) * 10) / 10;
}

/** How much lower the residual scores are than the inherent ones, in whole percent. */
export function reductionPercent(risks) {
  const inherent = scoreSum(risks, 'inherent');
  if (inherent === 0) return 0;
  return Math.round((1 - scoreSum(risks, 'residual') / inherent) * 100);
}

export function controlTotals(risks) {
  const totals = { total: 0, 'in place': 0, partial: 0, planned: 0 };
  for (const risk of risks) {
    for (const control of risk.controls) {
      totals.total += 1;
      if (control.status in totals) totals[control.status] += 1;
    }
  }
  return totals;
}

export function decisionCounts(risks) {
  const counts = { mitigate: 0, accept: 0, transfer: 0, avoid: 0 };
  for (const risk of risks) counts[risk.treatment.decision] += 1;
  return counts;
}

/** Open actions (anything not done), how many are overdue, and the next one due. */
export function actionStats(risks, asOf) {
  const open = [];
  let total = 0;
  for (const risk of risks) {
    for (const action of risk.treatment.actions ?? []) {
      total += 1;
      if (action.status !== 'done') open.push({ date: action.due, riskId: risk.id, action: action.action });
    }
  }
  open.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.riskId < b.riskId ? -1 : a.riskId > b.riskId ? 1 : 0));
  return {
    total,
    open: open.length,
    overdue: open.filter((item) => item.date < asOf).length,
    next: open[0] ?? null,
  };
}

/** Accepted risks, soonest expiry first. */
export function acceptances(risks, asOf) {
  return risks
    .filter((risk) => risk.acceptance)
    .map((risk) => ({ riskId: risk.id, expires_on: risk.acceptance.expires_on, days: daysBetween(asOf, risk.acceptance.expires_on) }))
    .sort((a, b) => a.days - b.days || (a.riskId < b.riskId ? -1 : 1));
}

/** The next dated things to deal with: actions, acceptance expiries and reviews. */
export function upcoming(risks, asOf, limit = 10) {
  const items = [];
  for (const risk of risks) {
    for (const action of risk.treatment.actions ?? []) {
      if (action.status === 'done') continue;
      items.push({ date: action.due, kind: 'Action due', text: action.action, riskId: risk.id, riskTitle: risk.title, owner: action.owner });
    }
    if (risk.acceptance) {
      items.push({
        date: risk.acceptance.expires_on,
        kind: 'Acceptance expires',
        text: 'Risk acceptance ends. Renew it or finish the fix.',
        riskId: risk.id,
        riskTitle: risk.title,
        owner: risk.owner.name,
      });
    }
    items.push({ date: risk.next_review, kind: 'Review due', text: 'Scheduled risk review', riskId: risk.id, riskTitle: risk.title, owner: risk.owner.name });
  }
  items.sort(
    (a, b) =>
      (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      (a.riskId < b.riskId ? -1 : a.riskId > b.riskId ? 1 : 0),
  );
  return items.slice(0, limit).map((item) => ({ ...item, days: daysBetween(asOf, item.date) }));
}

/** Everything the summary tiles and charts need, in one object. */
export function summarize(risks, asOf) {
  return {
    total: risks.length,
    decisions: decisionCounts(risks),
    inherentBands: bandCounts(risks, 'inherent'),
    residualBands: bandCounts(risks, 'residual'),
    avgInherent: averageScore(risks, 'inherent'),
    avgResidual: averageScore(risks, 'residual'),
    reductionPct: reductionPercent(risks),
    controls: controlTotals(risks),
    actions: actionStats(risks, asOf),
    acceptances: acceptances(risks, asOf),
  };
}

// ---------------------------------------------------------------------------
// Heat map
// ---------------------------------------------------------------------------

/**
 * The 5x5 grid, top row = likelihood 5, left column = impact 1.
 * Each cell has its score, band and the sorted IDs of the risks inside it.
 */
export function heatGrid(risks, view) {
  const rows = [];
  for (let likelihood = 5; likelihood >= 1; likelihood -= 1) {
    const row = [];
    for (let impact = 1; impact <= 5; impact += 1) {
      const { score, band } = assess(likelihood, impact);
      const ids = risks
        .filter((risk) => risk[view].likelihood === likelihood && risk[view].impact === impact)
        .map((risk) => risk.id)
        .sort();
      row.push({ likelihood, impact, score, band, ids });
    }
    rows.push(row);
  }
  return rows;
}

/** The same information as the grid, as plain rows: highest score first, then ID. */
export function heatTableRows(risks, view) {
  return risks
    .map((risk) => ({ id: risk.id, title: risk.title, ...scoreOf(risk, view) }))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// ---------------------------------------------------------------------------
// Register filters
// ---------------------------------------------------------------------------

export const NO_FILTERS = Object.freeze({ category: '', band: '', status: '', owner: '', cell: null });

/** Keep the rows that match every active filter. Band means the residual band. */
export function filterRows(rows, filters) {
  return rows.filter(
    (row) =>
      (!filters.category || row.category === filters.category) &&
      (!filters.band || row.residual.band === filters.band) &&
      (!filters.status || row.status === filters.status) &&
      (!filters.owner || row.owner.name === filters.owner) &&
      (!filters.cell || (row[filters.cell.view].likelihood === filters.cell.likelihood && row[filters.cell.view].impact === filters.cell.impact)),
  );
}

export function hasFilters(filters) {
  return Boolean(filters.category || filters.band || filters.status || filters.owner || filters.cell);
}

/** Plain-language list of the filters that are on. */
export function filterSummary(filters) {
  const parts = [];
  if (filters.category) parts.push(`Category ${filters.category}`);
  if (filters.band) parts.push(`Residual band ${filters.band}`);
  if (filters.status) parts.push(`Status ${filters.status}`);
  if (filters.owner) parts.push(`Owner ${filters.owner}`);
  if (filters.cell) parts.push(`Heat map cell (${filters.cell.view}) likelihood ${filters.cell.likelihood}, impact ${filters.cell.impact}`);
  return parts;
}
