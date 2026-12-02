// Draws the register table. Everything shown on the page is set as plain text
// (textContent), never as HTML, so a crafted value cannot run as a script.

import { DEFAULT_SORT, columnLabel, nextSort, sortRows, toRows } from '../src/register-model.js';
import { dateNode, el, scoreFragment } from './dom.js';

function scoreCell(doc, assessment) {
  const cell = doc.createElement('td');
  cell.append(scoreFragment(doc, assessment));
  return cell;
}

// The title is a link to that risk's detail page. The ID is encoded, and the
// link text is set as plain text. The standalone page passes its own link style.
const defaultHref = (row) => `detail.html?id=${encodeURIComponent(row.id)}`;

function titleCell(doc, row, hrefFor) {
  const cell = el(doc, 'td', 'risk-title');
  const link = el(doc, 'a', '', row.title);
  link.setAttribute('href', hrefFor(row));
  cell.append(link);
  return cell;
}

export function buildRow(doc, row, hrefFor = defaultHref) {
  const tr = doc.createElement('tr');

  const idCell = el(doc, 'th', 'row-id', row.id);
  idCell.scope = 'row';
  tr.append(idCell);

  tr.append(titleCell(doc, row, hrefFor));
  tr.append(el(doc, 'td', '', row.category));

  const owner = doc.createElement('td');
  owner.append(el(doc, 'span', 'owner-name', row.owner.name), el(doc, 'span', 'owner-title', row.owner.title));
  tr.append(owner);

  tr.append(scoreCell(doc, row.inherent));
  tr.append(scoreCell(doc, row.residual));
  tr.append(el(doc, 'td', '', row.treatment));
  tr.append(el(doc, 'td', '', row.status));

  const review = doc.createElement('td');
  review.append(dateNode(doc, row.next_review));
  tr.append(review);

  return tr;
}

/**
 * Fill the register table and wire up the sort buttons.
 * The table header lives in index.html so it works before any script runs.
 */
export function mountRegister(doc, risks) {
  const table = doc.getElementById('register');
  const body = table.tBodies[0];
  const status = doc.getElementById('status');
  const rows = toRows(risks);
  let sort = { ...DEFAULT_SORT };

  function updateHeaders() {
    for (const th of table.querySelectorAll('th[data-key]')) {
      const active = th.dataset.key === sort.key;
      const word = sort.direction === 'asc' ? 'ascending' : 'descending';
      th.setAttribute('aria-sort', active ? word : 'none');
      th.querySelector('.sort-state').textContent = active ? `, sorted ${word}` : '';
      th.querySelector('.sort-arrow').textContent = active ? (sort.direction === 'asc' ? '▲' : '▼') : '';
    }
  }

  function draw() {
    body.replaceChildren(...sortRows(rows, sort.key, sort.direction).map((row) => buildRow(doc, row)));
    updateHeaders();
  }

  for (const button of table.querySelectorAll('th[data-key] button')) {
    button.addEventListener('click', () => {
      sort = nextSort(sort, button.closest('th').dataset.key);
      draw();
      // Announce the result without moving focus.
      status.textContent = `Sorted by ${columnLabel(sort.key)}, ${sort.direction === 'asc' ? 'ascending' : 'descending'}.`;
    });
  }

  draw();
}
