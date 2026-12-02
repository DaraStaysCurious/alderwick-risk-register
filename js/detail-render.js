// Draws the risk detail page. All content is set as plain text.

import { IMPACT_LABELS, LIKELIHOOD_LABELS, assess } from '../src/scoring.js';
import { decisionLabel } from '../src/register-model.js';
import { NOT_FOUND_TITLE, capitalize, controlSummary, detailTitle, findRisk, newestFirst } from '../src/detail-model.js';
import { dateNode, el, scoreFragment } from './dom.js';

function section(doc, id, title) {
  const wrapper = doc.createElement('section');
  wrapper.setAttribute('aria-labelledby', id);
  const heading = el(doc, 'h2', '', title);
  heading.id = id;
  wrapper.append(heading);
  return wrapper;
}

/** A list of term and value pairs. Values may be text or a node. */
function facts(doc, pairs) {
  const list = el(doc, 'dl', 'facts');
  for (const [term, value] of pairs) {
    list.append(el(doc, 'dt', '', term));
    const description = doc.createElement('dd');
    description.append(value);
    list.append(description);
  }
  return list;
}

/** A table inside a keyboard-reachable scroll box, so the page itself never scrolls sideways. */
function tableBlock(doc, label, headers, rows, { rowHeader = false } = {}) {
  const wrap = el(doc, 'div', 'table-wrap');
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', label);
  wrap.tabIndex = 0;

  const table = el(doc, 'table', 'detail-table');
  table.append(el(doc, 'caption', 'visually-hidden', label));

  const headRow = doc.createElement('tr');
  for (const header of headers) {
    const th = el(doc, 'th', '', header);
    th.scope = 'col';
    headRow.append(th);
  }
  const head = doc.createElement('thead');
  head.append(headRow);

  const body = doc.createElement('tbody');
  for (const row of rows) {
    const tr = doc.createElement('tr');
    row.forEach((value, index) => {
      const cell = rowHeader && index === 0 ? el(doc, 'th') : el(doc, 'td');
      if (rowHeader && index === 0) cell.scope = 'row';
      cell.append(value);
      tr.append(cell);
    });
    body.append(tr);
  }
  table.append(head, body);
  wrap.append(table);
  return wrap;
}

function scoreRow(doc, label, scoreSet) {
  const a = assess(scoreSet.likelihood, scoreSet.impact);
  return [
    label,
    `${a.likelihood} (${LIKELIHOOD_LABELS[a.likelihood - 1]})`,
    `${a.impact} (${IMPACT_LABELS[a.impact - 1]})`,
    scoreFragment(doc, a),
    scoreSet.rationale,
  ];
}

