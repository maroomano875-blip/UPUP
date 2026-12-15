import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flattenOutput, toCsv } from '../lib/exportResult';

test('تسطيح مخرجات متداخلة', () => {
  const r = flattenOutput({ a: 1, b: { c: 'x' }, d: [{ e: 'y' }, 'z'], n: null });
  assert.deepEqual(r, [['a', '1'], ['b.c', 'x'], ['d[1].e', 'y'], ['d[2]', 'z']]);
});

test('CSV: BOM وتهريب الاقتباس وحماية الصيغ', () => {
  const csv = toCsv({ confidence_score: 0.4, warnings: ['تحذير'], output: { t: 'قال "نعم"', f: '=1+1' } });
  assert.ok(csv.startsWith('﻿'));
  assert.ok(csv.includes('"قال ""نعم"""'));
  assert.ok(csv.includes(`"'=1+1"`));
  assert.ok(csv.includes('"confidence","40%"'));
});
