import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBell, bellCount, daysLeft } from '../lib/bell';

const now = new Date('2026-12-19T00:00:00Z');
test('daysLeft', () => { assert.equal(daysLeft('2026-12-22T00:00:00Z', now), 3); assert.equal(daysLeft('2026-12-01T00:00:00Z', now), 0); });
test('خطة بعيدة الانتهاء: بند عادي مع الحصة بلا تنبيه', () => {
  const it = buildBell({ sub: { plan: 'small', expires_at: '2027-02-01T00:00:00Z' }, me: { plan: { has_plan: true, used: 4, cap: 80, resets_at: '2027-01-01T00:00:00Z' } }, notes: [], seenAt: null, now });
  assert.deepEqual(it.map((i) => i.id), ['plan', 'quota']); assert.equal(bellCount(it), 0);
});
test('خطة تنتهي خلال 3 أيام: تنبيه', () => {
  const it = buildBell({ sub: { plan: 'small', expires_at: '2026-12-21T00:00:00Z' }, me: null, notes: [], seenAt: null, now });
  assert.equal(it[0].key, 'bell.plan.soon'); assert.equal(bellCount(it), 1);
});
test('هدية جديدة تُحسب حتى تُفتح، والشراء العادي لا يُحسب', () => {
  const notes = [{ id: '1', meta: { plan: 'small', gift: true }, created_at: '2026-12-18T00:00:00Z' }, { id: '2', meta: { plan: 'small', gift: false }, created_at: '2026-12-17T00:00:00Z' }];
  assert.equal(bellCount(buildBell({ sub: null, me: null, notes, seenAt: null, now })), 1);
  assert.equal(bellCount(buildBell({ sub: null, me: null, notes, seenAt: '2026-12-18T05:00:00Z', now })), 0);
});
test('بلا خطة: بند «اختر خطة»، والتجربة المنتهية تنبّه', () => {
  assert.equal(buildBell({ sub: null, me: null, notes: [], seenAt: null, now })[0].key, 'bell.none');
  const it = buildBell({ sub: null, me: { enforce: true, trial: { has_trial: true, finished: true } }, notes: [], seenAt: null, now });
  assert.equal(it[0].key, 'bell.trial.done'); assert.equal(bellCount(it), 1);
});
