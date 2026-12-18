import test from "node:test";
import assert from "node:assert/strict";
import { verifyChecks, verifyDates } from "../lib/verify";

test("حاصل الضرب عبر factors: 2×25=50 سليم", () => {
  const r = verifyChecks([{ label: "سماعات", stated: 50, factors: [2, 25] }]);
  assert.equal(r[0].sum, 50); assert.equal(r[0].bad, false);
});
test("3×10=30 لا 60: يُكشف", () => {
  const r = verifyChecks([{ label: "حصاد", stated: 60, factors: [3, 10] }]);
  assert.equal(r[0].sum, 30); assert.equal(r[0].bad, true);
});
test("parts تبقى جمعاً", () => {
  const r = verifyChecks([{ label: "t", stated: 65, parts: [50, 10, 5] }]);
  assert.equal(r[0].bad, false);
});
test("فحص تواريخ بلا تاريخ يُسقَط", () => {
  assert.equal(verifyDates([{ label: "إرجاع", quote: "14 يوماً", start: null, end: null }], true).length, 0);
});
test("تواريخ بصيغ أجنبية ISO تُقبل", () => {
  const r = verifyDates([{ label: "p", quote: "March 1, 2026 to March 31, 2026", start: "2026-03-01", end: "2026-03-31" }, { label: "q", quote: "31 mars 2026 au 1er mars 2026", start: "2026-03-31", end: "2026-03-01" }]);
  assert.equal(r[0].bad, false); assert.equal(r[1].bad, true);
});
