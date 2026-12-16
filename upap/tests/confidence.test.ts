import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustConfidence } from '../lib/confidence';

test('بلا أخطاء لا تتغير الثقة', () => { assert.equal(adjustConfidence(85, 0), 85); });
test('خطأ واحد يسقّف 70', () => { assert.equal(adjustConfidence(85, 1), 70); assert.equal(adjustConfidence(60, 1), 60); });
test('ثلاثة أخطاء = 50، والحد الأدنى 30', () => { assert.equal(adjustConfidence(85, 3), 50); assert.equal(adjustConfidence(95, 20), 30); });
