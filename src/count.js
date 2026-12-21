// @ts-check

import { parse, resolve, extname } from 'node:path';
import { Linter } from 'eslint';
import tsParser from '@typescript-eslint/parser';
import noDisabledTests from './rules/no-disabled-tests.js';

const TS_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts']);
const JS_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs']);

/**
 * @typedef {Object} CountEntry
 * @property {number} line
 * @property {string} message
 */

/**
 * @typedef {Object} CountResult
 * @property {string} file
 * @property {CountEntry[]} focused
 * @property {CountEntry[]} disabled
 */

function buildConfig(filePath) {
  const extension = extname(filePath).toLowerCase();
  let files;
  let languageOptions;
  if (TS_EXTENSIONS.has(extension)) {
    files = ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'];
    languageOptions = {
      parser: tsParser,
      sourceType: 'module',
      parserOptions: extension === '.tsx' ? { ecmaFeatures: { jsx: true } } : {},
    };
  } else if (JS_EXTENSIONS.has(extension)) {
    files = ['**/*.js', '**/*.jsx', '**/*.mjs', '**/*.cjs'];
    languageOptions = {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    };
  } else {
    throw new Error(`Unsupported file extension: ${extension || '(none)'}`);
  }

  return {
    files,
    languageOptions,
    plugins: {
      'test-guard': {
        rules: { 'no-disabled-tests': noDisabledTests },
      },
    },
    rules: {
      'test-guard/no-disabled-tests': ['error', { ignoreReasons: true }],
    },
  };
}

/**
 * Counts focused and disabled tests in one source text without touching the filesystem.
 *
 * @param {string} sourceText
 * @param {string} filePath
 * @returns {CountResult}
 */
export function countDisabledTests(sourceText, filePath) {
  const absolutePath = resolve(filePath);
  const linter = new Linter({ cwd: parse(absolutePath).root });
  // ESLint's default flat config ignores node_modules and .git; negated patterns
  // re-include them so a path outside those defaults is still linted.
  const config = [buildConfig(filePath), { ignores: ['!**/node_modules/**', '!**/.git/**'] }];
  // allowInlineConfig: false — an eslint-disable comment in the counted file must not hide
  // its own .skip or .only from the count.
  const messages = linter.verify(sourceText, config, { filename: absolutePath, allowInlineConfig: false });

  const invalidMessage = messages.find((message) => message.fatal || message.ruleId === null);
  if (invalidMessage) {
    throw new Error(invalidMessage.message);
  }

  const focused = [];
  const disabled = [];
  for (const message of messages) {
    const entry = { line: message.line, message: message.message };
    if (message.messageId === 'focused') {
      focused.push(entry);
    } else if (message.messageId === 'disabled') {
      disabled.push(entry);
    }
  }

  const byLine = (a, b) => a.line - b.line;
  focused.sort(byLine);
  disabled.sort(byLine);

  return { file: filePath, focused, disabled };
}
