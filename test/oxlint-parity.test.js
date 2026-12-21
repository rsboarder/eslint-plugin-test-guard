// @ts-check

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { Linter } from 'eslint';
import tsParser from '@typescript-eslint/parser';
import plugin from '../src/index.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const oxlintBinary = join(repoRoot, 'node_modules', '.bin', 'oxlint');
const pluginPath = join(repoRoot, 'src', 'index.js');
const fixturesDir = join(repoRoot, 'test', 'fixtures');
const reportedFixturePath = join(fixturesDir, 'reported.test.ts');
const fixturePaths = [reportedFixturePath, join(fixturesDir, 'not-reported.test.ts')];
const EXPECTED_FINDINGS_PATTERN = /expected-findings:\s*(\d+)/;

function readDeclaredFindingCount(fixturePath) {
  const match = EXPECTED_FINDINGS_PATTERN.exec(readFileSync(fixturePath, 'utf8'));
  assert.ok(match, `${fixturePath} must declare // expected-findings: <count>`);
  return Number(match[1]);
}

function eslintReportedLines(fixturePath) {
  const linter = new Linter();
  const messages = linter.verify(
    readFileSync(fixturePath, 'utf8'),
    [
      {
        files: ['**/*.ts'],
        languageOptions: { parser: tsParser, sourceType: 'module' },
        plugins: { 'test-guard': plugin },
        rules: { 'test-guard/no-disabled-tests': 'error' },
      },
    ],
    { filename: fixturePath },
  );
  return messages.map((message) => message.line).sort((a, b) => a - b);
}

function runOxlintOnFixtures(paths) {
  const configDir = mkdtempSync(join(tmpdir(), 'test-guard-oxlint-'));
  const configPath = join(configDir, '.oxlintrc.json');
  writeFileSync(
    configPath,
    JSON.stringify({
      jsPlugins: [{ name: 'test-guard', specifier: pluginPath }],
      rules: { 'test-guard/no-disabled-tests': 'error' },
    }),
  );
  try {
    const result = spawnSync(oxlintBinary, ['--config', configPath, '--format', 'json', ...paths], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    assert.ok(result.status === 0 || result.status === 1, `oxlint failed to run (status ${result.status}): ${result.stderr}`);
    const report = JSON.parse(result.stdout);
    /** @type {Map<string, number[]>} */
    const linesByFile = new Map();
    for (const diagnostic of report.diagnostics) {
      const filePath = resolve(diagnostic.filename);
      const lines = linesByFile.get(filePath) ?? [];
      lines.push(diagnostic.labels[0].span.line);
      linesByFile.set(filePath, lines);
    }
    return linesByFile;
  } finally {
    rmSync(configDir, { recursive: true, force: true });
  }
}

describe('oxlint parity', () => {
  it('reports the same lines as ESLint on the fixtures and matches their declared counts', () => {
    const oxlintLinesByFile = runOxlintOnFixtures(fixturePaths);

    const reportedOxlintLines = oxlintLinesByFile.get(reportedFixturePath) ?? [];
    assert.ok(
      reportedOxlintLines.length > 0,
      'positive control: oxlint must report findings on the reported fixture, so a plugin that failed to load cannot pass',
    );
    assert.equal(reportedOxlintLines.length, readDeclaredFindingCount(reportedFixturePath));

    for (const fixturePath of fixturePaths) {
      const declaredCount = readDeclaredFindingCount(fixturePath);
      const eslintLines = eslintReportedLines(fixturePath);
      const oxlintLines = (oxlintLinesByFile.get(fixturePath) ?? []).sort((a, b) => a - b);
      assert.equal(eslintLines.length, declaredCount, `${fixturePath}: ESLint finding count`);
      assert.equal(oxlintLines.length, declaredCount, `${fixturePath}: oxlint finding count`);
      assert.deepEqual(oxlintLines, eslintLines, `${fixturePath}: reported lines`);
    }
  });
});
