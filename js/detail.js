// Loads the data file and draws the detail page for the risk named in the address (?id=R-001).

import { validateRegister } from '../src/scoring.js';
import { mountDetail } from './detail-render.js';

function showError(message) {
  const box = document.getElementById('error');
  box.textContent = message;
  box.hidden = false;
}

async function main() {
  // The page is running, so the "opened directly" hint is not needed.
  document.getElementById('file-hint')?.remove();
  let data;
  try {
    const response = await fetch('data/risks.json');
    if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
    data = await response.json();
  } catch {
    showError('The risk data could not be loaded. Reload the page. If you opened this file directly from your computer, serve the folder with "npm start" instead.');
    return;
  }

  const found = mountDetail(document, data.risks, new URLSearchParams(window.location.search).get('id'));

  const problems = validateRegister(data.risks);
  if (found && problems.length > 0) {
    showError(`${problems.length} data quality ${problems.length === 1 ? 'problem was' : 'problems were'} found. First one: ${problems[0].message}`);
  }
}

main();
