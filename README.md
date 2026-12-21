# eslint-plugin-test-guard

Lint rules that keep tests switched on: no focused tests, and no disabled tests without a reason.
Works in ESLint (flat config) and as an oxlint JS plugin (`jsPlugins`), and ships a counting CLI.

One rule today: `no-disabled-tests`.

## Why not eslint-plugin-jest / vitest / playwright

- One rule across frameworks regardless of imports. `jest/*` in oxlint flags neither `test.skip`
  nor `test.only` when `test` comes from `node:test` (verified 2026-12-21 on oxlint 1.90.0), so
  the same file passes under one runner's config and slips through under another.
- It catches the `node:test` options forms (`{ skip: true }`, `{ only: true }`, `{ todo: true }`,
  `t.skip()`, `test.todo(...)`, `test.skipIf(...)`), which the framework-specific rules miss.
- It adds the `skip-reason:` excuse: a disabled test with a stated reason is allowed, and the
  reason can be reviewed in the diff.
- Behaviour is identical in ESLint and oxlint: the test suite runs every fixture through both.

## What the rule catches

A call is a test call when its callee chain starts with `test`, `it`, `describe`, `suite` or
`context` (matched by name, regardless of where it is imported from), or is one of the prefixed
globals `fit`, `ftest`, `fdescribe`, `xit`, `xtest`, `xdescribe`. Chains may contain member
properties and intermediate calls only from the known modifiers `only skip todo fixme skipIf runIf
each concurrent serial parallel sequential shuffle describe fails failing step fail for`:
`test.describe.only(...)`, `it.skip.each([...])(...)`, `test.skipIf(cond)(...)`,
`describe.serial.skip(...)`. Playwright's `test.info().skip()` / `test.info().fixme()` are runtime
skips. Anything else (`test.info().attach(...)`,
`context.db.find({ skip: 10 })`) is not a test call. `test.step(...)` is a Playwright step, not a
test declaration; its `.skip` / `.fixme` forms are reported.

`node:test` subtests declared through the test context are checked too: `t.test(title, options, fn)`,
where `t` is the first parameter of a test callback, takes the same options as any other declaration —
`{ only: true }` is FOCUSED, `{ skip: true }` / `{ todo: true }` are DISABLED (excused like other
options findings), and `{ skip: false }` or no options is not reported. Nested subtests are resolved
through their own context parameter.

Findings have two kinds:

### FOCUSED — always reported, never excused by a reason

| Form | Example |
| --- | --- |
| `.only` chain property | `test.only('x', fn)`, `test.describe.only('x', fn)`, `it.only.each([...])('x', fn)` |
| focused globals | `fit('x', fn)`, `ftest('x', fn)`, `fdescribe('x', fn)` |
| options `only` not `false` | `test('x', { only: true }, fn)`, `test('x', { only: 'why' }, fn)`, `t.test('s', { only: true }, fn)` |

### DISABLED — reported unless excused by a reason

| Form | Example |
| --- | --- |
| `.skip`, `.todo`, `.fixme`, `.skipIf` chain property | `test.skip('x', fn)`, `it.todo('x')`, `test.fixme('x', fn)`, `test.skipIf(cond)('x', fn)` |
| disabled globals | `xit('x', fn)`, `xtest('x', fn)`, `xdescribe('x', fn)` |
| options `skip` / `todo` not `false` | `test('x', { skip: true }, fn)`, `test('x', { todo: true }, fn)`, `test('x', { skip: '' }, fn)`, `t.test('s', { skip: true }, fn)`, `t.test('s', { todo: true })` |
| declaration without a body | `test('later')`, `it(\`later\`)`, `test('later', { timeout: 5 })` |
| skipped declaration with a non-literal title | `it.skip(c.name, fn)`, `describe.skip(suiteName, fn)` |
| skipped anonymous describe | `test.describe.skip(() => { ... })`, `test.describe.fixme(() => {})` |
| unconditional runtime skip | `test.skip()`, `test.skip('why')`, `test.skip(true, 'why')`, bare `t.skip()` / `t.todo()` in a test callback |

