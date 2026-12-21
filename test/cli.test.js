// @ts-check

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const binPath = fileURLToPath(new URL('../bin/test-guard-count.js', import.meta.url));

function runCli(args, options = {}) {
  const result = spawnSync(process.execPath, [binPath, ...args], { encoding: 'utf8', ...options });
  const lines = result.stdout.trimEnd().split('\n');
  assert.equal(lines.length, 1, `expected one line of JSON on stdout, got: ${result.stdout}`);
  return { status: result.status, json: JSON.parse(lines[0]), stderr: result.stderr };
}

describe('test-guard-count CLI', () => {
  it('counts tests from stdin with --stdin-filename', () => {
    const source = [
      "import { test } from 'node:test';",
      "test.only('focused', () => {});",
      '// skip-reason: flaky on CI',
      "test.skip('reasoned', () => {});",
      "test('ok', () => {});",
    ].join('\n');

    const { status, json } = runCli(['--stdin-filename', 'x.test.ts'], { input: source });

    assert.equal(status, 0);
    assert.equal(json.file, 'x.test.ts');
    assert.deepEqual(json.focused.map((entry) => entry.line), [2]);
    assert.deepEqual(json.disabled.map((entry) => entry.line), [4]);
    assert.match(json.focused[0].message, /Focused test \(test\.only\)/);
    assert.match(json.disabled[0].message, /Disabled test \(test\.skip\)/);
  });

  it('counts tests from a file path', () => {
    const dir = mkdtempSync(join(tmpdir(), 'test-guard-cli-'));
    try {
      const filePath = join(dir, 'sample.test.ts');
      writeFileSync(filePath, "test.only('focused', () => {});\ntest.todo('later');\n");

      const { status, json } = runCli([filePath]);

      assert.equal(status, 0);
      assert.equal(json.file, filePath);
      assert.deepEqual(json.focused.map((entry) => entry.line), [1]);
      assert.deepEqual(json.disabled.map((entry) => entry.line), [2]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 with an error for a broken source', () => {
    const { status, json } = runCli(['--stdin-filename', 'broken.test.ts'], { input: 'test(' });

    assert.equal(status, 2);
    assert.equal(json.file, 'broken.test.ts');
    assert.match(json.error, /Parsing error/);
    assert.deepEqual(Object.keys(json).sort(), ['error', 'file']);
  });

  it('exits 2 with an error for a missing file', () => {
    const missingPath = join(tmpdir(), 'test-guard-missing-file.test.ts');

    const { status, json } = runCli([missingPath]);

    assert.equal(status, 2);
    assert.equal(json.file, missingPath);
    assert.match(json.error, /ENOENT/);
  });

  it('exits 2 with a null file for bad arguments', () => {
    const { status, json } = runCli([]);

    assert.equal(status, 2);
    assert.equal(json.file, null);
    assert.equal(typeof json.error, 'string');
  });
});
