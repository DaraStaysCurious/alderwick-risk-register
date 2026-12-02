import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  BANDS,
  IMPACT_LABELS,
  LIKELIHOOD_LABELS,
  addMonths,
  assess,
  calculateScore,
  getBand,
  isIsoDate,
  isLevel,
  validateRegister,
  validateRisk,
} from '../src/scoring.js';

// ---------------------------------------------------------------------------
// Test fixtures (synthetic, modelled on R-001 and R-005 in the planning pack)
// ---------------------------------------------------------------------------

function validRisk() {
  return {
    id: 'R-001',
    title: 'Cloud storage misconfiguration exposes patient data',
    category: 'Cloud',
    statement: {
      cause: 'Scanned chart documents sit in cloud storage and infrastructure changes ship weekly',
      event: 'A storage bucket or snapshot is set to public or shared too widely',
      consequence: 'Patient records are exposed and hospitals must notify patients',
    },
    assets: ['Scanned chart document storage'],
    owner: { name: 'Priya Raman', title: 'VP Engineering' },
    analyst: 'Dara',
    inherent: { likelihood: 4, impact: 5, rationale: 'Misconfiguration is a common cause of cloud incidents.' },
    controls: [
      {
        id: 'C-001',
        description: 'Organization-wide block on public storage access',
        type: 'preventive',
        status: 'in place',
        iso_ref: 'A.8.9 Configuration management',
      },
    ],
    residual: { likelihood: 2, impact: 4, rationale: 'Blocking and monitoring make public exposure unlikely.' },
    treatment: {
      analyst_recommendation: 'Mitigate. Finish infrastructure-as-code scanning.',
      decision: 'mitigate',
      rationale: 'Existing controls bring the risk to Medium.',
      actions: [{ action: 'Extend code scanning to remaining pipelines', owner: 'Priya Raman', due: '2027-01-29', status: 'in progress' }],
    },
    acceptance: null,
    status: 'In treatment',
    regulatory_drivers: [],
    last_reviewed: '2026-11-10',
    next_review: '2027-05-10',
    history: [],
  };
}

// A Medium-residual risk that has been formally accepted, like R-005.
function acceptedRisk() {
  const risk = validRisk();
  risk.id = 'R-005';
  risk.inherent = { likelihood: 4, impact: 3, rationale: 'A manual process is likely to slip again.' };
  risk.residual = { likelihood: 3, impact: 2, rationale: 'A monthly report limits exposure.' };
  risk.treatment.decision = 'accept';
  risk.treatment.actions = [];
  risk.acceptance = {
    approved_by: 'Dr. Elena Voss, CISO',
    approved_on: '2026-11-20',
    expires_on: '2027-02-18',
    conditions: 'Monthly report is reviewed and signed.',
  };
  risk.status = 'Accepted';
  return risk;
}

const fieldsOf = (errors) => errors.map((e) => e.field);
const errorFor = (errors, field) => errors.find((e) => e.field === field);

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

