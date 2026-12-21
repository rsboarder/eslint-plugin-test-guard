// @ts-check

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { countDisabledTests } from '../src/count.js';

describe('countDisabledTests', () => {
  it('counts focused tests and reasoned skips in TypeScript sources', () => {
    const source = [
      "import { test } from 'node:test';",
      "test.only('focused', () => {});",
      '// skip-reason: flaky on CI',
      "test.skip('reasoned', () => {});",
      "test('options reason', { skip: 'flaky on CI' }, () => {});",
      "test('ok', () => {});",
    ].join('\n');

    const result = countDisabledTests(source, 'sample.test.ts');

    assert.equal(result.file, 'sample.test.ts');
    assert.deepEqual(result.focused.map((entry) => entry.line), [2]);
    assert.deepEqual(result.disabled.map((entry) => entry.line), [4, 5]);
    assert.match(result.focused[0].message, /test\.only/);
    assert.match(result.disabled[0].message, /test\.skip/);
    assert.match(result.disabled[1].message, /test\(\{ skip: 'flaky on CI' \}\)/);
  });

  it('returns empty arrays for a clean file', () => {
    const source = "import { test } from 'node:test';\ntest('ok', () => {});\ndescribe('suite', () => {});";

    const result = countDisabledTests(source, 'clean.test.ts');

    assert.deepEqual(result, { file: 'clean.test.ts', focused: [], disabled: [] });
  });

  it('parses plain JavaScript sources', () => {
    const source = ["test.only('focused', () => {});", "it.skip('skipped', () => {});"].join('\n');

    const result = countDisabledTests(source, 'sample.js');

    assert.deepEqual(result.focused.map((entry) => entry.line), [1]);
    assert.deepEqual(result.disabled.map((entry) => entry.line), [2]);
  });

  it('parses JSX in .jsx files with the default parser', () => {
    const source = "const view = <div />;\ntest.only('focused', () => {});";

    const result = countDisabledTests(source, 'sample.jsx');

    assert.deepEqual(result.focused.map((entry) => entry.line), [2]);
    assert.deepEqual(result.disabled, []);
  });

  it('parses JSX in .tsx files with the TypeScript parser', () => {
    const source = "const view: JSX.Element = <div />;\ntest.skip('skipped', () => {});";

    const result = countDisabledTests(source, 'sample.tsx');

    assert.deepEqual(result.focused, []);
    assert.deepEqual(result.disabled.map((entry) => entry.line), [2]);
  });

  it('sorts entries by line', () => {
    const source = [
      "test('ok', () => {});",
      "test.skip('first', () => {});",
      "test('ok again', () => {});",
      "test.only('focused', () => {});",
      "it.todo('last');",
    ].join('\n');

    const result = countDisabledTests(source, 'sorted.test.ts');

    assert.deepEqual(result.focused.map((entry) => entry.line), [4]);
    assert.deepEqual(result.disabled.map((entry) => entry.line), [2, 5]);
  });

  it('throws on a syntax error', () => {
    assert.throws(() => countDisabledTests('test(', 'broken.test.ts'), /Parsing error/);
  });

  it('returns counts for a file with an eslint-disable comment', () => {
    const source = "// eslint-disable-next-line no-console\nconsole.log(1);\ntest.only('x', () => {});";

    const result = countDisabledTests(source, 'a.test.ts');

    assert.deepEqual(result.focused.map((entry) => entry.line), [3]);
    assert.deepEqual(result.disabled, []);
  });

  it('ignores eslint-disable comments that target the counted rule', () => {
    const source = [
      '/* eslint-disable */',
      "test.only('x', () => {});",
      "test.skip('y', () => {}); // eslint-disable-line test-guard/no-disabled-tests",
    ].join('\n');

    const result = countDisabledTests(source, 'a.test.ts');

    assert.deepEqual(result.focused.map((entry) => entry.line), [2]);
    assert.deepEqual(result.disabled.map((entry) => entry.line), [3]);
  });

  it('lints a path inside node_modules instead of returning empty', () => {
    const result = countDisabledTests("test.only('x', () => {});", '/repo/node_modules/pkg/a.test.js');

    assert.deepEqual(result.focused.map((entry) => entry.line), [1]);
    assert.deepEqual(result.disabled, []);
  });

  it('lints a path inside .git instead of returning empty', () => {
    const result = countDisabledTests("test.skip('x', () => {});", '/repo/.git/hooks/a.test.js');

    assert.deepEqual(result.disabled.map((entry) => entry.line), [1]);
  });

  it('throws on an unsupported file extension', () => {
    assert.throws(() => countDisabledTests("test.skip('x', () => {});", 'notes.txt'), /Unsupported file extension/);
  });

  it('throws when the rule reports a messageId unknown to the kind mapping', () => {
    const source = "test.only('focused', () => {});";

    assert.throws(() => countDisabledTests(source, 'a.test.ts', { FOCUSED: 'renamed-focus', DISABLED: 'renamed-disabled' }));
  });

  it('still counts a known messageId when the other bucket is renamed', () => {
    const source = "test.skip('skipped', () => {});";

    const result = countDisabledTests(source, 'a.test.ts', { FOCUSED: 'renamed-focus', DISABLED: 'disabled' });

    assert.deepEqual(result.focused, []);
    assert.deepEqual(result.disabled.map((entry) => entry.line), [1]);
  });

  describe('every supported extension', () => {
    const source = "test.only('a', () => {});\nit.skip('b', () => {});\nxdescribe('c', () => {});\nfit('d', () => {});\n";

    for (const extension of ['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs']) {
      it(`splits focused and disabled lines for a.test${extension}`, () => {
        const result = countDisabledTests(source, `a.test${extension}`);

        assert.deepEqual(result.focused.map((entry) => entry.line), [1, 4]);
        assert.deepEqual(result.disabled.map((entry) => entry.line), [2, 3]);
      });
    }
  });
});
