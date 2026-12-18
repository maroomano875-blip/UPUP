import test from "node:test";
import assert from "node:assert/strict";
import { fmtDate, fmtDateTime } from "../lib/fmtDate";

test("fmtDate: ISO مع عزل LTR وأرقام لاتينية", () => {
  assert.equal(fmtDate("2027-12-23T10:00:00Z"), "\u20662027-12-23\u2069");
});
test("fmtDate: قيمة فاسدة = نص فارغ", () => { assert.equal(fmtDate("x"), ""); });
test("fmtDateTime: أرقام لاتينية حتى بالعربية", () => {
  assert.match(fmtDateTime("2027-12-23T10:00:00Z", "ar"), /2027/);
  assert.doesNotMatch(fmtDateTime("2027-12-23T10:00:00Z", "ar"), /[٠-٩]/);
});
