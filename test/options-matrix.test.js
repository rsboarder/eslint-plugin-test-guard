// @ts-check

import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tsParser from '@typescript-eslint/parser';
import rule from '../src/rules/no-disabled-tests.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    sourceType: 'module',
  },
});

const optionSets = {
  def: {},
  A: { allowConditionalSkip: false, ignoreReasons: true },
  B: { allowConditionalSkip: true, ignoreReasons: true },
  C: { allowConditionalSkip: false, ignoreReasons: false },
};

// Each expectation is null (not reported) or the line of the single 'disabled' error.
// Characterization of today's behaviour: every row holds reported and not-reported
// cells, so each kind of cell is a positive control for the other.
const rows = [
  { name: 'chainCond', code: "test.skip(cond, 'r');", def: null, A: 1, B: null, C: 1 },
  { name: 'optCond', code: "test('x', { skip: cond }, () => {});", def: null, A: 1, B: null, C: 1 },
  { name: 'optReason', code: "test('x', { skip: 'reason' }, () => {});", def: null, A: 1, B: 1, C: null },
  { name: 'ctxIf', code: "test('x', (t) => { if (cond) t.skip(); });", def: null, A: 1, B: null, C: 1 },
  {
    name: 'commentDecl',
    code: "// skip-reason: flaky\ntest.skip('x', () => {});",
    def: null,
    A: 2,
    B: 2,
    C: null,
  },
  {
    name: 'commentCtx',
    code: "test('x', (t) => {\n  // skip-reason: flaky\n  t.skip();\n});",
    def: null,
    A: 3,
    B: 3,
    C: null,
  },
  {
    name: 'infoFixme',
    code: "test('x', async () => { test.info().fixme(); });",
    def: 1,
    A: 1,
    B: 1,
    C: 1,
  },
  {
    name: 'stepFixme',
    code: "test('x', async () => { await test.step.fixme('s', async () => {}); });",
    def: 1,
    A: 1,
    B: 1,
    C: 1,
  },
  { name: 'descSkipOpts', code: 'describe.skip(name, { timeout: 5 }, () => {});', def: null, A: 1, B: null, C: 1 },
  { name: 'testSkipOpts', code: 'test.skip(name, { timeout: 5 }, () => {});', def: null, A: 1, B: null, C: 1 },
];

const valid = [];
const invalid = [];

for (const row of rows) {
  for (const [optionName, options] of Object.entries(optionSets)) {
    const expectedLine = row[optionName];
    const name = `${row.name} / ${optionName}`;
    if (expectedLine === null) {
      valid.push({ name, code: row.code, options: [options] });
    } else {
      invalid.push({
        name,
        code: row.code,
        options: [options],
        errors: [{ messageId: 'disabled', line: expectedLine }],
      });
    }
  }
}

ruleTester.run('no-disabled-tests option matrix', rule, { valid, invalid });
