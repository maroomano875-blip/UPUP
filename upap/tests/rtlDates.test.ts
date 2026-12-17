import test from "node:test";
import assert from "node:assert/strict";
import { fixRtlDateRanges } from "../lib/readUpload";

test("ترتيب بصري: يقلب طرفي المدة", () => {
  assert.equal(fixRtlDateRanges("01-03-2026 إلى 31-03-2026 — المدة: USD 5000الميزانية:"), "31-03-2026 إلى 01-03-2026 — المدة: USD 5000الميزانية:");
});
test("ترتيب منطقي: لا يلمس السطر", () => {
  const l = "المدة: من 01-03-2026 إلى 31-03-2026";
  assert.equal(fixRtlDateRanges(l), l);
});
test("نص إنجليزي لا يتأثر", () => {
  const l = "Period: 2026-03-01 to 2026-03-31";
  assert.equal(fixRtlDateRanges(l), l);
});