/** The sections of the detail page for one risk, as a list of elements. */
export function buildDetailContent(doc, risk) {
  const parts = [];

  // At a glance
  const glance = section(doc, 'h-glance', 'At a glance');
  glance.append(
    facts(doc, [
      ['Category', risk.category],
      ['Owner', `${risk.owner.name}, ${risk.owner.title}`],
      ['Analyst', risk.analyst],
      ['Status', risk.status],
      ['Decision', decisionLabel(risk.treatment.decision)],
      ['Last reviewed', dateNode(doc, risk.last_reviewed)],
      ['Next review', dateNode(doc, risk.next_review)],
    ]),
  );
  parts.push(glance);

  // What could go wrong
  const story = section(doc, 'h-statement', 'What could go wrong');
  story.append(
    facts(doc, [
      ['Cause', risk.statement.cause],
      ['Event', risk.statement.event],
      ['Consequence', risk.statement.consequence],
    ]),
  );
  if (Array.isArray(risk.assets) && risk.assets.length > 0) {
    story.append(el(doc, 'p', 'list-label', 'Assets at stake'));
    const list = el(doc, 'ul');
    for (const asset of risk.assets) list.append(el(doc, 'li', '', asset));
    story.append(list);
  }
  parts.push(story);

  // Scores
  const scores = section(doc, 'h-scores', 'Risk scores');
  scores.append(el(doc, 'p', 'note', 'Each score is likelihood × impact, from 1 (lowest) to 25 (highest). Inherent is the risk before safeguards; residual is what remains after the controls below.'));
  scores.append(
    tableBlock(
      doc,
      'Inherent and residual risk scores',
      ['Score type', 'Likelihood', 'Impact', 'Score', 'Why'],
      [scoreRow(doc, 'Inherent', risk.inherent), scoreRow(doc, 'Residual', risk.residual)],
      { rowHeader: true },
    ),
  );
  parts.push(scores);

  // Controls
  const controls = section(doc, 'h-controls', 'Controls');
  controls.append(el(doc, 'p', 'note', `${controlSummary(risk.controls)}. ISO 27001 is the international standard for managing information security; Annex A is its list of controls.`));
  controls.append(
    tableBlock(
      doc,
      'Controls and their ISO 27001 references',
      ['ID', 'Control', 'Type', 'Status', 'ISO 27001 reference'],
      risk.controls.map((c) => [c.id, c.description, capitalize(c.type), capitalize(c.status), c.iso_ref]),
      { rowHeader: true },
    ),
  );
  parts.push(controls);

  // Treatment
  const treatment = section(doc, 'h-treatment', 'Treatment');
  treatment.append(
    facts(doc, [
      ['Analyst recommendation', risk.treatment.analyst_recommendation],
      ['Owner decision', decisionLabel(risk.treatment.decision)],
      ['Rationale', risk.treatment.rationale],
    ]),
  );
  if (Array.isArray(risk.treatment.actions) && risk.treatment.actions.length > 0) {
    const heading = el(doc, 'h3', '', 'Actions');
    heading.id = 'h-actions';
    treatment.append(heading);
    treatment.append(
      tableBlock(
        doc,
        'Treatment actions',
        ['Action', 'Owner', 'Due', 'Status'],
        risk.treatment.actions.map((a) => [a.action, a.owner, dateNode(doc, a.due), capitalize(a.status)]),
      ),
    );
  }
  parts.push(treatment);

  // Acceptance record (only when there is one)
  if (risk.acceptance) {
    const acceptance = section(doc, 'h-acceptance', 'Risk acceptance');
    acceptance.append(
      facts(doc, [
        ['Approved by', risk.acceptance.approved_by],
        ['Approved on', dateNode(doc, risk.acceptance.approved_on)],
        ['Expires on', dateNode(doc, risk.acceptance.expires_on)],
        ['Conditions', risk.acceptance.conditions],
      ]),
    );
    parts.push(acceptance);
  }

  // Regulatory drivers
  if (Array.isArray(risk.regulatory_drivers) && risk.regulatory_drivers.length > 0) {
    const drivers = section(doc, 'h-drivers', 'Regulatory drivers');
    drivers.append(el(doc, 'p', 'note', 'HIPAA is the US law that protects patient health information.'));
    const list = el(doc, 'ul');
    for (const driver of risk.regulatory_drivers) list.append(el(doc, 'li', '', driver));
    drivers.append(list);
    parts.push(drivers);
  }

  // Review history
  if (Array.isArray(risk.history) && risk.history.length > 0) {
    const history = section(doc, 'h-history', 'Review history');
    history.append(
      tableBlock(
        doc,
        'Review history, newest first',
        ['Date', 'Who', 'What changed'],
        newestFirst(risk.history).map((h) => [dateNode(doc, h.date), h.who, h.summary]),
      ),
    );
    parts.push(history);
  }

  return parts;
}

/**
 * Fill the detail page for the risk with this ID.
 * Returns true when a risk was shown, false when the ID was missing, malformed or unknown.
 */
export function mountDetail(doc, risks, id) {
  const heading = doc.getElementById('risk-heading');
  const content = doc.getElementById('content');
  const error = doc.getElementById('error');
  const risk = findRisk(risks, id);

  if (!risk) {
    heading.textContent = 'Risk not found';
    doc.title = NOT_FOUND_TITLE;
    error.textContent = 'No risk matches that link. Go back to the register and choose a risk from the list.';
    error.hidden = false;
    content.replaceChildren();
    return false;
  }

  heading.textContent = risk.title;
  doc.title = detailTitle(risk);
  const idLine = doc.getElementById('risk-id');
  idLine.textContent = risk.id;
  idLine.hidden = false;
  content.replaceChildren(...buildDetailContent(doc, risk));
  return true;
}
