// @ts-check

import noDisabledTests from './rules/no-disabled-tests.js';

/** @type {{ meta: { name: string, version: string }, rules: Record<string, unknown> }} */
const plugin = {
  meta: {
    name: 'eslint-plugin-test-guard',
    version: '0.1.0',
  },
  rules: {
    'no-disabled-tests': noDisabledTests,
  },
};

export default plugin;