`test('x', runCase)` and `test('x', { tag: '@a' }, runCase)` are valid: the body may be a function
reference, and only options may follow the title. `{ skip: false }` and `{ only: false }` are valid.
A non-empty string literal or template literal is the reason and excuses the options form:
`test('x', { skip: 'flaky on CI, TASK-12' }, fn)` and
``test('x', { skip: `flaky ${id}` }, fn)`` are valid.

Conditional runtime skips are allowed by default (`allowConditionalSkip: true`):

- Playwright style: `test.skip(browserName === 'webkit', 'reason')`,
  `test.skip(({ browserName }) => browserName === 'webkit', 'reason')`,
  `test.fixme(({ isMobile }) => isMobile)`, `test.skip(cond, REASON)`.
- Test-context style: `<p>.skip(...)` / `<p>.todo(...)` where `<p>` is the first parameter of the
  test callback, including a condition argument
  (`test('x', (ctx) => { ctx.skip(process.platform === 'win32'); })`).
- Options `skip` / `todo` with a non-literal value:
  `test('x', { skip: process.platform === 'win32' }, fn)`. A `Literal` or template literal value
  (`true`, `false`, `'why'`) is not conditional.

A runtime skip is conditional when it has a condition argument (any argument that is not a string
literal, template literal or the literal `true`), or when the call sits under an `if`, `?:`,
`switch` case or `&&`/`||` before the nearest enclosing function
(`test('x', () => { if (!ready) test.skip(); })`). A skip/fixme call is a declaration, not a
runtime skip, when its first argument is a title literal, when its second argument is a function
(`it.skip(c.name, () => {})`), or when the chain contains `describe` and the first argument is a
function (`test.describe.skip(() => { ... })`).

Known gap: `it.skip(c.name, runCase)` — a non-literal title with the body passed by reference —
is not recognized as a declaration and is treated as a runtime skip. The same holds with options in
between (`test.skip(name, { timeout: 5 }, () => {})`). Also not seen: aliased imports
(`import { test as base } ...; base.only(...)`), and a node:test subtest whose call is chained
(`t.test('sub', { skip: true }, fn).then(...)`). A subtest that is awaited, returned or passed on
(`Promise.all([t.test(...)])`) is checked; only a further method call on its result hides it.

## The `skip-reason:` convention

A DISABLED finding is excused when a comment matching `/skip-reason:\s*\S/` is any of:

- on its own line directly above the statement that contains the call (or above its enclosing
  `export` / `export default` declaration);
- on the statement's first line after the code, which covers multi-line tests:
  `test.skip('x', () => { // skip-reason: flaky`;
- on the same line directly after that statement (it excuses only the statement it follows, not
  another statement earlier on the same line).

```ts
// skip-reason: flaky on CI, TASK-12
test.skip('waits for cache', runCase);

test.skip('another', runCase); // skip-reason: waiting for TASK-13

test.skip('multi-line', () => { // skip-reason: flaky on CI
  runCase();
});
```

A reason never excuses a FOCUSED finding. For the options form, a non-empty string literal or
template literal is also a reason: `test('x', { skip: 'flaky on CI, TASK-12' }, fn)` and
``test('x', { skip: `flaky ${id}` }, fn)``.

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
  (Playwright callback/condition forms, context `t.skip()` with a condition argument or under
  `if`/`?:`/`&&`/`||`/`switch`, and options `skip`/`todo` with a non-literal value) are reported
  as DISABLED.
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

Runs `no-disabled-tests` through ESLint's `Linter` (flat config, no config lookup, no other rules,
inline `eslint-disable` / `eslint` comments ignored)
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

## Installing

The package is not on npm; install it from a git tag:

```json
{
  "devDependencies": {
    "eslint-plugin-test-guard": "github:rsboarder/eslint-plugin-test-guard#v0.2.0"
  }
}
```

The repository is public, so pnpm resolves this to a tarball over HTTPS and CI needs no keys.
There is no build step: the package is plain ESM JavaScript.
