// Checks the warning-sign tables in site/manager.html: every language has a
// signal word for each severity and a hazard name for each category, and no
// signal word equals a hazard name in the same language (EV2-14).
// Lookups are by severity / category id, so the test only checks the strings.
//
// Usage: node server/signage-test.js
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'site', 'manager.html'), 'utf8');
const LANGS = ['ko', 'vi', 'uz', 'zh', 'en'];
const SEVERITIES = ['High', 'Medium', 'Low'];
const CATEGORIES = ['Fall', 'Electrical', 'Fire', 'Heat', 'Chemical', 'Other'];

// Pulls the object literal assigned to `var NAME = { ... };` out of the page.
function extractTable(name) {
  const start = SRC.indexOf('var ' + name + ' = ');
  assert.notStrictEqual(start, -1, name + ' table not found in site/manager.html');
  const open = SRC.indexOf('{', start);
  const close = SRC.indexOf('\n    };', open);
  assert.notStrictEqual(close, -1, name + ' table has no closing brace');
  return new Function('return ' + SRC.slice(open, close + 6).replace(/;\s*$/, ''))();
}

const signal = extractTable('SIGNAL_WORD');
const hazard = extractTable('HAZARD_NAME');
let checks = 0;
function check(label, fn) { fn(); checks += 1; console.log('✓ ' + label); }

check('signal word table has every severity in every language', () => {
  for (const sev of SEVERITIES) {
    assert.ok(signal[sev], 'missing severity ' + sev);
    for (const l of LANGS) assert.ok(signal[sev][l], 'missing ' + sev + '/' + l);
  }
});

check('hazard name table has every category in every language', () => {
  for (const cat of CATEGORIES) {
    assert.ok(hazard[cat], 'missing category ' + cat);
    for (const l of LANGS) assert.ok(hazard[cat][l], 'missing ' + cat + '/' + l);
  }
});

check('no signal word equals a hazard name in the same language', () => {
  for (const l of LANGS) {
    const words = SEVERITIES.map((s) => signal[s][l].toLowerCase());
    for (const cat of CATEGORIES) {
      const name = hazard[cat][l].toLowerCase();
      assert.ok(!words.includes(name), 'lang ' + l + ': hazard ' + cat + ' "' + hazard[cat][l] + '" equals a signal word');
    }
  }
});

check('signal words are distinct within each language', () => {
  for (const l of LANGS) {
    const words = SEVERITIES.map((s) => signal[s][l].toLowerCase());
    assert.strictEqual(new Set(words).size, words.length, 'lang ' + l + ': duplicate signal words');
  }
});

console.log('✓ ' + checks + ' signage checks passed.');
