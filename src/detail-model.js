// Small helpers for the risk detail page. Pure functions: no DOM.

const ID_PATTERN = /^R-\d{3}$/;

/** Find a risk by ID. Anything that is not a well-formed ID, or has no match, returns null. */
export function findRisk(risks, id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) return null;
  return risks.find((risk) => risk.id === id) ?? null;
}

/** "in progress" becomes "In progress". */
export function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "4 controls: 3 in place, 1 partial" */
export function controlSummary(controls) {
  const counts = {};
  for (const control of controls) counts[control.status] = (counts[control.status] ?? 0) + 1;
  const parts = ['in place', 'partial', 'planned'].filter((status) => counts[status]).map((status) => `${counts[status]} ${status}`);
  return `${controls.length} ${controls.length === 1 ? 'control' : 'controls'}: ${parts.join(', ')}`;
}

/** Newest entry first. Entries on the same date keep their original order. */
export function newestFirst(history) {
  return [...history].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Every page gets its own title, so screen reader users know where they are. */
export function detailTitle(risk) {
  return `${risk.id}: ${risk.title} | Alderwick Chart`;
}

export const NOT_FOUND_TITLE = 'Risk not found | Alderwick Chart';
