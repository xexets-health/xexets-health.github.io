// A record written by a local model and pasted in. Everything here is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { PROMPT, readPasted, notInText, bloodTest } from "../js/pasted.js";
import { matchTest } from "../js/catalogue.js";

const NOW = new Date(2026, 11, 25), get = (t) => readPasted(t, NOW);
const GOOD = `Type: Blood test
Title: Annual check
Date: 12/11/2026
Place: Laboratorio Aurora
Doctor: Dr Inventato

Results:
Ferritin | 188 | ng/mL | 30 - 400
C-reactive protein | <0,1 | mg/dL | < 0,5
Glucose | 104 * | mg/dL | 70 - 100

Text:
Fasting sample.

Repeat in 6 months: yes.`;

test("the form as asked for", () => {
  const r = get(GOOD);
  assert.deepEqual(r.fields, { kind: "lab", title: "Annual check", date: "12/11/2026", place: "Laboratorio Aurora", person: "Dr Inventato", text: "Fasting sample.\n\nRepeat in 6 months: yes." });
  assert.deepEqual(r.rows, [{ name: "Ferritin", raw: "188", unit: "ng/mL", range: "30 - 400" }, { name: "C-reactive protein", raw: "<0,1", unit: "mg/dL", range: "< 0,5" }, { name: "Glucose", raw: "104 *", unit: "mg/dL", range: "70 - 100" }]); assert.deepEqual(r.odd, []);
});
test("the ways models dress it up", () => {
  const table = "<think>The value | could be | 99 | here\nType: Letter</think>Here is the record:\n\n```text\n**Type:** Scan report\n- **Date:** 2026-09-08\n### Results:\n| Test | Value | Unit | Range |\n|---|:---:|---|---|\n| **T-score, lumbar spine L1-L4** | − 1,7 | - | n/a |\n| Bone density, lumbar spine L1-L4 | 0,969 | g/cm² |  |\n\n**Text:**\nOsteopenia.\n```";
  const r = get(table); assert.equal(r.fields.kind, "scan"); assert.equal(r.fields.date, "2026-09-08"); assert.equal(r.fields.text, "Osteopenia."); assert.deepEqual(r.odd, []);
  assert.deepEqual(r.rows, [{ name: "T-score, lumbar spine L1-L4", raw: "-1,7", unit: "", range: "" }, { name: "Bone density, lumbar spine L1-L4", raw: "0,969", unit: "g/cm²", range: "" }]);
  assert.equal(get("Tipo: Esame del sangue\nData: 3/2/2024\nRisultati:\n* TSH | 1,82 | mUI/L | 0,27 - 4,20").rows[0].name, "TSH"); assert.equal(get("Tipo: Esame del sangue\nTitolo: x").fields.kind, "lab");
  assert.equal(get("Results:\r\nTSH | 1.8\r\n").rows[0].raw, "1.8"); assert.equal(get("Results:\nTSH \\| x | 1").rows.length, 1);
});
test("what can't be understood is said, not dropped", () => {
  const r = get("Type: Horoscope\nDate: 31/02/2026\nResults:\nTSH 1.8 mIU/L\nFerritin | 88 | ng/mL | 30 | 400\nIron | ? | µg/dL |\nText:\nok");
  assert.equal(r.fields.kind, "lab", "it has results"); assert.equal(r.fields.date, ""); assert.deepEqual(r.odd, ["Type: Horoscope", "Date: 31/02/2026", "TSH 1.8 mIU/L", "Ferritin | 88 | ng/mL | 30 | 400"]);
  assert.deepEqual(r.rows, [{ name: "Iron", raw: "", unit: "µg/dL", range: "" }]);
  assert.equal(get("Title: Only words\nText:\nhello").fields.kind, "note"); assert.deepEqual(get("Date: 1/1/2030\nText: a").odd, ["Date: 1/1/2030"]);
  for (const t of ["", "   ", "I'm sorry, I can't read this picture.", "Type:\nDate:\nResults:\nText:"]) assert.throws(() => get(t), /isn't a record/, t);
  assert.throws(() => get(PROMPT), /prompt/);
});
test("an answer that was cut off is noticed", () => {
  assert.equal(get(`${GOOD}\nEnd`).cut, false); assert.equal(get(`${GOOD}\nEnd`).fields.text.endsWith("yes."), true); assert.equal(get(`${GOOD}\n\n**END**\n\`\`\``).cut, false);
  assert.equal(get(GOOD).cut, true); assert.equal(get("Results:\nTSH | 1,8 | mIU/L |\nEnd").cut, false); assert.equal(get("Results:\nTSH | 1,8 | mIU/L |\nFer").cut, true);
});
test("text keeps lines that look like labels or rows", () => { assert.equal(get("Title: a\nText:\nDate: tomorrow\na | b | c").fields.text, "Date: tomorrow\na | b | c"); });
test("values that aren't in the document", () => {
  const rows = [["A", "0.969"], ["B", "-1.7"], ["C", "<0,1"], ["D", "104 *"], ["E", "7"], ["F", "1,1"], ["G", "Negative"], ["H", ""], ["I", "1234"], ["J", "96"]].map(([name, raw]) => ({ name, raw }));
  assert.deepEqual(notInText(rows, "BMD 0,969 T - 1,7 PCR < 0,1 Glicemia 104* Z -1.1 Negativo Ferritina 1.234").map((x) => x.name), ["E", "F", "J"], "1,1 is only there with a minus; 96 is only part of a number");
  assert.deepEqual(notInText(rows, ""), [], "no text: nothing can be said");
});
test("glucose in a blood test is the one in blood, unless urine is mentioned", () => {
  const m = matchTest("Glucose", "mg/dL"), of = (kind, ...names) => bloodTest({ kind }, names.map((name) => ({ name, unit: "" })), m); assert.ok(m.options);
  assert.equal(of("lab", "Glucose", "TSH"), "glucose"); assert.equal(of("lab", "Glucose", "pH, urine"), undefined); assert.equal(of("note", "Glucose"), undefined); assert.equal(bloodTest({ kind: "lab" }, [], { test: null }), undefined);
  assert.equal(bloodTest({ kind: "lab" }, [], matchTest("Neutrophils")), undefined, "both are in blood");
});
