import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readValue, readRange, flagOf, readDate, showDate, DateError } from "../js/values.js";

const num = (number, sign = "", mark = "") => ({ kind: "number", number, sign, mark });
const text = (mark = "") => ({ kind: "text", mark });
const ask = (...options) => ({ kind: "ask", options, sign: "", mark: "" });

test("numbers as English and Italian reports write them", () => {
  for (const [typed, want] of [["14,2", num(14.2)], ["14.2", num(14.2)], ["14", num(14)], ["0,234", num(0.234)], ["0.234", num(0.234)], ["14,25", num(14.25)],
    ["1.234,5", num(1234.5)], ["1,234.5", num(1234.5)], ["1 234,5", num(1234.5)], ["1\u00a0234", num(1234)], ["1.234.567", num(1234567)], ["1234,567", num(1234.567)], ["12345", num(12345)],
    ["-1,5", num(-1.5)], ["\u22121,5", num(-1.5)], ["<0,01", num(0.01, "<")], ["> 90", num(90, ">")], ["<= 5", num(5, "≤")], ["≥ 60", num(60, "≥")], [" 14,2 ", num(14.2)]])
    assert.deepEqual(readValue(typed), want, typed);
});
test("a number that can be read two ways is asked about, until settled", () => {
  assert.deepEqual(readValue("1.234"), ask(1.234, 1234)); assert.deepEqual(readValue("1,234"), ask(1.234, 1234)); assert.deepEqual(readValue("250.000"), ask(250, 250000));
  assert.deepEqual(readValue("<1.234"), { ...ask(1.234, 1234), sign: "<" });
  assert.deepEqual(readValue("1.234", { decimal: "." }), num(1.234)); assert.deepEqual(readValue("1.234", { decimal: "," }), num(1234)); assert.deepEqual(readValue("1,234", { decimal: "," }), num(1.234));
});
test("anything else stays text", () => {
  for (const t of ["negativo", "1+", "tracce", "17,ą", "120/80", "1.2.3", "1,2,3", "", "-", "1e5", "12 34", "1.23.456", "1,234,5", "0x10", "Infinity", "١٢", "5-10", "1.234,567.8"]) assert.deepEqual(readValue(t), text(), t);
});
test("the lab's marks", () => {
  for (const [t, m] of [["5,2 *", "marked"], ["* 5,2", "marked"], ["5,2 H", "high"], ["5,2L", "low"], ["5,2 ↑", "high"], ["↓5,2", "low"], ["5,2 alto", "high"], ["5,2 basso", "low"], ["5,2 (H)", "high"], ["5,2 HH", "high"]]) assert.deepEqual(readValue(t), num(5.2, "", m), t);
  assert.deepEqual(readValue("negativo *"), text("marked")); assert.deepEqual(readValue("alto"), text());
});

