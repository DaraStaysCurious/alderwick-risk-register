// The standalone page: dashboard, heat map, filterable register and risk detail,
// all in one file. Everything shown is set as plain text (textContent).
// The page has two views. #view-list is the default; #risk/R-001 shows one risk.

import { COLUMNS, DEFAULT_SORT, columnLabel, formatDate, nextSort, sortRows, toRows } from '../src/register-model.js';
import { CATEGORIES, IMPACT_LABELS, LIKELIHOOD_LABELS, STATUSES, validateRegister } from '../src/scoring.js';
import { findRisk, detailTitle, NOT_FOUND_TITLE } from '../src/detail-model.js';
import {
  BAND_NAMES,
  NO_FILTERS,
  filterRows,
  filterSummary,
  formatDays,
  hasFilters,
  heatGrid,
  heatTableRows,
  summarize,
  upcoming,
} from '../src/dashboard-model.js';
import { buildRow } from './render.js';
import { buildDetailContent } from './detail-render.js';
import { dateNode, el } from './dom.js';

const LIST_TITLE = 'Risk register | Alderwick Chart';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function fill(doc, table, rows) {
  table.tBodies[0].replaceChildren(
    ...rows.map((cells) => {
      const tr = doc.createElement('tr');
      cells.forEach((cell, index) => {
        const td = doc.createElement(index === 0 && cell.header ? 'th' : 'td');
        if (cell.header) td.scope = 'row';
        td.append(...[].concat(cell.nodes ?? cell));
        tr.append(td);
      });
      return tr;
    }),
  );
}

// ---------------------------------------------------------------------------
// Summary tiles
// ---------------------------------------------------------------------------

function tile(doc, label, value, detail) {
  const box = el(doc, 'div', 'tile');
  box.append(el(doc, 'dt', 'tile-label', label), el(doc, 'dd', 'tile-value', value), el(doc, 'dd', 'tile-detail', detail));
  return box;
}

function drawTiles(doc, summary, asOf) {
  const { inherentBands: inh, residualBands: res, controls, actions } = summary;
  const accept = summary.acceptances[0];
  const next = actions.next;
  doc.getElementById('tiles').replaceChildren(
    tile(doc, 'Risks on the register', String(summary.total), `${summary.decisions.mitigate} being reduced, ${summary.decisions.accept} accepted`),
    tile(doc, 'High or Critical, before controls', String(inh.High + inh.Critical), `${inh.Critical} Critical, ${inh.High} High`),
    tile(doc, 'High or Critical, after controls', String(res.High + res.Critical), `${res.Critical} Critical, ${res.High} High`),
    tile(
      doc,
      'Average score, before to after',
      `${summary.avgInherent} → ${summary.avgResidual}`,
      `Controls cut the total score by ${summary.reductionPct}%`,
    ),
    tile(
      doc,
      'Controls in place',
      `${controls['in place']} of ${controls.total}`,
      `${controls.partial} partly in place, ${controls.planned} planned`,
    ),
    tile(
      doc,
      'Open actions',
      String(actions.open),
      `${actions.overdue} overdue${next ? `. Next: ${formatDate(next.date)} (${next.riskId})` : ''}`,
    ),
    tile(
      doc,
      'Accepted risks',
      String(summary.acceptances.length),
      accept ? `${accept.riskId} acceptance ends ${formatDate(accept.expires_on)}, ${formatDays(accept.days)}` : 'None',
    ),
  );
  doc.getElementById('as-of').textContent = `Figures are as of ${formatDate(asOf)}.`;
}

// ---------------------------------------------------------------------------
// Effect of controls
// ---------------------------------------------------------------------------

function drawEffect(doc, summary) {
  const max = Math.max(1, summary.total);
  const barCell = (band, count) => {
    const wrap = el(doc, 'div', 'bar-cell');
    const track = el(doc, 'span', 'bar-track');
    const bar = el(doc, 'span', `bar bar-${band.toLowerCase()}`);
    bar.style.width = `${(count / max) * 100}%`;
    track.append(bar);
    wrap.append(el(doc, 'span', 'bar-count', String(count)), track);
    return wrap;
  };
  const rows = [...BAND_NAMES].reverse().map((band) => [
    { header: true, nodes: el(doc, 'span', `band band-${band.toLowerCase()}`, band) },
    barCell(band, summary.inherentBands[band]),
    barCell(band, summary.residualBands[band]),
  ]);
  fill(doc, doc.getElementById('effect-table'), rows);
  const i = summary.inherentBands;
  const r = summary.residualBands;
  doc.getElementById('effect-lead').textContent =
    `Before controls, ${plural(i.High + i.Critical, 'risk')} rate High or Critical. After controls, ${r.High + r.Critical} do, and none are Critical.`
      .replace('and none are Critical', r.Critical === 0 ? 'and none are Critical' : `and ${r.Critical} ${r.Critical === 1 ? 'is' : 'are'} Critical`);
}

