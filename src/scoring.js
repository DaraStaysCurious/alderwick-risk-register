// Scoring and validation rules for the Alderwick risk register.
//
// This module is deliberately plain: no DOM, no browser storage, no network.
// Every screen uses these same functions, and tests can run them directly.
// Rules come from the MVP specification, sections 3 (scoring) and 5 (validation).

export const BANDS = Object.freeze([
  Object.freeze({ name: 'Low', min: 1, max: 4 }),
  Object.freeze({ name: 'Medium', min: 5, max: 9 }),
  Object.freeze({ name: 'High', min: 10, max: 16 }),
  Object.freeze({ name: 'Critical', min: 17, max: 25 }),
]);

// Plain-language names for each level (MVP specification, section 3).
export const LIKELIHOOD_LABELS = Object.freeze(['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost certain']);
export const IMPACT_LABELS = Object.freeze(['Negligible', 'Minor', 'Moderate', 'Major', 'Severe']);

export const CATEGORIES = Object.freeze(['Cloud', 'Third party', 'AI', 'Resilience', 'Compliance']);
export const DECISIONS = Object.freeze(['mitigate', 'accept', 'transfer', 'avoid']);
export const STATUSES = Object.freeze(['Open', 'In treatment', 'Accepted', 'Closed']);
export const CONTROL_TYPES = Object.freeze(['preventive', 'detective', 'corrective']);
export const CONTROL_STATUSES = Object.freeze(['in place', 'partial', 'planned']);

const MAX_TITLE = 80;
const MAX_STATEMENT_PART = 240;
const MAX_ACCEPTANCE_MONTHS = 12;

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

/** True when value is a whole number from 1 to 5. */
export function isLevel(value) {
  return Number.isInteger(value) && value >= 1 && value <= 5;
}

/** Score = likelihood x impact. Always calculated, never typed in. */
export function calculateScore(likelihood, impact) {
  if (!isLevel(likelihood)) {
    throw new RangeError(`Likelihood must be a whole number from 1 to 5 (received ${String(likelihood)}).`);
  }
  if (!isLevel(impact)) {
    throw new RangeError(`Impact must be a whole number from 1 to 5 (received ${String(impact)}).`);
  }
  return likelihood * impact;
}

/** Band name for a score from 1 to 25: Low, Medium, High or Critical. */
export function getBand(score) {
  if (!Number.isInteger(score) || score < 1 || score > 25) {
    throw new RangeError(`Score must be a whole number from 1 to 25 (received ${String(score)}).`);
  }
  return BANDS.find((band) => score >= band.min && score <= band.max).name;
}

/** Likelihood and impact in, score and band out. */
export function assess(likelihood, impact) {
  const score = calculateScore(likelihood, impact);
  return { likelihood, impact, score, band: getBand(score) };
}

// ---------------------------------------------------------------------------
// Dates (plain YYYY-MM-DD text; no time zones involved)
// ---------------------------------------------------------------------------

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
}

