// @ts-check

import { parse, resolve, extname } from 'node:path';
import { Linter } from 'eslint';
import tsParser from '@typescript-eslint/parser';
import plugin, { NO_DISABLED_TESTS, PLUGIN_NAME } from './index.js';
import { MESSAGE_ID_BY_KIND } from './rules/no-disabled-tests.js';

function typescriptLanguageOptions(jsx) {
  return {
    parser: tsParser,
    sourceType: 'module',
    parserOptions: jsx ? { ecmaFeatures: { jsx: true } } : {},
  };
}

function javascriptLanguageOptions() {
  return {
    ecmaVersion: 'latest',
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  };
}

const LANGUAGE_OPTIONS_BY_EXTENSION = new Map([
  ['.ts', () => typescriptLanguageOptions(false)],
  ['.tsx', () => typescriptLanguageOptions(true)],
  ['.mts', () => typescriptLanguageOptions(false)],
  ['.cts', () => typescriptLanguageOptions(false)],
  ['.js', javascriptLanguageOptions],
  ['.jsx', javascriptLanguageOptions],
  ['.mjs', javascriptLanguageOptions],
  ['.cjs', javascriptLanguageOptions],
]);

const FILES = [...LANGUAGE_OPTIONS_BY_EXTENSION.keys()].map((extension) => `**/*${extension}`);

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
  const createLanguageOptions = LANGUAGE_OPTIONS_BY_EXTENSION.get(extension);
  if (!createLanguageOptions) {
    throw new Error(`Unsupported file extension: ${extension || '(none)'}`);
  }

  return {
    files: FILES,
    languageOptions: createLanguageOptions(),
    plugins: {
      [PLUGIN_NAME]: plugin,
    },
    rules: {
      [`${PLUGIN_NAME}/${NO_DISABLED_TESTS}`]: ['error', { ignoreReasons: true }],
    },
  };
}

/**
 * Counts focused and disabled tests in one source text without touching the filesystem.
 *
 * @param {string} sourceText
 * @param {string} filePath
 * @param {Readonly<Record<string, string>>} [messageIdByKind]
 * @returns {CountResult}
 */
export function countDisabledTests(sourceText, filePath, messageIdByKind = MESSAGE_ID_BY_KIND) {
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

  /** @type {CountEntry[]} */
  const focused = [];
  /** @type {CountEntry[]} */
  const disabled = [];
  /** @type {Map<string, CountEntry[]>} */
  const bucketByMessageId = new Map([
    [messageIdByKind.FOCUSED, focused],
    [messageIdByKind.DISABLED, disabled],
  ]);
  for (const message of messages) {
    const bucket = bucketByMessageId.get(message.messageId);
    if (!bucket) {
      throw new Error(`Unexpected rule messageId: ${String(message.messageId)}`);
    }
    bucket.push({ line: message.line, message: message.message });
  }

  const byLine = (a, b) => a.line - b.line;
  focused.sort(byLine);
  disabled.sort(byLine);

  return { file: filePath, focused, disabled };
}
