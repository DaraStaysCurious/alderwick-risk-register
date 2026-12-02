import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { assess, validateRegister } from '../src/scoring.js';

const data = JSON.parse(readFileSync(new URL('../data/risks.json', import.meta.url), 'utf8'));

describe('synthetic data file', () => {
  test('is marked synthetic and describes the fictional company', () => {
    assert.equal(data.company.synthetic, true);
    assert.equal(data.company.name, 'Alderwick Health Systems');
  });

  test('passes every validation rule from the scoring module', () => {
    assert.deepEqual(validateRegister(data.risks), []);
  });

  test('holds the five risks, R-001 to R-005, each with a unique ID', () => {
    assert.deepEqual(data.risks.map((r) => r.id), ['R-001', 'R-002', 'R-003', 'R-004', 'R-005']);
  });

  test('scores match the planning pack', () => {
    const expected = {
      'R-001': [20, 'Critical', 8, 'Medium'],
      'R-002': [15, 'High', 12, 'High'],
      'R-003': [16, 'High', 9, 'Medium'],
      'R-004': [20, 'Critical', 12, 'High'],
      'R-005': [12, 'High', 6, 'Medium'],
    };
    for (const risk of data.risks) {
      const inherent = assess(risk.inherent.likelihood, risk.inherent.impact);
      const residual = assess(risk.residual.likelihood, risk.residual.impact);
      assert.deepEqual([inherent.score, inherent.band, residual.score, residual.band], expected[risk.id], risk.id);
    }
  });

  test('scores are calculated, never stored in the data', () => {
    for (const risk of data.risks) {
      assert.equal('score' in risk.inherent, false);
      assert.equal('score' in risk.residual, false);
      assert.equal('band' in risk.inherent, false);
    }
  });

  test('R-005 is the one formally accepted risk, with an expiry date', () => {
    const accepted = data.risks.filter((r) => r.treatment.decision === 'accept');
    assert.deepEqual(accepted.map((r) => r.id), ['R-005']);
    assert.equal(accepted[0].acceptance.expires_on, '2027-02-18');
    assert.equal(accepted[0].status, 'Accepted');
  });

  test('every risk has at least one control with an ISO 27001 reference', () => {
    for (const risk of data.risks) {
      assert.ok(risk.controls.length >= 1, risk.id);
      for (const control of risk.controls) {
        assert.match(control.iso_ref, /^A\.\d+\.\d+ \S/, `${risk.id} ${control.id}`);
      }
    }
  });
});
