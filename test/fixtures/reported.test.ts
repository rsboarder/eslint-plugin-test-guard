// expected-findings: 21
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
test.only('focused despite reason', () => {}); // skip-reason: not for focused
