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
test.info().attach('screenshot', { contentType: 'image/png' });
test.step('later');
context.prisma.user.findMany({ skip: args.skip });
context.db.find({ skip: 10 });
test('ctx condition', (ctx) => { ctx.skip(process.platform === 'win32'); });
test('options condition', { skip: process.platform === 'win32' }, () => {});
test.skip('multi line reason', () => { // skip-reason: flaky on CI
  doWork();
});
test('shadowed context', (t) => {
  t.plan(1);
  items.forEach((t) => t.skip());
});
test('switch skip', () => {
  switch (mode) {
    case 'ci':
      test.skip();
      break;
  }
});
test.skip(browserName === 'webkit', REASON);
test.skip(cond, t('why'));
test.skip(({ browserName }) => browserName === 'webkit');
test('template reason', { skip: `flaky ${id}` }, () => {});
test('destructured shadow', (t) => {
  t.plan(1);
  items.forEach(({ t }) => t.skip());
});
test('subtests without findings', (t) => {
  t.test('plain sub', () => {});
  t.test('reasoned sub', { skip: 'flaky upstream' }, () => {});
});
helpers.test('not a context', { only: true }, () => {});
