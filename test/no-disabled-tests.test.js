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
    "it.each`\n  a\n  ${1}\n`('t $a', () => {});",
    "context.db.transaction((tx) => { tx.skip(); });",
    "it.helper((t) => { t.todo(); });",
    "test('x', async () => { test.info().attach('log', { body: 'a' }); });",
    "context.info().skip();",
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
    "test.info().attach('screenshot', { contentType: 'image/png' });",
    "test.step('later');",
    'context.prisma.user.findMany({ skip: args.skip });',
    'context.db.find({ skip: 10 });',
    "test('x', (ctx) => { ctx.skip(process.platform === 'win32'); });",
    "test.skip(cond, 'reason');",
    'test.skip(cond);',
    "test('x', { skip: process.platform === 'win32' }, () => {});",
    "test('x', { todo: someCondition }, () => {});",
    "test('x', () => {\n  switch (mode) {\n    case 'ci':\n      test.skip();\n      break;\n  }\n});",
    "test.skip('multi', () => { // skip-reason: flaky\n  doWork();\n});",
    "// skip-reason: flaky\nexport default\ntest.skip('x', () => {});",
    "// skip-reason: flaky\nexport const skipped = test.skip('x', () => {});",
    "test('x', (t) => { items.forEach((t) => t.skip()); });",
    "test('x', (a, t) => { t.skip(); });",
    'test.skip(browserName === \'webkit\', REASON);',
    "test.skip(cond, t('why'));",
    "test.skip(({ browserName }) => browserName === 'webkit');",
    'it.skip(c.name, runCase);',
    'test(\'x\', { skip: `flaky ${id}` }, () => {});',
    "test('x', (t) => { items.forEach(({ t }) => t.skip()); });",
    "test('x', (t) => { items.forEach(([t]) => t.skip()); });",
    'obj.skip();',
    "test('p', async (t) => { await t.test('s', () => {}); });",
    "test('p', async (t) => { await t.test('s', { skip: false }, () => {}); });",
    "test('p', async (t) => { await t.test('s', { skip: 'flaky, TASK-1' }, () => {}); });",
    "helpers.test('s', { only: true }, () => {});",
    "test('p', async (t) => { await t.test('s', async (t2) => { await t2.test('x', () => {}); }); });",
    "test('p', async (t) => { items.forEach((t) => t.test('s', { only: true }, () => {})); });",
    "test('x', (a, t) => { t.test('s', { only: true }, () => {}); });",
  ],
  invalid: [
    {
      code: "suite.only('x', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'suite.only' }, line: 1 }],
    },
    {
      code: "context.skip('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'context.skip' }, line: 1 }],
    },
    {
      code: "test('x', async () => { test.info().skip(); });",
      errors: [{ messageId: 'disabled', data: { form: 'test.info.skip' }, line: 1 }],
    },
    {
      code: "describe.shuffle.only('x', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'describe.shuffle.only' }, line: 1 }],
    },
    {
      code: "it.only.each`\n  a\n  ${1}\n`('t $a', () => {});",
      errors: [{ messageId: 'focused', data: { form: 'it.only.each' }, line: 1 }],
    },
    {
      code: "describe.skip.each`\n  a\n  ${1}\n`('d $a', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'describe.skip.each' }, line: 1 }],
    },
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
      code: "test.describe.serial.skip('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test.describe.serial.skip' }, line: 1 }],
    },
    {
      code: "it.concurrent.skip('x', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'it.concurrent.skip' }, line: 1 }],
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
    {
      code: "test('x', (t) => { t.skip('message'); });",
      errors: [{ messageId: 'disabled', data: { form: 't.skip' }, line: 1 }],
    },
    {
      code: 'for (const c of cases) {\n  it.skip(c.name, () => {});\n}',
      errors: [{ messageId: 'disabled', data: { form: 'it.skip' }, line: 2 }],
    },
    {
      code: 'describe.skip(suiteName, () => {});',
      errors: [{ messageId: 'disabled', data: { form: 'describe.skip' }, line: 1 }],
    },
    {
      code: "test('x', { skip: process.platform === 'win32' }, () => {});",
      options: [{ allowConditionalSkip: false }],
      errors: [{ messageId: 'disabled', data: { form: "test({ skip: process.platform === 'win32' })" }, line: 1, column: 13 }],
    },
    {
      code: "test('x', { todo: someCondition }, () => {});",
      options: [{ allowConditionalSkip: false }],
      errors: [{ messageId: 'disabled', data: { form: 'test({ todo: someCondition })' }, line: 1, column: 13 }],
    },
    {
      code: "test('x', () => {\n  if (cond) {\n    function helper() {\n      test.skip();\n    }\n  }\n});",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 4 }],
    },
    {
      code: "test('x', (t) => {\n  if (cond) {\n    function helper() {\n      t.skip();\n    }\n  }\n});",
      errors: [{ messageId: 'disabled', data: { form: 't.skip' }, line: 4 }],
    },
    {
      code: "test('x', () => {\n  switch (mode) {\n    case 'ci':\n      test.skip();\n      break;\n  }\n});",
      options: [{ allowConditionalSkip: false }],
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 4 }],
    },
    {
      code: "test.skip('first', () => {}); // skip-reason: flaky\ntest.skip('second', () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 2 }],
    },
    {
      code: "await test.step.skip('s', async () => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test.step.skip' }, line: 1 }],
    },
    {
      code: "test.fail.only('x', async () => {});",
      errors: [{ messageId: 'focused', data: { form: 'test.fail.only' }, line: 1 }],
    },
    {
      code: "test.only.for([1])('x', fn);",
      errors: [{ messageId: 'focused', data: { form: 'test.only.for' }, line: 1 }],
    },
    {
      code: "test.describe.skip(() => { test('a', () => {}); });",
      errors: [{ messageId: 'disabled', data: { form: 'test.describe.skip' }, line: 1 }],
    },
    {
      code: "test.describe.fixme(() => {});",
      errors: [{ messageId: 'disabled', data: { form: 'test.describe.fixme' }, line: 1 }],
    },
    {
      code: "describe.skip(() => {});",
      errors: [{ messageId: 'disabled', data: { form: 'describe.skip' }, line: 1 }],
    },
    {
      code: "test('x', { skip: `flaky ${id}` }, () => {});",
      options: [{ ignoreReasons: true }],
      errors: [{ messageId: 'disabled', data: { form: 'test({ skip: `flaky ${id}` })' }, line: 1, column: 13 }],
    },
    {
      code: "test.skip('a', () => {}); test.skip('b', () => {}); // skip-reason: b",
      errors: [{ messageId: 'disabled', data: { form: 'test.skip' }, line: 1, column: 1 }],
    },
    {
      code: "test('p', async (t) => { await t.test('s', { only: true }, () => {}); });",
      errors: [{ messageId: 'focused', data: { form: 't.test({ only: true })' }, line: 1 }],
    },
    {
      code: "test('p', async (t) => { await t.test('s', { skip: true }, () => {}); });",
      errors: [{ messageId: 'disabled', data: { form: 't.test({ skip: true })' }, line: 1 }],
    },
    {
      code: "test('p', async (t) => { await t.test('s', { todo: true }); });",
      errors: [{ messageId: 'disabled', data: { form: 't.test({ todo: true })' }, line: 1 }],
    },
    {
      code: "test('p', async (t) => { await t.test('s', async (t2) => { await t2.test('x', { only: true }, () => {}); }); });",
      errors: [{ messageId: 'focused', data: { form: 't2.test({ only: true })' }, line: 1 }],
    },
    {
      code: "test('p', async (t) => { await t.test('s', { skip: 'flaky, TASK-1' }, () => {}); });",
      options: [{ ignoreReasons: true }],
      errors: [{ messageId: 'disabled', data: { form: "t.test({ skip: 'flaky, TASK-1' })" }, line: 1 }],
    },
  ],
});

describe('plugin entry', () => {
  it('default-exports the plugin object with the no-disabled-tests rule', () => {
    assert.equal(plugin.meta.name, 'eslint-plugin-test-guard');
    assert.equal(plugin.rules['no-disabled-tests'], rule);
  });
});
