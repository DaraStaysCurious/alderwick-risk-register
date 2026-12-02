// Data shaping and sorting for the register table.
// Pure functions: no DOM, so tests can run them directly.

import { assess } from './scoring.js';

export const COLUMNS = Object.freeze([
  Object.freeze({ key: 'id', label: 'ID', firstDirection: 'asc' }),
  Object.freeze({ key: 'title', label: 'Risk', firstDirection: 'asc' }),
  Object.freeze({ key: 'category', label: 'Category', firstDirection: 'asc' }),
  Object.freeze({ key: 'owner', label: 'Owner', firstDirection: 'asc' }),
  Object.freeze({ key: 'inherent', label: 'Inherent score', firstDirection: 'desc' }),
  Object.freeze({ key: 'residual', label: 'Residual score', firstDirection: 'desc' }),
  Object.freeze({ key: 'treatment', label: 'Treatment', firstDirection: 'asc' }),
  Object.freeze({ key: 'status', label: 'Status', firstDirection: 'asc' }),
  Object.freeze({ key: 'next_review', label: 'Next review', firstDirection: 'asc' }),
]);

/** Default order: residual score, highest first (ties broken by inherent score, then ID). */
export const DEFAULT_SORT = Object.freeze({ key: 'residual', direction: 'desc' });

const DECISION_LABELS = Object.freeze({
  mitigate: 'Mitigate',
  accept: 'Accept',
  transfer: 'Transfer',
  avoid: 'Avoid',
});

/** "mitigate" becomes "Mitigate". */
export function decisionLabel(decision) {
  return DECISION_LABELS[decision] ?? decision;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-05-10" becomes "10 May 2027", read from the text so no time zone is involved. */
export function formatDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS.at(month - 1)} ${year}`;
}

/** One flat row per risk, with the scores calculated (never read from the data). */
export function toRows(risks) {
  return risks.map((risk) => ({
    id: risk.id,
    title: risk.title,
    category: risk.category,
    owner: { name: risk.owner.name, title: risk.owner.title },
    inherent: assess(risk.inherent.likelihood, risk.inherent.impact),
    residual: assess(risk.residual.likelihood, risk.residual.impact),
    treatment: decisionLabel(risk.treatment.decision),
    status: risk.status,
    next_review: risk.next_review,
  }));
}

const compareText = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });

// Tie-breakers always run in the default order: residual high to low,
// inherent high to low, then ID.
function compareDefault(a, b) {
  return b.residual.score - a.residual.score || b.inherent.score - a.inherent.score || compareText(a.id, b.id);
}

function comparePrimary(key, a, b) {
  switch (key) {
    case 'owner':
      return compareText(a.owner.name, b.owner.name);
    case 'inherent':
    case 'residual':
      return a[key].score - b[key].score;
    case 'next_review':
      return a.next_review < b.next_review ? -1 : a.next_review > b.next_review ? 1 : 0;
    default:
      return compareText(String(a[key]), String(b[key]));
  }
}

/** Returns a new, sorted array. The input is not changed. */
export function sortRows(rows, key, direction) {
  const sign = direction === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => sign * comparePrimary(key, a, b) || compareDefault(a, b));
}

/** What a click on a column header does: same column flips direction, a new column starts at its natural direction. */
export function nextSort(current, key) {
  if (current.key === key) {
    return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
  }
  const column = COLUMNS.find((c) => c.key === key);
  return { key, direction: column ? column.firstDirection : 'asc' };
}

export function columnLabel(key) {
  const column = COLUMNS.find((c) => c.key === key);
  return column ? column.label : key;
}
