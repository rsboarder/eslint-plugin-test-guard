#!/usr/bin/env node
// @ts-check

import { readFileSync } from 'node:fs';
import { countDisabledTests } from '../src/count.js';

const USAGE = 'Usage: test-guard-count [--stdin-filename <path> | <file>]';

function printJson(value) {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

function fail(file, error) {
  printJson({ file, error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 2;
}

function parseArguments(argv) {
  if (argv.length === 1 && !argv[0].startsWith('--')) {
    return { mode: 'file', filePath: argv[0] };
  }
  if (argv.length === 2 && argv[0] === '--stdin-filename' && argv[1] !== '') {
    return { mode: 'stdin', filePath: argv[1] };
  }
  return null;
}

function main() {
  const args = parseArguments(process.argv.slice(2));
  if (!args) {
    fail(null, USAGE);
    return;
  }

  let sourceText;
  try {
    sourceText = args.mode === 'stdin' ? readFileSync(0, 'utf8') : readFileSync(args.filePath, 'utf8');
  } catch (error) {
    fail(args.filePath, error);
    return;
  }

  try {
    printJson(countDisabledTests(sourceText, args.filePath));
  } catch (error) {
    fail(args.filePath, error);
  }
}

main();
