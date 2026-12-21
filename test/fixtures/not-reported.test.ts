// expected-findings: 0
import { test, describe, it } from 'node:test';

test('ordinary', () => {});
describe('suite', () => {});
it('ordinary it', () => {});
test('skip false', { skip: false }, () => {});
test('only false', { only: false }, () => {});
test('todo false', { todo: false }, () => {});
test('skip reason string', { skip: 'flaky on CI, TASK-12' }, () => {});
test('todo reason string', { todo: 'later, TASK-13' }, () => {});
test.skip(browserName === 'webkit', 'reason');
test.fixme(browserName === 'webkit', 'reason');
test('by reference', runCase);
it('shared check', shared.check);
test('with tag', { tag: '@a' }, runCase);
test.skip(({ browserName }) => browserName === 'webkit', 'reason');
test.fixme(({ isMobile }) => isMobile);
test('conditional context', (t) => {
  if (cond) t.skip();
  if (cond) t.todo();
});
// skip-reason: flaky on CI
test.skip('excused above', () => {});
test.skip('excused same line', () => {}); // skip-reason: flaky on CI
// skip-reason: flaky on CI
test('excused options', { skip: true }, () => {});
obj.skip();
const fit = load();
fit.startAt.toISOString();
test('runtime skip in if', () => {
  if (!isRecognitionVisible) {
    test.skip();
    return;
  }
});
