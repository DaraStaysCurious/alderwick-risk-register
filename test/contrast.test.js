import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// WCAG 2.2 colour contrast, checked from the colours actually written in the CSS.
// Text needs 4.5:1 (criterion 1.4.3). Focus outlines and control borders need 3:1 (1.4.11).

const css = readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
const colours = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]));

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const textPairs = [
  ['text', 'bg'],
  ['text', 'surface'],
  ['text', 'rule'], // hovered sort button
  ['link', 'bg'],
  ['link', 'surface'],
  ['link', 'banner-bg'],
  ['text-muted', 'bg'],
  ['text-muted', 'surface'],
  ['banner-text', 'banner-bg'],
  ['error-text', 'error-bg'],
  ['band-low-text', 'band-low-bg'],
  ['band-medium-text', 'band-medium-bg'],
  ['band-high-text', 'band-high-bg'],
  ['band-critical-text', 'band-critical-bg'],
  // Standalone page: pressed toggle (white on dark), heat map buttons (band text on white),
  // and the text-muted axis labels on each band colour.
  ['bg', 'text'],
  ['band-low-text', 'bg'],
  ['band-medium-text', 'bg'],
  ['band-high-text', 'bg'],
  ['band-critical-text', 'bg'],
];

const nonTextPairs = [
  ['focus', 'bg'],
  ['focus', 'surface'],
  ['control-border', 'bg'],
  ['control-border', 'surface'],
  // Heat map cell borders and bar fills against the white page and the tinted cells.
  ['band-low-border', 'bg'],
  ['band-medium-border', 'bg'],
  ['band-high-border', 'bg'],
  ['band-critical-border', 'bg'],
];

describe('colour contrast', () => {
  test('the stylesheet defines every colour these checks need', () => {
    for (const name of new Set([...textPairs, ...nonTextPairs].flat())) {
      assert.ok(colours[name], `missing --${name} in styles.css`);
    }
  });

  for (const [fg, bg] of textPairs) {
    test(`text --${fg} on --${bg} is at least 4.5:1`, () => {
      const value = ratio(colours[fg], colours[bg]);
      assert.ok(value >= 4.5, `${fg} on ${bg} is ${value.toFixed(2)}:1`);
    });
  }

  for (const [fg, bg] of nonTextPairs) {
    test(`outline --${fg} against --${bg} is at least 3:1`, () => {
      const value = ratio(colours[fg], colours[bg]);
      assert.ok(value >= 3, `${fg} against ${bg} is ${value.toFixed(2)}:1`);
    });
  }
});