/** Add whole months to a YYYY-MM-DD date, clamping to month end (29 Feb + 12 months = 28 Feb). */
export function addMonths(value, months) {
  const [y, m, d] = value.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const newYear = Math.floor(total / 12);
  const newMonth = (total % 12) + 1;
  const daysInMonth = new Date(Date.UTC(newYear, newMonth, 0)).getUTCDate();
  const newDay = Math.min(d, daysInMonth);
  return `${String(newYear).padStart(4, '0')}-${String(newMonth).padStart(2, '0')}-${String(newDay).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const isBlank = (value) => typeof value !== 'string' || value.trim() === '';
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const oneOf = (list) => list.map((item) => `"${item}"`).join(', ');

/**
 * Check one risk against the MVP validation rules.
 * Returns a list of { field, message }. An empty list means the risk is valid.
 * Each message names the field and says how to fix the problem.
 */
export function validateRisk(risk) {
  const errors = [];
  const add = (field, label, problem, fix) => {
    errors.push({ field, message: `${label}: ${problem} ${fix}` });
  };

  if (!isObject(risk)) {
    add('risk', 'Risk', 'no risk details were provided.', 'Fill in the form and try again.');
    return errors;
  }

  const requireText = (value, field, label, max) => {
    if (isBlank(value)) {
      add(field, label, 'this field is empty.', 'Enter a value.');
      return;
    }
    if (max && value.trim().length > max) {
      add(field, label, `it is ${value.trim().length} characters long, and the limit is ${max}.`, `Shorten it to ${max} characters or fewer.`);
    }
  };

  // Rule 1: required fields
  if (isBlank(risk.id)) {
    add('id', 'ID', 'this field is empty.', 'Enter an ID in the form R-001.');
  } else if (!/^R-\d{3}$/.test(risk.id)) {
    add('id', 'ID', `"${risk.id}" is not in the right format.`, 'Use R- followed by three digits, such as R-001.');
  }
  requireText(risk.title, 'title', 'Title', MAX_TITLE);
  if (isBlank(risk.category)) {
    add('category', 'Category', 'this field is empty.', `Choose one of ${oneOf(CATEGORIES)}.`);
  } else if (!CATEGORIES.includes(risk.category)) {
    add('category', 'Category', `"${risk.category}" is not a known category.`, `Choose one of ${oneOf(CATEGORIES)}.`);
  }

  const statement = isObject(risk.statement) ? risk.statement : {};
  requireText(statement.cause, 'statement.cause', 'Cause', MAX_STATEMENT_PART);
  requireText(statement.event, 'statement.event', 'Event', MAX_STATEMENT_PART);
  requireText(statement.consequence, 'statement.consequence', 'Consequence', MAX_STATEMENT_PART);

  const owner = isObject(risk.owner) ? risk.owner : {};
  requireText(owner.name, 'owner.name', 'Owner name');
  requireText(owner.title, 'owner.title', 'Owner title');
  requireText(risk.analyst, 'analyst', 'Analyst');

  // Rule 2: likelihood and impact are whole numbers from 1 to 5
  const inherent = isObject(risk.inherent) ? risk.inherent : {};
  const residual = isObject(risk.residual) ? risk.residual : {};
  const levelFields = [
    [inherent.likelihood, 'inherent.likelihood', 'Inherent likelihood'],
    [inherent.impact, 'inherent.impact', 'Inherent impact'],
    [residual.likelihood, 'residual.likelihood', 'Residual likelihood'],
    [residual.impact, 'residual.impact', 'Residual impact'],
  ];
  for (const [value, field, label] of levelFields) {
    if (!isLevel(value)) {
      add(field, label, `${value === undefined || value === null || value === '' ? 'no value was entered' : `"${String(value)}" is not a valid level`}.`, 'Enter a whole number from 1 to 5.');
    }
  }
  requireText(inherent.rationale, 'inherent.rationale', 'Inherent rationale');
  requireText(residual.rationale, 'residual.rationale', 'Residual rationale');

  // Rule 3: residual cannot be higher than inherent
  if (isLevel(inherent.likelihood) && isLevel(residual.likelihood) && residual.likelihood > inherent.likelihood) {
    add(
      'residual.likelihood',
      'Residual likelihood',
      `it is ${residual.likelihood}, which is higher than the inherent likelihood of ${inherent.likelihood}. Controls cannot make a risk more likely.`,
      `Lower it to ${inherent.likelihood} or less, or raise the inherent likelihood and explain why in its rationale.`,
    );
  }
  if (isLevel(inherent.impact) && isLevel(residual.impact) && residual.impact > inherent.impact) {
    add(
      'residual.impact',
      'Residual impact',
      `it is ${residual.impact}, which is higher than the inherent impact of ${inherent.impact}. Controls cannot make the worst case worse.`,
      `Lower it to ${inherent.impact} or less, or raise the inherent impact and explain why in its rationale.`,
    );
  }

  // Controls: at least one, each complete
  if (!Array.isArray(risk.controls) || risk.controls.length === 0) {
    add('controls', 'Controls', 'no controls are listed.', 'Add at least one control and map it to an ISO 27001 reference.');
  } else {
    risk.controls.forEach((control, index) => {
      const n = index + 1;
      const c = isObject(control) ? control : {};
      if (isBlank(c.id)) add(`controls[${index}].id`, `Control ${n} ID`, 'this field is empty.', 'Enter an ID such as C-001.');
      if (isBlank(c.description)) add(`controls[${index}].description`, `Control ${n} description`, 'this field is empty.', 'Describe the safeguard in plain words.');
      if (!CONTROL_TYPES.includes(c.type)) add(`controls[${index}].type`, `Control ${n} type`, 'it is missing or not recognised.', `Choose one of ${oneOf(CONTROL_TYPES)}.`);
      if (!CONTROL_STATUSES.includes(c.status)) add(`controls[${index}].status`, `Control ${n} status`, 'it is missing or not recognised.', `Choose one of ${oneOf(CONTROL_STATUSES)}.`);
      if (isBlank(c.iso_ref)) add(`controls[${index}].iso_ref`, `Control ${n} ISO reference`, 'this field is empty.', 'Enter the ISO 27001 Annex A control, such as "A.8.9 Configuration management".');
    });
  }

  // Treatment
  const treatment = isObject(risk.treatment) ? risk.treatment : {};
  requireText(treatment.analyst_recommendation, 'treatment.analyst_recommendation', 'Analyst recommendation');
  requireText(treatment.rationale, 'treatment.rationale', 'Treatment rationale');
  if (isBlank(treatment.decision)) {
    add('treatment.decision', 'Decision', 'this field is empty.', `Choose one of ${oneOf(DECISIONS)}.`);
  } else if (!DECISIONS.includes(treatment.decision)) {
    add('treatment.decision', 'Decision', `"${treatment.decision}" is not a known decision.`, `Choose one of ${oneOf(DECISIONS)}.`);
  }

  // Status
  if (isBlank(risk.status)) {
    add('status', 'Status', 'this field is empty.', `Choose one of ${oneOf(STATUSES)}.`);
  } else if (!STATUSES.includes(risk.status)) {
    add('status', 'Status', `"${risk.status}" is not a known status.`, `Choose one of ${oneOf(STATUSES)}.`);
  } else if (DECISIONS.includes(treatment.decision)) {
    if (treatment.decision === 'accept' && risk.status !== 'Accepted' && risk.status !== 'Closed') {
      add('status', 'Status', `the decision is Accept but the status is "${risk.status}".`, 'Set the status to Accepted.');
    }
    if (treatment.decision !== 'accept' && risk.status === 'Accepted') {
      add('status', 'Status', `the status is Accepted but the decision is "${treatment.decision}".`, 'Change the decision to Accept, or set the status to Open or In treatment.');
    }
  }

  // Rule 4: High and Critical residual risks cannot be accepted
  if (treatment.decision === 'accept' && isLevel(residual.likelihood) && isLevel(residual.impact)) {
    const { score, band } = assess(residual.likelihood, residual.impact);
    if (band === 'High' || band === 'Critical') {
      add(
        'treatment.decision',
        'Decision',
        `High and Critical risks cannot be accepted, and this residual score is ${score} (${band}).`,
        'Choose Mitigate, Transfer or Avoid, or lower the residual score if the controls justify it.',
      );
    }
  }

  // Rule 5: Accept needs an approver, an approval date and an expiry within 12 months
  if (treatment.decision === 'accept') {
    const acceptance = isObject(risk.acceptance) ? risk.acceptance : null;
    if (!acceptance) {
      add('acceptance.approved_by', 'Approved by', 'this field is empty.', 'Enter the name and title of the person who approved the acceptance.');
      add('acceptance.approved_on', 'Approved on', 'this field is empty.', 'Enter the approval date as YYYY-MM-DD.');
      add('acceptance.expires_on', 'Expires on', 'this field is empty.', 'Enter an expiry date as YYYY-MM-DD, no more than 12 months after approval.');
    } else {
      if (isBlank(acceptance.approved_by)) {
        add('acceptance.approved_by', 'Approved by', 'this field is empty.', 'Enter the name and title of the person who approved the acceptance.');
      }
      const approvedOk = isIsoDate(acceptance.approved_on);
      const expiresOk = isIsoDate(acceptance.expires_on);
      if (!approvedOk) {
        add('acceptance.approved_on', 'Approved on', isBlank(acceptance.approved_on) ? 'this field is empty.' : `"${acceptance.approved_on}" is not a valid date.`, 'Enter the approval date as YYYY-MM-DD.');
      }
      if (!expiresOk) {
        add('acceptance.expires_on', 'Expires on', isBlank(acceptance.expires_on) ? 'this field is empty.' : `"${acceptance.expires_on}" is not a valid date.`, 'Enter an expiry date as YYYY-MM-DD, no more than 12 months after approval.');
      }
      if (approvedOk && expiresOk) {
        const latest = addMonths(acceptance.approved_on, MAX_ACCEPTANCE_MONTHS);
        if (acceptance.expires_on <= acceptance.approved_on) {
          add('acceptance.expires_on', 'Expires on', `${acceptance.expires_on} is not after the approval date of ${acceptance.approved_on}.`, 'Choose a later expiry date.');
        } else if (acceptance.expires_on > latest) {
          add('acceptance.expires_on', 'Expires on', `${acceptance.expires_on} is more than 12 months after approval; the latest allowed is ${latest}.`, `Choose ${latest} or an earlier date.`);
        }
      }
    }
  }

  // Rule 6: Mitigate or Transfer needs at least one action with an owner and a due date
  if (treatment.decision === 'mitigate' || treatment.decision === 'transfer') {
    const actions = Array.isArray(treatment.actions) ? treatment.actions : [];
    if (actions.length === 0) {
      add('treatment.actions', 'Actions', `a decision of ${treatment.decision === 'mitigate' ? 'Mitigate' : 'Transfer'} needs at least one action.`, 'Add an action with an owner and a due date.');
    } else {
      actions.forEach((item, index) => {
        const n = index + 1;
        const a = isObject(item) ? item : {};
        if (isBlank(a.action)) add(`treatment.actions[${index}].action`, `Action ${n}`, 'the description is empty.', 'Describe what will be done.');
        if (isBlank(a.owner)) add(`treatment.actions[${index}].owner`, `Action ${n} owner`, 'this field is empty.', 'Name the person responsible.');
        if (!isIsoDate(a.due)) {
          add(`treatment.actions[${index}].due`, `Action ${n} due date`, isBlank(a.due) ? 'this field is empty.' : `"${a.due}" is not a valid date.`, 'Enter a due date as YYYY-MM-DD.');
        }
      });
    }
  }

  // Rule 7: review dates are real dates and the next review comes after the last
  const lastOk = isIsoDate(risk.last_reviewed);
  const nextOk = isIsoDate(risk.next_review);
  if (!lastOk) {
    add('last_reviewed', 'Last reviewed', isBlank(risk.last_reviewed) ? 'this field is empty.' : `"${risk.last_reviewed}" is not a valid date.`, 'Enter a date as YYYY-MM-DD.');
  }
  if (!nextOk) {
    add('next_review', 'Next review', isBlank(risk.next_review) ? 'this field is empty.' : `"${risk.next_review}" is not a valid date.`, 'Enter a date as YYYY-MM-DD.');
  }
  if (lastOk && nextOk && risk.next_review <= risk.last_reviewed) {
    add('next_review', 'Next review', `${risk.next_review} is not after the last review on ${risk.last_reviewed}.`, 'Choose a later date.');
  }

  return errors;
}

/**
 * Check a whole register: every risk, plus unique IDs.
 * Returns a list of { riskId, field, message }.
 */
export function validateRegister(risks) {
  if (!Array.isArray(risks)) {
    return [{ riskId: null, field: 'risks', message: 'Register: the data is not a list of risks. Provide an array of risks.' }];
  }
  const results = [];
  const seen = new Set();
  for (const risk of risks) {
    const riskId = isObject(risk) && typeof risk.id === 'string' ? risk.id : null;
    if (riskId !== null) {
      if (seen.has(riskId)) {
        results.push({ riskId, field: 'id', message: `ID: ${riskId} is used more than once. Give each risk its own ID.` });
      }
      seen.add(riskId);
    }
    for (const error of validateRisk(risk)) {
      results.push({ riskId, ...error });
    }
  }
  return results;
}
