import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanProfession, professionKey } from '../lib/reports';

test('اسم المهنة: تنظيف وقصّ وحدّ أدنى', () => {
  assert.equal(cleanProfession('  طبيب\u0000  أسنان  '), 'طبيب أسنان');
  assert.equal(cleanProfession('أ'), null);
  assert.equal(cleanProfession(5), null);
  assert.equal(cleanProfession('x'.repeat(100))?.length, 60);
});
test('مفتاح التجميع يوحّد الحالة والمسافات', () => {
  assert.equal(professionKey(' Dentist  '), professionKey('dentist'));
});
