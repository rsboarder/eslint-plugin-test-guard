# eslint-plugin-test-guard

Lint rules that keep tests switched on: no focused tests, and no disabled tests without a reason.
Works in ESLint (flat config) and as an oxlint JS plugin (`jsPlugins`), and ships a counting CLI.

One rule today: `no-disabled-tests`.

## What the rule catches

A call is a test call when its callee chain starts with `test`, `it`, `describe`, `suite` or
`context` (matched by name, regardless of where it is imported from), or is one of the prefixed
globals `fit`, `ftest`, `fdescribe`, `xit`, `xtest`, `xdescribe`. Chains may contain member
properties and intermediate calls: `test.describe.only(...)`, `it.skip.each([...])(...)`,
`test.skipIf(cond)(...)`, `describe.serial.skip(...)`.

Findings have two kinds:

### FOCUSED — always reported, never excused by a reason

| Form | Example |
| --- | --- |
| `.only` chain property | `test.only('x', fn)`, `test.describe.only('x', fn)`, `it.only.each([...])('x', fn)` |
| focused globals | `fit('x', fn)`, `ftest('x', fn)`, `fdescribe('x', fn)` |
| options `only` not `false` | `test('x', { only: true }, fn)`, `test('x', { only: 'why' }, fn)` |

### DISABLED — reported unless excused by a reason

| Form | Example |
| --- | --- |
| `.skip`, `.todo`, `.fixme`, `.skipIf` chain property | `test.skip('x', fn)`, `it.todo('x')`, `test.fixme('x', fn)`, `test.skipIf(cond)('x', fn)` |
| disabled globals | `xit('x', fn)`, `xtest('x', fn)`, `xdescribe('x', fn)` |
| options `skip` / `todo` not `false` | `test('x', { skip: true }, fn)`, `test('x', { todo: true }, fn)`, `test('x', { skip: '' }, fn)` |
| declaration without a body | `test('later')`, `it(\`later\`)`, `test('later', { timeout: 5 })` |
| unconditional runtime skip | `test.skip()`, `test.skip('why')`, `test.skip(true, 'why')`, bare `t.skip()` / `t.todo()` in a test callback |

`test('x', runCase)` and `test('x', { tag: '@a' }, runCase)` are valid: the body may be a function
reference, and only options may follow the title. `{ skip: false }` and `{ only: false }` are valid.
A non-empty string literal is the reason and excuses the options form:
`test('x', { skip: 'flaky on CI, TASK-12' }, fn)` is valid.

Conditional runtime skips are allowed by default (`allowConditionalSkip: true`):

- Playwright style: `test.skip(browserName === 'webkit', 'reason')`,
  `test.skip(({ browserName }) => browserName === 'webkit', 'reason')`,
  `test.fixme(({ isMobile }) => isMobile)`.
- Test-context style: `<p>.skip(...)` / `<p>.todo(...)` where `<p>` is the first parameter of the
  test callback and the call sits under an `if`, `?:` or `&&`/`||`
  (`test('x', (t) => { if (cond) t.skip(); })`).

A runtime skip is unconditional when every argument is a string literal or the literal `true`.

## The `skip-reason:` convention

A DISABLED finding is excused when a comment matching `/skip-reason:\s*\S/` is either:

- on its own line directly above the statement that contains the call, or
- on the same line after that statement.

```ts
// skip-reason: flaky on CI, TASK-12
test.skip('waits for cache', runCase);

test.skip('another', runCase); // skip-reason: waiting for TASK-13
```

A reason never excuses a FOCUSED finding. For the options form, a non-empty string literal is also
a reason: `test('x', { skip: 'flaky on CI, TASK-12' }, fn)`.

## Rule options

```js
'test-guard/no-disabled-tests': [
  'error',
  {
    allowConditionalSkip: true, // default true; false reports conditional runtime skips
    ignoreReasons: false, // default false; true reports every disabled test, including reasoned skips
  },
]
```

- `allowConditionalSkip` (boolean, default `true`): when `false`, conditional runtime skips
  (Playwright callback/condition forms and context `t.skip()` under `if`/`?:`/`&&`/`||`) are
  reported as DISABLED.
- `ignoreReasons` (boolean, default `false`): when `true`, a `skip-reason:` comment and the
  string-literal `{ skip: '...' }` / `{ todo: '...' }` form do not excuse a DISABLED finding;
  every disabled test is reported. The counting CLI uses this mode.

## Setup: ESLint flat config

```js
// eslint.config.js
import testGuard from 'eslint-plugin-test-guard';

export default [
  {
    files: ['**/*.test.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'],
    plugins: { 'test-guard': testGuard },
    rules: {
      'test-guard/no-disabled-tests': 'error',
    },
  },
];
```

For TypeScript files, configure a TypeScript parser in `languageOptions.parser`
(for example `@typescript-eslint/parser`).

## Setup: oxlint JS plugin

```json
{
  "jsPlugins": [{ "name": "test-guard", "specifier": "eslint-plugin-test-guard" }],
  "rules": {
    "test-guard/no-disabled-tests": "error"
  }
}
```

The rule id is `test-guard/no-disabled-tests`; rule options are passed the same way as in ESLint.
oxlint JS plugins are alpha, so pin the oxlint version in CI.

## CLI: `test-guard-count`

```sh
node bin/test-guard-count.js --stdin-filename src/foo.test.ts < src/foo.test.ts
node bin/test-guard-count.js src/foo.test.ts
```

Runs `no-disabled-tests` through ESLint's `Linter` (flat config, no config lookup, no other rules)
with `{ ignoreReasons: true }`; `allowConditionalSkip` keeps its default. The parser is chosen by
the extension of `<path>`: `@typescript-eslint/parser` for `.ts .tsx .mts .cts` (JSX enabled for
`.tsx`), the default parser with `sourceType: "module"` and JSX enabled for `.js .jsx .mjs .cjs`.

On success it prints one line of JSON and exits 0:

```json
{"file":"src/foo.test.ts","focused":[{"line":3,"message":"..."}],"disabled":[{"line":7,"message":"..."}]}
```

Entries are sorted by line and split by the rule's messageId. A fatal parse error, a missing file
or bad arguments exits 2 and prints `{"file":"<path>","error":"<text>"}` (`file` is `null` for bad
arguments).

## Installing from a private git repository

```json
{
  "devDependencies": {
    "eslint-plugin-test-guard": "github:rsboarder/eslint-plugin-test-guard#v0.1.0"
  }
}
```

CI needs read access to the repository (a token or SSH key with read scope) so the package manager
can fetch the git dependency. There is no build step: the package is plain ESM JavaScript.