// ---------------------------------------------------------------------------
// Coming up
// ---------------------------------------------------------------------------

function drawUpcoming(doc, risks, asOf) {
  const items = upcoming(risks, asOf, 10);
  fill(
    doc,
    doc.getElementById('upcoming-table'),
    items.map((item) => {
      const link = el(doc, 'a', '', item.riskId);
      link.href = `#risk/${encodeURIComponent(item.riskId)}`;
      return [
        { header: true, nodes: dateNode(doc, item.date) },
        [el(doc, 'strong', '', item.kind), ' ', item.text],
        link,
        item.owner,
        formatDays(item.days),
      ];
    }),
  );
  doc.getElementById('upcoming-lead').textContent = `The next ${items.length} dated items across all risks, soonest first.`;
}

// ---------------------------------------------------------------------------
// Heat map
// ---------------------------------------------------------------------------

function drawHeat(doc, risks, view, filters, onPick) {
  const grid = heatGrid(risks, view);
  const table = doc.getElementById('heat-table');
  const viewWord = view === 'inherent' ? 'before controls (inherent)' : 'after controls (residual)';
  doc.getElementById('heat-caption').textContent = `Heat map ${viewWord}: likelihood by impact, with the risks in each cell`;

  const head = doc.createElement('tr');
  const corner = doc.createElement('td');
  corner.append(el(doc, 'span', 'visually-hidden', 'Likelihood down, impact across'));
  head.append(corner);
  for (let impact = 1; impact <= 5; impact += 1) {
    const th = doc.createElement('th');
    th.scope = 'col';
    th.append(`${impact}`, el(doc, 'span', 'axis-label', IMPACT_LABELS[impact - 1]));
    head.append(th);
  }
  table.tHead.replaceChildren(head);

  const rows = grid.map((cells) => {
    const tr = doc.createElement('tr');
    const th = doc.createElement('th');
    th.scope = 'row';
    th.append(`${cells[0].likelihood}`, el(doc, 'span', 'axis-label', LIKELIHOOD_LABELS[cells[0].likelihood - 1]));
    tr.append(th);
    for (const cell of cells) {
      const td = el(doc, 'td', `heat-cell cell-${cell.band.toLowerCase()}`);
      td.append(el(doc, 'span', 'heat-score', String(cell.score)));
      const bandText = `score ${cell.score}, ${cell.band}`;
      if (cell.ids.length === 0) {
        td.append(el(doc, 'span', 'visually-hidden', `No risks, ${bandText}`));
      } else {
        const selected = Boolean(filters.cell && filters.cell.view === view && filters.cell.likelihood === cell.likelihood && filters.cell.impact === cell.impact);
        const button = el(doc, 'button', 'heat-btn');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(selected));
        button.append(
          el(doc, 'span', 'heat-count', String(cell.ids.length)),
          el(doc, 'span', 'heat-ids', cell.ids.join(', ')),
          el(doc, 'span', 'visually-hidden', `${plural(cell.ids.length, 'risk')}, ${bandText}. Filter the register to these risks.`),
        );
        button.addEventListener('click', () => onPick({ view, likelihood: cell.likelihood, impact: cell.impact }, selected));
        td.append(button);
      }
      tr.append(td);
    }
    return tr;
  });
  table.tBodies[0].replaceChildren(...rows);

  // The same information as a plain table.
  const text = heatTableRows(risks, view);
  doc.getElementById('heat-text-caption').textContent = `Risks with their likelihood, impact and score, ${viewWord}, highest score first`;
  const body = doc.getElementById('heat-text-table').tBodies[0];
  body.replaceChildren(
    ...text.map((row) => {
      const tr = doc.createElement('tr');
      const th = el(doc, 'th', '', `${row.id} ${row.title}`);
      th.scope = 'row';
      const score = doc.createElement('td');
      score.append(el(doc, 'span', 'score', String(row.score)), ' ', el(doc, 'span', `band band-${row.band.toLowerCase()}`, row.band));
      tr.append(
        th,
        el(doc, 'td', '', `${row.likelihood} ${LIKELIHOOD_LABELS[row.likelihood - 1]}`),
        el(doc, 'td', '', `${row.impact} ${IMPACT_LABELS[row.impact - 1]}`),
        score,
      );
      return tr;
    }),
  );
}

// ---------------------------------------------------------------------------
// Register with filters
// ---------------------------------------------------------------------------

