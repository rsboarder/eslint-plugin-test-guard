// @ts-check

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tsParser from '@typescript-eslint/parser';
import plugin from '../src/index.js';
import rule from '../src/rules/no-disabled-tests.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    sourceType: 'module',
  },
});

ruleTester.run('no-disabled-tests', rule, {
  valid: [
    "test('x', () => {});",
    "describe('x', () => {});",
    "import { test, describe, it } from 'node:test';\ntest('x', () => {});",
    "test('x', { skip: false }, () => {});",
    "test('x', { only: false }, () => {});",
    "test('x', { skip: 'flaky on CI, TASK-12' }, () => {});",
    "test('x', { todo: 'later, TASK-13' }, () => {});",
    "test.skip(browserName === 'webkit', 'reason');",
    "test.fixme(browserName === 'webkit', 'reason');",
    "test('x', runCase);",
    "it('works', shared.check);",
    "test('x', { tag: '@a' }, runCase);",
    "test.skip(({ browserName }) => browserName === 'webkit', 'reason');",
    'test.fixme(({ isMobile }) => isMobile);',
    "test('x', (t) => { if (cond) t.skip(); });",
    "test('x', (t) => { cond && t.todo(); });",
    "test('x', (t) => { cond ? t.skip() : null; });",
    "// skip-reason: flaky on CI\ntest.skip('x', () => {});",
    "test.skip('x', () => {}); // skip-reason: flaky on CI",
    "// skip-reason: flaky on CI\nit.skip('x', () => {});",
    "// skip-reason: flaky on CI\nit.skip.each([1])('x', () => {});",
    "// skip-reason: flaky on CI\ntest.skipIf(cond)('x', () => {});",
    "// skip-reason: flaky on CI\ntest('x', { skip: true }, () => {});",
    {
      code: "test('x', { skip: false }, () => {});",
      options: [{ ignoreReasons: true }],
    },
    "const fit = load();\nfit.startAt.toISOString();",
    "const xit = load();\nxit.foo();",
    "test('x', () => {\n  if (!isRecognitionVisible) {\n    test.skip();\n    return;\n  }\n});",
    "test('x', () => { if (cond) test.fixme(); });",
    'obj.skip();',
  ],
  invalid: [
    {
      code: "test.only('x', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'test.only' }, line: 1 }],
    },
    {
      code: "it.skip('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'it.skip' }, line: 1 }],
    },
    {
      code: "test.todo('later');",
      errors: [{ messageId: 'disabled', data: { form: 'test.todo' }, line: 1 }],
    },
    {
      code: "test.fixme('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test.fixme' }, line: 1 }],
    },
    {
      code: "test.skipIf(cond)('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test.skipIf' }, line: 1 }],
    },
    {
      code: "import { test } from 'node:test';\ntest.skipIf(cond)('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test.skipIf' }, line: 2 }],
    },
    {
      code: "it.skip.each([1, 2])('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'it.skip.each' }, line: 1 }],
    },
    {
      code: "describe.serial.skip('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'describe.serial.skip' }, line: 1 }],
    },
    {
      code: "test.describe.only('x', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'test.describe.only' }, line: 1 }],
    },
    {
      code: "fit('x', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'fit' }, line: 1 }],
    },
    {
      code: "fit.each([1])('x', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'fit.each' }, line: 1 }],
    },
    {
      code: "ftest('x', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'ftest' }, line: 1 }],
    },
    {
      code: "fdescribe('x', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'fdescribe' }, line: 1 }],
    },
    {
      code: "xit('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'xit' }, line: 1 }],
    },
    {
      code: "xit.each([1])('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'xit.each' }, line: 1 }],
    },
    {
      code: "xtest('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'xtest' }, line: 1 }],
    },
    {
      code: "xdescribe('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'xdescribe' }, line: 1 }],
    },
    {
      code: "test('x', { only: true }, () => {});",
      errors: [{ messageId: 'focused', data: { form: 'test({ only: true })' }, line: 1, column: 13 }],
    },
    {
      code: "test('x', { only: 'reason' }, () => {});",
      errors: [{ messageId: 'focused', data: { form: "test({ only: 'reason' })" }, line: 1, column: 13 }],
    },
    {
      code: "test('x', { skip: true }, () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test({ skip: true })' }, line: 1, column: 13 }],
    },
    {
      code: "test('x', { todo: true }, () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test({ todo: true })' }, line: 1, column: 13 }],
    },
    {
      code: "test('x', { skip: '' }, () => {});",
      errors: [{ messageId: 'disabled', data: { form: "test({ skip: '' })" }, line: 1, column: 13 }],
    },
    {
      code: "test('x', { skip: false, todo: true }, () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test({ todo: true })' }, line: 1, column: 26 }],
    },
    {
      code: "test('later');",
      errors: [{ messageId: 'disabled', data: { form: 'test' }, line: 1 }],
    },
    {
      code: 'it(`later`);',
      errors: [{ messageId: 'disabled', data: { form: 'it' }, line: 1 }],
    },
    {
      code: "test('later', { timeout: 5 });",
      errors: [{ messageId: 'disabled', data: { form: 'test' }, line: 1 }],
    },
    {
      code: 'test.skip();',
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 1 }],
    },
    {
      code: "test.skip(true, 'why');",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 1 }],
    },
    {
      code: 'test.skip(true);',
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 1 }],
    },
    {
      code: "test('x', () => {\n  if (!isRecognitionVisible) {\n    test.skip();\n    return;\n  }\n});",
      options: [{ allowConditionalSkip: false }],
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 3 }],
    },
    {
      code: "test('x', () => {\n  test.skip();\n});",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 2 }],
    },
    {
      code: "test('x', () => { if (cond) test.fixme(); });",
      options: [{ allowConditionalSkip: false }],
      errors: [{ messageId: 'disabled', data: { form: 'test.fixme' }, line: 1 }],
    },
    {
      code: "test.skip('just a string');",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 1 }],
    },
    {
      code: "test.skip('title', fn);",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 1 }],
    },
    {
      code: "test.skip(({ browserName }) => browserName === 'webkit', 'reason');",
      options: [{ allowConditionalSkip: false }],
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 1 }],
    },
    {
      code: 'test.fixme(({ isMobile }) => isMobile);',
      options: [{ allowConditionalSkip: false }],
      errors: [{ messageId: 'disabled', data: { form: 'test.fixme' }, line: 1 }],
    },
    {
      code: "describe.skip();",
      errors: [{ messageId: 'disabled', data: { form: 'describe.skip' }, line: 1 }],
    },
    {
      code: "test.skip(browserName === 'webkit', 'reason');",
      options: [{ allowConditionalSkip: false }],
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 1 }],
    },
    {
      code: "test('x', (t) => { t.skip(); });",
      errors: [{ messageId: 'disabled', data: { form: 't.skip' }, line: 1 }],
    },
    {
      code: "test('x', (t) => { t.todo(); });",
      errors: [{ messageId: 'disabled', data: { form: 't.todo' }, line: 1 }],
    },
    {
      code: "test('x', (t) => { if (cond) t.skip(); });",
      options: [{ allowConditionalSkip: false }],
      errors: [{ messageId: 'disabled', data: { form: 't.skip' }, line: 1 }],
    },
    {
      code: "// skip-reason: not for focused\ntest.only('x', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'test.only' }, line: 2 }],
    },
    {
      code: "test.only('x', () => {}); // skip-reason: not for focused",
      errors: [{ messageId: 'focused', data: { form: 'test.only' }, line: 1 }],
    },
    {
      code: "import { test, it, describe } from 'node:test';\ntest.skip('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 2 }],
    },
    {
      code: "import { test } from 'node:test';\ntest('x', { skip: true }, () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test({ skip: true })' }, line: 2, column: 13 }],
    },
    {
      code: "import { test } from 'node:test';\ntest.only('x', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'test.only' }, line: 2 }],
    },
    {
      code: "import { test } from 'node:test';\ntest.skip('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 2 }],
    },
    {
      code: "import { test } from 'node:test';\ntest.todo('later');",
      errors: [{ messageId: 'disabled', data: { form: 'test.todo' }, line: 2 }],
    },
    {
      code: "import { test } from 'node:test';\ntest('later');",
      errors: [{ messageId: 'disabled', data: { form: 'test' }, line: 2 }],
    },
    {
      code: "import { test } from 'node:test';\ntest.skip();",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 2 }],
    },
    {
      code: "import { test } from 'node:test';\ntest('x', { only: true }, () => {});",
      errors: [{ messageId: 'focused', data: { form: 'test({ only: true })' }, line: 2, column: 13 }],
    },
    {
      code: "import { test } from 'node:test';\ntest.skip.each([1])('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip.each' }, line: 2 }],
    },
    {
      code: "import { test } from 'node:test';\ntest.skip(browserName === 'webkit', 'reason');",
      options: [{ allowConditionalSkip: false }],
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 2 }],
    },
    {
      code: "// skip-reason: flaky on CI\ntest.skip('x', () => {});",
      options: [{ ignoreReasons: true }],
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 2 }],
    },
    {
      code: "test.skip('x', () => {}); // skip-reason: flaky on CI",
      options: [{ ignoreReasons: true }],
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 1 }],
    },
    {
      code: "test('x', { skip: 'flaky on CI, TASK-12' }, () => {});",
      options: [{ ignoreReasons: true }],
      errors: [{ messageId: 'disabled', data: { form: "test({ skip: 'flaky on CI, TASK-12' })" }, line: 1, column: 13 }],
    },
    {
      code: "test('x', { todo: 'later, TASK-13' }, () => {});",
      options: [{ ignoreReasons: true }],
      errors: [{ messageId: 'disabled', data: { form: "test({ todo: 'later, TASK-13' })" }, line: 1, column: 13 }],
    },
  ],
});

describe('plugin entry', () => {
  it('default-exports the plugin object with the no-disabled-tests rule', () => {
    assert.equal(plugin.meta.name, 'eslint-plugin-test-guard');
    assert.equal(plugin.rules['no-disabled-tests'], rule);
  });
});
