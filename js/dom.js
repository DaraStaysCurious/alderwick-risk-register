// Small helpers for building page content. Everything is set as plain text
// (textContent), never as HTML, so a crafted value cannot run as a script.

import { formatDate } from '../src/register-model.js';

/** Create an element with optional class and plain text. */
export function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** "10 May 2027" inside a time element that also carries the machine-readable date. */
export function dateNode(doc, iso) {
  const time = el(doc, 'time', '', formatDate(iso));
  time.setAttribute('datetime', iso);
  return time;
}

/** Score, band name (always written out) and the likelihood x impact behind it. */
export function scoreFragment(doc, assessment) {
  const fragment = doc.createDocumentFragment();
  fragment.append(
    el(doc, 'span', 'score', String(assessment.score)),
    ' ',
    el(doc, 'span', `band band-${assessment.band.toLowerCase()}`, assessment.band),
    ' ',
    el(doc, 'span', 'factors', `(${assessment.likelihood} × ${assessment.impact})`),
  );
  return fragment;
}