function buildHead(doc, table) {
  const tr = doc.createElement('tr');
  for (const column of COLUMNS) {
    const th = doc.createElement('th');
    th.scope = 'col';
    th.dataset.key = column.key;
    th.setAttribute('aria-sort', 'none');
    const button = el(doc, 'button', 'sort-button');
    button.type = 'button';
    button.append(
      el(doc, 'span', 'sort-label', column.label),
      el(doc, 'span', 'sort-state visually-hidden', ''),
      el(doc, 'span', 'sort-arrow', ''),
    );
    button.querySelector('.sort-arrow').setAttribute('aria-hidden', 'true');
    th.append(button);
    tr.append(th);
  }
  table.tHead.replaceChildren(tr);
}

function setOptions(doc, select, allLabel, values) {
  select.replaceChildren(new doc.defaultView.Option(allLabel, ''), ...values.map((v) => new doc.defaultView.Option(v, v)));
}

const hrefFor = (row) => `#risk/${encodeURIComponent(row.id)}`;

// ---------------------------------------------------------------------------
// The whole page
// ---------------------------------------------------------------------------

/** Wire up the page. `data` is the parsed data file. */
export function mountApp(doc, data) {
  const win = doc.defaultView;
  const risks = data.risks;
  const asOf = data.company.as_of;
  const rows = toRows(risks);
  const summary = summarize(risks, asOf);
  const status = doc.getElementById('status');

  const state = { sort: { ...DEFAULT_SORT }, filters: { ...NO_FILTERS }, heatView: 'residual' };
  const announce = (message) => {
    status.textContent = message;
  };

  // --- static parts
  drawTiles(doc, summary, asOf);
  drawEffect(doc, summary);
  drawUpcoming(doc, risks, asOf);

  const problems = validateRegister(risks);
  if (problems.length > 0) {
    const note = el(doc, 'p', 'error', `${plural(problems.length, 'data quality problem')} found. First one: ${problems[0].message}`);
    note.setAttribute('role', 'alert');
    doc.getElementById('as-of').after(note);
  }

  // --- register
  const table = doc.getElementById('register');
  buildHead(doc, table);
  const selects = {
    category: doc.getElementById('f-category'),
    band: doc.getElementById('f-band'),
    status: doc.getElementById('f-status'),
    owner: doc.getElementById('f-owner'),
  };
  setOptions(doc, selects.category, 'All categories', CATEGORIES);
  setOptions(doc, selects.band, 'All bands', BAND_NAMES);
  setOptions(doc, selects.status, 'All statuses', STATUSES);
  setOptions(doc, selects.owner, 'All owners', [...new Set(rows.map((r) => r.owner.name))].sort());
  const clearAll = doc.getElementById('filters-clear');
  const count = doc.getElementById('count');

  function drawRegister() {
    const visible = sortRows(filterRows(rows, state.filters), state.sort.key, state.sort.direction);
    const body = table.tBodies[0];
    if (visible.length === 0) {
      const tr = doc.createElement('tr');
      const td = el(doc, 'td', '', 'No risks match the filters. Clear a filter to see more.');
      td.colSpan = COLUMNS.length;
      tr.append(td);
      body.replaceChildren(tr);
    } else {
      body.replaceChildren(...visible.map((row) => buildRow(doc, row, hrefFor)));
    }
    for (const th of table.querySelectorAll('th[data-key]')) {
      const active = th.dataset.key === state.sort.key;
      const word = state.sort.direction === 'asc' ? 'ascending' : 'descending';
      th.setAttribute('aria-sort', active ? word : 'none');
      th.querySelector('.sort-state').textContent = active ? `, sorted ${word}` : '';
      th.querySelector('.sort-arrow').textContent = active ? (state.sort.direction === 'asc' ? '▲' : '▼') : '';
    }
    const parts = filterSummary(state.filters);
    count.textContent = `Showing ${visible.length} of ${rows.length} risks.${parts.length ? ` Filters: ${parts.join('; ')}.` : ''}`;
    clearAll.disabled = !hasFilters(state.filters);
    return visible.length;
  }

  function drawHeatAndFilterNote() {
    drawHeat(doc, risks, state.heatView, state.filters, (cell, wasSelected) => {
      state.filters = { ...state.filters, cell: wasSelected ? null : cell };
      refresh();
      const n = drawRegister();
      announce(wasSelected ? `Heat map filter cleared. Showing ${n} of ${rows.length} risks.` : `Showing ${plural(n, 'risk')} in that cell.`);
      const again = [...doc.querySelectorAll('#heat-table .heat-btn')].find((b) => b.getAttribute('aria-pressed') === 'true');
      (again ?? doc.querySelector('#heat-table .heat-btn'))?.focus();
    });
    doc.getElementById('heat-residual').setAttribute('aria-pressed', String(state.heatView === 'residual'));
    doc.getElementById('heat-inherent').setAttribute('aria-pressed', String(state.heatView === 'inherent'));
    const note = doc.getElementById('heat-filter');
    const cell = state.filters.cell;
    note.hidden = !cell;
    if (cell) {
      doc.getElementById('heat-filter-text').textContent =
        `The register is filtered to the ${cell.view} heat map cell with likelihood ${cell.likelihood} and impact ${cell.impact}.`;
    }
  }

  function refresh() {
    drawHeatAndFilterNote();
  }

  for (const [key, select] of Object.entries(selects)) {
    select.addEventListener('change', () => {
      state.filters = { ...state.filters, [key]: select.value };
      const n = drawRegister();
      announce(`Showing ${plural(n, 'risk')} of ${rows.length}.`);
    });
  }
  clearAll.addEventListener('click', () => {
    state.filters = { ...NO_FILTERS };
    for (const select of Object.values(selects)) select.value = '';
    refresh();
    const n = drawRegister();
    announce(`All filters cleared. Showing ${n} of ${rows.length} risks.`);
    doc.getElementById('register-heading').focus();
  });
  doc.getElementById('heat-filter-clear').addEventListener('click', () => {
    state.filters = { ...state.filters, cell: null };
    refresh();
    const n = drawRegister();
    announce(`Heat map filter cleared. Showing ${n} of ${rows.length} risks.`);
  });
  for (const button of table.querySelectorAll('th[data-key] button')) {
    button.addEventListener('click', () => {
      state.sort = nextSort(state.sort, button.closest('th').dataset.key);
      drawRegister();
      announce(`Sorted by ${columnLabel(state.sort.key)}, ${state.sort.direction === 'asc' ? 'ascending' : 'descending'}.`);
    });
  }
  for (const view of ['residual', 'inherent']) {
    doc.getElementById(`heat-${view}`).addEventListener('click', () => {
      state.heatView = view;
      // A heat map filter belongs to the view it was picked in.
      if (state.filters.cell && state.filters.cell.view !== view) {
        state.filters = { ...state.filters, cell: null };
        drawRegister();
      }
      drawHeatAndFilterNote();
      announce(`Heat map now shows ${view === 'inherent' ? 'inherent risk, before controls' : 'residual risk, after controls'}.`);
    });
  }

  drawHeatAndFilterNote();
  drawRegister();

  // --- views and navigation
  const listView = doc.getElementById('view-list');
  const detailView = doc.getElementById('view-detail');

  function showList(anchorId) {
    detailView.hidden = true;
    listView.hidden = false;
    doc.title = LIST_TITLE;
    const target = anchorId && doc.getElementById(anchorId);
    if (target) {
      target.scrollIntoView?.();
      // Move focus to the section's heading so keyboard and screen reader users land there.
      const focusable = target.matches('section') ? target.querySelector('h2[tabindex]') : target;
      if (focusable && focusable.getAttribute('tabindex') === '-1') focusable.focus({ preventScroll: true });
    } else {
      win.scrollTo?.(0, 0);
      doc.getElementById('list-heading').focus();
    }
  }

  function showDetail(id) {
    const heading = doc.getElementById('risk-heading');
    const content = doc.getElementById('content');
    const error = doc.getElementById('error');
    const idLine = doc.getElementById('risk-id');
    const risk = findRisk(risks, id);
    listView.hidden = true;
    detailView.hidden = false;
    if (!risk) {
      heading.textContent = 'Risk not found';
      doc.title = NOT_FOUND_TITLE;
      error.textContent = 'No risk matches that link. Go back to the register and choose a risk from the list.';
      error.hidden = false;
      idLine.hidden = true;
      content.replaceChildren();
    } else {
      heading.textContent = risk.title;
      doc.title = detailTitle(risk);
      error.hidden = true;
      idLine.textContent = risk.id;
      idLine.hidden = false;
      content.replaceChildren(...buildDetailContent(doc, risk));
    }
    win.scrollTo?.(0, 0);
    heading.focus();
  }

  function route() {
    const hash = win.location.hash;
    const match = /^#risk\/(.*)$/.exec(hash);
    if (match) {
      let id = '';
      try {
        id = decodeURIComponent(match[1]);
      } catch {
        id = '';
      }
      showDetail(id);
    } else {
      showList(hash.slice(1));
    }
  }

  win.addEventListener('hashchange', route);
  route();
}

/** Read the embedded data and start the page. */
export function start(doc) {
  const node = doc.getElementById('risk-data');
  let data;
  try {
    data = JSON.parse(node.textContent);
  } catch {
    const message = doc.createElement('p');
    message.className = 'error';
    message.textContent = 'The risk data in this file could not be read.';
    doc.getElementById('main').prepend(message);
    return;
  }
  mountApp(doc, data);
}

start(document);
