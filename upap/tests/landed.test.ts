import test from 'node:test';
import assert from 'node:assert/strict';
import { landedCost, posNum } from '../lib/landed';

test('فاتورة 950 دولار بسعر 130 + شحن 500 + جمارك 1200 (ليرة جديدة)', () => {
  assert.deepEqual(landedCost(950, 130, [500, 1200]), { goods: 123500, fees: 1700, landed: 125200, rate: 130 });
});

test('فاتورة 2000 يوان بسعر 18 ليرة (دولة أخرى مثل مصر بسعر آخر)', () => {
  assert.equal(landedCost(2000, 18, [null, 100])!.landed, 36100);
  assert.equal(landedCost(100, 0.5, [])!.landed, 50);
});

test('مدخلات غير صالحة ترجع null ولا تنهار', () => {
  assert.equal(landedCost(100, null, []), null);
  assert.equal(landedCost(100, 0, []), null);
  assert.equal(landedCost(100, -2, []), null);
  assert.equal(landedCost(NaN, 2, []), null);
});

test('posNum: أرقام عربية وفارغ وسالب', () => {
  assert.equal(posNum('١٣٠'), 130);
  assert.equal(posNum('12.5'), 12.5);
  assert.equal(posNum(''), null);
  assert.equal(posNum('-5'), null);
  assert.equal(posNum('abc'), null);
});
