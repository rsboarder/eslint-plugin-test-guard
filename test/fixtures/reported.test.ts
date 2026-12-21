// expected-findings: 34
import { test, describe, it } from 'node:test';

test.only('focused', () => {});
test.skip('skipped', () => {});
it.todo('todo');
test.skipIf(process.env.CI)('skipIf', () => {});
it.skip.each([1, 2])('each', () => {});
describe.serial.skip('serial', () => {});
xit('xit', () => {});
fit('fit', () => {});
xit.each([1])('xit each', () => {});
fit.each([1])('fit each', () => {});
test('no body');
test('later with options', { timeout: 5 });
test('options skip', { skip: true }, () => {});
test('options todo', { todo: true }, () => {});
test('options only', { only: true }, () => {});
test.skip();
test.skip(true, 'why');
test.skip('just a string');
test('context', (t) => {
  t.skip();
});
test('bare skip in body', () => {
  test.skip();
});
describe.skip(suiteName, () => {});
for (const c of cases) { it.skip(c.name, () => {}); }
test('ctx message', (t) => { t.skip('message'); });
test('helper boundary', () => {
  if (cond) {
    function helper() {
      test.skip();
    }
    helper();
  }
});
await test.step.skip('s', async () => {});
test.fail.only('x', async () => {});
test.only.for([1])('x', fn);
test.describe.skip(() => { test('a', () => {}); });
test.describe.fixme(() => {});
test.skip('a', () => {}); test.skip('b', () => {}); // skip-reason: b
test.only('focused despite reason', () => {}); // skip-reason: not for focused
test('subtests', (t) => {
  t.test('focused sub', { only: true }, () => {});
  t.test('skipped sub', { skip: true }, () => {});
  t.test('nested', (t2) => { t2.skip(); });
});
