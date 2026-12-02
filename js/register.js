// Loads the data file and draws the register.

import { validateRegister } from '../src/scoring.js';
import { mountRegister } from './render.js';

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

  const problems = validateRegister(data.risks);
  if (problems.length > 0) {
    showError(`${problems.length} data quality ${problems.length === 1 ? 'problem was' : 'problems were'} found. First one: ${problems[0].message}`);
  }
  mountRegister(document, data.risks);
}

main();