describe('scoring', () => {
  test('AT-01: likelihood 4 and impact 5 gives score 20 and band Critical', () => {
    const result = assess(4, 5);
    assert.equal(result.score, 20);
    assert.equal(result.band, 'Critical');
    assert.equal(calculateScore(4, 5), 20);
    assert.equal(getBand(20), 'Critical');
  });

  test('AT-02: band boundaries at 4/5, 9/10 and 16/17', () => {
    const cases = [
      [1, 'Low'],
      [4, 'Low'],
      [5, 'Medium'],
      [9, 'Medium'],
      [10, 'High'],
      [16, 'High'],
      [17, 'Critical'],
      [25, 'Critical'],
    ];
    for (const [score, band] of cases) {
      assert.equal(getBand(score), band, `score ${score} should be ${band}`);
    }
  });

  test('every likelihood and impact pair scores as a product and lands in exactly one band', () => {
    for (let likelihood = 1; likelihood <= 5; likelihood += 1) {
      for (let impact = 1; impact <= 5; impact += 1) {
        const result = assess(likelihood, impact);
        assert.equal(result.score, likelihood * impact);
        const matching = BANDS.filter((band) => result.score >= band.min && result.score <= band.max);
        assert.equal(matching.length, 1);
        assert.equal(result.band, matching[0].name);
      }
    }
  });

  test('each level from 1 to 5 has a plain-language name', () => {
    assert.deepEqual([...LIKELIHOOD_LABELS], ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost certain']);
    assert.deepEqual([...IMPACT_LABELS], ['Negligible', 'Minor', 'Moderate', 'Major', 'Severe']);
  });

  test('bands cover 1 to 25 with no gaps or overlaps', () => {
    assert.equal(BANDS[0].min, 1);
    assert.equal(BANDS.at(-1).max, 25);
    for (let i = 1; i < BANDS.length; i += 1) {
      assert.equal(BANDS[i].min, BANDS[i - 1].max + 1);
    }
  });

  test('sample data scores match the planning pack', () => {
    const expected = [
      [4, 5, 20, 'Critical'],
      [2, 4, 8, 'Medium'],
      [3, 5, 15, 'High'],
      [3, 4, 12, 'High'],
      [4, 4, 16, 'High'],
      [3, 3, 9, 'Medium'],
      [4, 3, 12, 'High'],
      [3, 2, 6, 'Medium'],
    ];
    for (const [l, i, score, band] of expected) {
      assert.deepEqual(assess(l, i), { likelihood: l, impact: i, score, band });
    }
  });

  test('rejects levels that are not whole numbers from 1 to 5', () => {
    for (const bad of [0, 6, -1, 2.5, '3', null, undefined, NaN, Infinity]) {
      assert.throws(() => calculateScore(bad, 3), RangeError, `likelihood ${String(bad)}`);
      assert.throws(() => calculateScore(3, bad), RangeError, `impact ${String(bad)}`);
      assert.equal(isLevel(bad), false);
    }
    assert.equal(isLevel(1), true);
    assert.equal(isLevel(5), true);
  });

  test('rejects scores outside 1 to 25', () => {
    for (const bad of [0, 26, -3, 4.5, '10', null, NaN]) {
      assert.throws(() => getBand(bad), RangeError, `score ${String(bad)}`);
    }
  });
});

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

describe('dates', () => {
  test('isIsoDate accepts real dates only', () => {
    assert.equal(isIsoDate('2026-11-25'), true);
    assert.equal(isIsoDate('2028-02-29'), true);
    assert.equal(isIsoDate('2027-02-29'), false);
    assert.equal(isIsoDate('2026-13-01'), false);
    assert.equal(isIsoDate('2026-11-31'), false);
    assert.equal(isIsoDate('11/25/2026'), false);
    assert.equal(isIsoDate('2026-1-5'), false);
    assert.equal(isIsoDate(''), false);
    assert.equal(isIsoDate(null), false);
    assert.equal(isIsoDate(20261125), false);
  });

  test('addMonths moves by whole months and clamps to month end', () => {
    assert.equal(addMonths('2026-11-20', 12), '2027-11-20');
    assert.equal(addMonths('2026-11-20', 3), '2027-02-20');
    assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
    assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
    assert.equal(addMonths('2026-12-15', 1), '2027-01-15');
  });
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

describe('validateRisk', () => {
  test('a complete, consistent risk has no errors', () => {
    assert.deepEqual(validateRisk(validRisk()), []);
  });

  test('a formally accepted Medium risk has no errors', () => {
    assert.deepEqual(validateRisk(acceptedRisk()), []);
  });

  test('missing risk object is reported, not thrown', () => {
    for (const bad of [null, undefined, 'text', 42, []]) {
      const errors = validateRisk(bad);
      assert.equal(errors.length, 1);
      assert.equal(errors[0].field, 'risk');
    }
  });

  test('empty object reports every required area without throwing', () => {
    const errors = validateRisk({});
    const fields = fieldsOf(errors);
    for (const expected of ['id', 'title', 'category', 'statement.cause', 'owner.name', 'analyst', 'inherent.likelihood', 'residual.impact', 'controls', 'treatment.decision', 'status', 'last_reviewed', 'next_review']) {
      assert.ok(fields.includes(expected), `expected an error for ${expected}`);
    }
  });

  describe('rule 1: required fields', () => {
    test('blank text is rejected, including spaces only', () => {
      const risk = validRisk();
      risk.title = '   ';
      risk.analyst = '';
      risk.statement.event = '';
      const fields = fieldsOf(validateRisk(risk));
      assert.deepEqual(fields.sort(), ['analyst', 'statement.event', 'title']);
    });

    test('id must look like R-001', () => {
      for (const bad of ['R-1', 'r-001', 'R001', 'R-0001', 'X-001']) {
        const risk = validRisk();
        risk.id = bad;
        assert.ok(fieldsOf(validateRisk(risk)).includes('id'), `${bad} should be rejected`);
      }
    });

    test('title longer than 80 characters is rejected, 80 is fine', () => {
      const risk = validRisk();
      risk.title = 'x'.repeat(80);
      assert.deepEqual(validateRisk(risk), []);
      risk.title = 'x'.repeat(81);
      assert.deepEqual(fieldsOf(validateRisk(risk)), ['title']);
    });

    test('statement parts longer than 240 characters are rejected, 240 is fine', () => {
      const risk = validRisk();
      risk.statement.cause = 'x'.repeat(240);
      assert.deepEqual(validateRisk(risk), []);
      risk.statement.cause = 'x'.repeat(241);
      assert.deepEqual(fieldsOf(validateRisk(risk)), ['statement.cause']);
    });

    test('category must be one of the five known categories', () => {
      const risk = validRisk();
      risk.category = 'Weather';
      assert.deepEqual(fieldsOf(validateRisk(risk)), ['category']);
    });

    test('at least one control is required, and each control must be complete', () => {
      const none = validRisk();
      none.controls = [];
      assert.deepEqual(fieldsOf(validateRisk(none)), ['controls']);

      const partial = validRisk();
      partial.controls = [{ id: 'C-001', description: 'Something', type: 'magic', status: 'in place', iso_ref: '' }];
      assert.deepEqual(fieldsOf(validateRisk(partial)).sort(), ['controls[0].iso_ref', 'controls[0].type']);
    });
  });

  describe('rule 2: levels are whole numbers from 1 to 5', () => {
    test('rejects 0, 6, decimals, text and missing values', () => {
      for (const bad of [0, 6, 2.5, '3', null]) {
        const risk = validRisk();
        risk.inherent.likelihood = bad;
        assert.ok(fieldsOf(validateRisk(risk)).includes('inherent.likelihood'), `${String(bad)} should be rejected`);
      }
    });

    test('accepts the full range 1 to 5', () => {
      for (let level = 1; level <= 5; level += 1) {
        const risk = validRisk();
        risk.inherent = { likelihood: level, impact: level, rationale: 'ok' };
        risk.residual = { likelihood: 1, impact: 1, rationale: 'ok' };
        assert.deepEqual(validateRisk(risk), []);
      }
    });
  });

  describe('rule 3: residual cannot be higher than inherent', () => {
    test('AT-13: residual likelihood 5 against inherent 4 is blocked, with a message beside that field', () => {
      const risk = validRisk();
      risk.residual.likelihood = 5;
      const errors = validateRisk(risk);
      const error = errorFor(errors, 'residual.likelihood');
      assert.ok(error, 'expected an error on residual.likelihood');
      assert.match(error.message, /Residual likelihood/);
      assert.match(error.message, /higher than the inherent likelihood of 4/);
      assert.match(error.message, /Lower it to 4 or less/);
    });

    test('residual impact above inherent impact is blocked', () => {
      const risk = validRisk();
      risk.inherent.impact = 3;
      risk.residual.impact = 4;
      const error = errorFor(validateRisk(risk), 'residual.impact');
      assert.ok(error);
      assert.match(error.message, /higher than the inherent impact of 3/);
    });

    test('residual equal to inherent is allowed', () => {
      const risk = validRisk();
      risk.residual.likelihood = risk.inherent.likelihood;
      risk.residual.impact = risk.inherent.impact;
      assert.equal(errorFor(validateRisk(risk), 'residual.likelihood'), undefined);
      assert.equal(errorFor(validateRisk(risk), 'residual.impact'), undefined);
    });
  });

  describe('rule 4: High and Critical residual risks cannot be accepted', () => {
    test('AT-14: accepting a High residual risk is blocked with a clear message', () => {
      const risk = acceptedRisk();
      risk.id = 'R-004';
      risk.inherent = { likelihood: 4, impact: 5, rationale: 'Healthcare is a leading ransomware target.' };
      risk.residual = { likelihood: 3, impact: 4, rationale: 'Backups lower recovery time.' };
      const error = errorFor(validateRisk(risk), 'treatment.decision');
      assert.ok(error, 'expected an error on treatment.decision');
      assert.match(error.message, /High and Critical risks cannot be accepted/);
      assert.match(error.message, /12 \(High\)/);
    });

    test('Critical residual is also blocked', () => {
      const risk = acceptedRisk();
      risk.inherent = { likelihood: 5, impact: 5, rationale: 'x' };
      risk.residual = { likelihood: 5, impact: 4, rationale: 'x' };
      assert.match(errorFor(validateRisk(risk), 'treatment.decision').message, /20 \(Critical\)/);
    });

    test('Medium residual 9 can be accepted; High residual 10 cannot', () => {
      const medium = acceptedRisk();
      medium.inherent = { likelihood: 3, impact: 3, rationale: 'x' };
      medium.residual = { likelihood: 3, impact: 3, rationale: 'x' };
      assert.deepEqual(validateRisk(medium), []);

      const high = acceptedRisk();
      high.inherent = { likelihood: 5, impact: 2, rationale: 'x' };
      high.residual = { likelihood: 5, impact: 2, rationale: 'x' };
      assert.ok(errorFor(validateRisk(high), 'treatment.decision'));
    });
  });

  describe('rule 5: Accept needs approver, approval date and expiry within 12 months', () => {
    test('AT-15: no approver and no expiry date, both are named in the errors', () => {
      const risk = acceptedRisk();
      risk.acceptance = { approved_by: '', approved_on: '2026-11-20', expires_on: '', conditions: '' };
      const errors = validateRisk(risk);
      const approver = errorFor(errors, 'acceptance.approved_by');
      const expiry = errorFor(errors, 'acceptance.expires_on');
      assert.ok(approver && expiry);
      assert.match(approver.message, /Approved by/);
      assert.match(expiry.message, /Expires on/);
    });

    test('Accept with no acceptance record at all names all three fields', () => {
      const risk = acceptedRisk();
      risk.acceptance = null;
      assert.deepEqual(fieldsOf(validateRisk(risk)).sort(), ['acceptance.approved_by', 'acceptance.approved_on', 'acceptance.expires_on']);
    });

    test('expiry exactly 12 months after approval is allowed; one day later is not', () => {
      const ok = acceptedRisk();
      ok.acceptance.approved_on = '2026-11-20';
      ok.acceptance.expires_on = '2027-11-20';
      assert.deepEqual(validateRisk(ok), []);

      const late = acceptedRisk();
      late.acceptance.approved_on = '2026-11-20';
      late.acceptance.expires_on = '2027-11-21';
      const error = errorFor(validateRisk(late), 'acceptance.expires_on');
      assert.ok(error);
      assert.match(error.message, /latest allowed is 2027-11-20/);
    });

    test('expiry on or before the approval date is rejected', () => {
      for (const expires of ['2026-11-20', '2026-11-19']) {
        const risk = acceptedRisk();
        risk.acceptance.expires_on = expires;
        assert.match(errorFor(validateRisk(risk), 'acceptance.expires_on').message, /not after the approval date/);
      }
    });

    test('invalid date text is rejected', () => {
      const risk = acceptedRisk();
      risk.acceptance.approved_on = '20 Nov 2026';
      assert.match(errorFor(validateRisk(risk), 'acceptance.approved_on').message, /not a valid date/);
    });

    test('status must be Accepted when the decision is Accept, and only then', () => {
      const wrongStatus = acceptedRisk();
      wrongStatus.status = 'In treatment';
      assert.match(errorFor(validateRisk(wrongStatus), 'status').message, /Set the status to Accepted/);

      const wrongDecision = validRisk();
      wrongDecision.status = 'Accepted';
      assert.match(errorFor(validateRisk(wrongDecision), 'status').message, /Change the decision to Accept/);

      const closed = acceptedRisk();
      closed.status = 'Closed';
      assert.deepEqual(validateRisk(closed), []);
    });
  });

  describe('rule 6: Mitigate or Transfer needs an action with an owner and due date', () => {
    test('no actions is rejected for Mitigate and Transfer', () => {
      for (const decision of ['mitigate', 'transfer']) {
        const risk = validRisk();
        risk.treatment.decision = decision;
        risk.treatment.actions = [];
        assert.deepEqual(fieldsOf(validateRisk(risk)), ['treatment.actions']);
      }
    });

    test('an action without owner or due date is rejected', () => {
      const risk = validRisk();
      risk.treatment.actions = [{ action: 'Do the thing', owner: '', due: '' }];
      assert.deepEqual(fieldsOf(validateRisk(risk)).sort(), ['treatment.actions[0].due', 'treatment.actions[0].owner']);
    });

    test('Avoid does not require actions', () => {
      const risk = validRisk();
      risk.treatment.decision = 'avoid';
      risk.treatment.actions = [];
      assert.deepEqual(validateRisk(risk), []);
    });
  });

  describe('rule 7: review dates', () => {
    test('next review must be after last review', () => {
      const same = validRisk();
      same.next_review = same.last_reviewed;
      assert.match(errorFor(validateRisk(same), 'next_review').message, /not after the last review/);

      const before = validRisk();
      before.next_review = '2026-01-01';
      assert.ok(errorFor(validateRisk(before), 'next_review'));
    });

    test('invalid or empty dates are rejected', () => {
      const risk = validRisk();
      risk.last_reviewed = '2026-02-30';
      risk.next_review = '';
      assert.deepEqual(fieldsOf(validateRisk(risk)).sort(), ['last_reviewed', 'next_review']);
    });
  });

  test('every error names its field and says how to fix it', () => {
    const risk = {
      id: 'bad',
      title: '',
      category: 'x',
      statement: {},
      owner: {},
      inherent: { likelihood: 9, impact: 0, rationale: '' },
      residual: { likelihood: 'a', impact: null, rationale: '' },
      controls: [],
      treatment: { decision: 'accept' },
      status: 'Nope',
      last_reviewed: 'x',
      next_review: 'y',
    };
    const errors = validateRisk(risk);
    assert.ok(errors.length > 10);
    for (const error of errors) {
      assert.equal(typeof error.field, 'string');
      assert.ok(error.field.length > 0);
      // "<Label>: <problem> <fix>" with at least two sentences
      assert.match(error.message, /^[A-Z][^:]+: .+\. .+\.$/s, `unexpected message shape: ${error.message}`);
    }
  });
});

describe('validateRegister', () => {
  test('a register of valid risks passes', () => {
    const second = validRisk();
    second.id = 'R-002';
    assert.deepEqual(validateRegister([validRisk(), second]), []);
  });

  test('duplicate IDs are reported', () => {
    const results = validateRegister([validRisk(), validRisk()]);
    assert.equal(results.length, 1);
    assert.equal(results[0].riskId, 'R-001');
    assert.match(results[0].message, /used more than once/);
  });

  test('errors carry the risk ID they belong to', () => {
    const broken = validRisk();
    broken.id = 'R-007';
    broken.title = '';
    const results = validateRegister([validRisk(), broken]);
    assert.deepEqual(results.map((r) => [r.riskId, r.field]), [['R-007', 'title']]);
  });

  test('data that is not a list is reported, not thrown', () => {
    assert.equal(validateRegister({}).length, 1);
    assert.equal(validateRegister(null).length, 1);
  });
});

describe('module hygiene', () => {
  test('scoring module uses no DOM, browser storage or network APIs', () => {
    const source = readFileSync(new URL('../src/scoring.js', import.meta.url), 'utf8');
    const forbidden = /\b(document|window|localStorage|sessionStorage|fetch|XMLHttpRequest|WebSocket|innerHTML|eval)\b/;
    assert.doesNotMatch(source, forbidden);
    assert.doesNotMatch(source, /^\s*import\s/m, 'module should have no imports');
  });
});
