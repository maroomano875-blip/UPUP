import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateUsage, reportRates, pickPlan, trimMeta, shortId } from '../lib/adminData';

test('aggregateUsage: يعدّ حسب الوكيل واليوم ويملأ الأيام الخالية', () => {
  const now = new Date('2026-12-18T10:00:00Z');
  const r = aggregateUsage([
    { agent_slug: 'a', at: '2026-12-18T01:00:00Z', kind: 'plan' },
    { agent_slug: 'a', at: '2026-12-17T01:00:00Z', kind: 'trial' },
    { agent_slug: 'b', at: '2026-12-17T05:00:00Z', kind: 'plan' },
  ], now, 3);
  assert.deepEqual(r.byAgent, { a: 2, b: 1 });
  assert.deepEqual(r.byDay, [{ day: '2026-12-16', n: 0 }, { day: '2026-12-17', n: 2 }, { day: '2026-12-18', n: 1 }]);
});
test('reportRates: لا قسمة على صفر ويرتّب بالبلاغات', () => {
  const r = reportRates({ a: 50, b: 10 }, { a: 1, b: 2, c: 1 });
  assert.equal(r[0].agent, 'b'); assert.equal(r[0].per100, 20);
  assert.equal(r.find((x) => x.agent === 'c')?.per100, null);
  assert.equal(r.find((x) => x.agent === 'a')?.per100, 2);
});
test('pickPlan: يتجاهل المنتهي ويختار الأبعد انتهاءً', () => {
  const now = '2026-12-18T00:00:00Z';
  assert.equal(pickPlan([{ plan_code: 'x', expires_at: '2026-12-01T00:00:00Z' }], now), null);
  assert.equal(pickPlan([{ plan_code: 'small', expires_at: '2027-01-01T00:00:00Z' }, { plan_code: 'large', expires_at: '2027-06-01T00:00:00Z' }], now)?.plan_code, 'large');
});
test('trimMeta/shortId', () => {
  assert.ok(trimMeta({ x: 'y'.repeat(500) }).length <= 161);
  assert.equal(shortId('12345678-aaaa-bbbb'), '12345678…');
  assert.equal(shortId('system'), 'system');
});

import { cleanGrant } from '../lib/adminData';
test('cleanGrant: يقبل المدخلات الصحيحة ويرفض الباقي', () => {
  assert.deepEqual(cleanGrant({ email: ' A@B.com ', plan: 'small', period: 'monthly', reason: 'gift' }), { email: 'a@b.com', plan: 'small', period: 'monthly', reason: 'gift' });
  assert.equal(cleanGrant({ email: 'x', plan: 'small', period: 'monthly', reason: 'gift' }), null);
  assert.equal(cleanGrant({ email: 'a@b.com', plan: 'free', period: 'monthly', reason: 'gift' }), null);
  assert.equal(cleanGrant({ email: 'a@b.com', plan: 'small', period: 'daily', reason: 'gift' }), null);
  assert.equal(cleanGrant({ email: 'a@b.com', plan: 'small', period: 'monthly', reason: 'x' }), null);
});
