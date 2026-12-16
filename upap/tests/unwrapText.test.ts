import test from 'node:test';
import assert from 'node:assert/strict';
import { unwrapText } from '../lib/unwrapText';

test('يفكّ {"answer": ...} ويترك النص العادي', () => {
  assert.equal(unwrapText('{"answer": "الإجمالي 2,200,000"}'), 'الإجمالي 2,200,000');
  assert.equal(unwrapText('```json\n{"draft":"مرحباً"}\n```'), 'مرحباً');
  assert.equal(unwrapText('نص عادي {ليس JSON}'), 'نص عادي {ليس JSON}');
  assert.equal(unwrapText('{"x": 1}'), '{"x": 1}');
  assert.equal(unwrapText('{"k":"قيمة وحيدة"}'), 'قيمة وحيدة');
});
