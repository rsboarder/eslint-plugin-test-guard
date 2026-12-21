// @ts-check

import noDisabledTests from './rules/no-disabled-tests.js';

export const PLUGIN_NAME = 'test-guard';
export const NO_DISABLED_TESTS = 'no-disabled-tests';

/** @type {{ meta: { name: string, version: string }, rules: Record<string, unknown> }} */
const plugin = {
  meta: {
    name: 'eslint-plugin-test-guard',
    version: '0.1.0',
  },
  rules: {
    [NO_DISABLED_TESTS]: noDisabledTests,
  },
};

export default plugin;