const R = (low, high, lowOpen = false, highOpen = false) => ({ low, high, lowOpen, highOpen });
test("ranges", () => {
  for (const [t, want] of [["13,0 - 17,5", R(13, 17.5)], ["30–100", R(30, 100)], ["30 — 100", R(30, 100)], ["(3.5-5.0)", R(3.5, 5)], ["[3,5-5,0]", R(3.5, 5)], ["-2 - 2", R(-2, 2)], ["-5 - -2", R(-5, -2)], ["da 4 a 10", R(4, 10)], ["4 to 10", R(4, 10)],
    ["< 5", R(null, 5, false, true)], ["≤5", R(null, 5)], ["fino a 200", R(null, 200)], ["up to 200", R(null, 200)], ["inferiore a 200", R(null, 200, false, true)], ["less than 200", R(null, 200, false, true)],
    ["≥ 40", R(40, null)], ["> 40", R(40, null, true)], ["superiore a 40", R(40, null, true)], ["0.001-0.5", R(0.001, 0.5)]])
    assert.deepEqual(readRange(t), want, t);
});
test("ranges that aren't certain are left as text", () => {
  for (const t of ["", "1.234 - 5.678", "150.000 - 400.000", "M 13-17 F 12-16", "uomini: 13-17", "10 - 5", "negativo", "13-17-20", "20-30 anni: 5-10", "5"]) assert.equal(readRange(t), null, t);
});
test("settling the value also settles the range beside it", () => {
  assert.deepEqual(readRange("150.000 - 400.000", { decimal: "," }), R(150000, 400000)); assert.deepEqual(readRange("1.005-1.030", { decimal: "." }), R(1.005, 1.03));
});
test("flags come from the lab's range or mark only", () => {
  const f = (value, range, mark) => flagOf({ value: readValue(value), range: readRange(range), mark }).flag;
  for (const [v, r, want] of [["12,9", "13-17", "low"], ["13", "13-17", null], ["17", "13-17", null], ["17,1", "13-17", "high"], ["5", "< 5", "high"], ["5", "≤ 5", null], ["40", "> 40", "low"], ["40", "≥ 40", null],
    ["<5", "2-10", null], ["<0,01", "0,02-5", "low"], ["<2", "2-10", "low"], ["≤2", "2-10", null], [">10", "2-10", "high"], ["≥10", "2-10", null], [">90", "≥ 60", null], [">3", "2-10", null], ["<0,5", "< 5", null], ["14", "", null], ["negativo", "13-17", null], ["1.234", "2-10", null]])
    assert.equal(f(v, r), want, `${v} in ${r}`);
  assert.equal(f("5,2 *", ""), "marked"); assert.equal(f("5,2 *", "2-4"), "high"); assert.equal(f("negativo *", ""), "marked"); assert.equal(f("5", "", "high"), "high");
});
test("a mark that contradicts the range wins, and says so", () => {
  assert.deepEqual(flagOf({ value: readValue("5 H"), range: readRange("2-10") }), { flag: "high", disagrees: true });
  assert.deepEqual(flagOf({ value: readValue("1 H"), range: readRange("2-10") }), { flag: "high", disagrees: true });
  assert.deepEqual(flagOf({ value: readValue("5 *"), range: readRange("2-10") }), { flag: "marked", disagrees: true });
  assert.deepEqual(flagOf({ value: readValue("11 H"), range: readRange("2-10") }), { flag: "high", disagrees: false });
});

const now = new Date(2026, 11, 22, 12);
test("dates are day first, and may be partial", () => {
  for (const [t, want] of [["03/02/2024", "2024-02-03"], ["3.2.2024", "2024-02-03"], ["3-2-24", "2024-02-03"], ["2024-02-03", "2024-02-03"], ["3 feb 2024", "2024-02-03"], ["3 febbraio 2024", "2024-02-03"], ["3 February 2024", "2024-02-03"], ["2019", "2019"], ["2019-03", "2019-03"], ["03/2019", "2019-03"], ["marzo 2019", "2019-03"], ["29/02/2024", "2024-02-29"], ["22/12/2026", "2026-12-22"], ["2026", "2026"], ["1/1/99", "1999-01-01"]])
    assert.equal(readDate(t, now), want, t);
});
test("impossible, future and very old dates are refused", () => {
  for (const t of ["29/02/2023", "31/04/2024", "13/13/2024", "02/13/2024", "0/1/2024", "23/12/2026", "2027", "2027-01", "1899", "", "ieri", "2024-2-", "2019-00"]) assert.throws(() => readDate(t, now), DateError, t);
});
test("a date shows the same day everywhere", () => {
  for (const TZ of ["Europe/Rome", "Pacific/Honolulu", "Pacific/Auckland"]) {
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", `import { showDate, readDate } from ${JSON.stringify(new URL("../js/values.js", import.meta.url).href)}; console.log([showDate("2024-02-03"), showDate("2019-03"), showDate("2019"), readDate("1/1/2024")].join("|"))`], { env: { ...process.env, TZ }, encoding: "utf8" }).trim();
    assert.equal(out, "3 Feb 2024|Mar 2019|2019|2024-01-01", TZ);
  }
  assert.equal(showDate(""), "No date");
});
