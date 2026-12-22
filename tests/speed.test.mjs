// Measures time, so it has to run with nothing beside it.
import test from "node:test";
import assert from "node:assert/strict";
import * as V from "../js/views.js";
import { saveEntry, saveHealth, pin, KINDS } from "../js/entries.js";
import { emptyRecords, putItem, deleteItem } from "../js/records.js";

const now = new Date(2026, 11, 22, 12); let n = 0;
const add = (r, date, results = [], more = {}) => { const id = `e${++n}`; saveEntry(r, { id, kind: "lab", date, title: "", labels: [], place: "", person: "", text: "", results: results.map(([name, raw, unit = "", range = "", x = {}], i) => ({ id: `${id}r${i}`, name, raw, unit, range, note: "", ...x })), ...more }, {}, { now }); return id; };
const glu = (raw, unit, range) => ["Glicemia", raw, unit, range];

test("10,000 results are quick", () => {
  const r = emptyRecords(), names = ["TSH", "Emoglobina", "Glicemia", "ALT", "AST", "Ferritina", "VES", "Sodio", "Potassio", "Piastrine"];
  for (let i = 0; i < 400; i++) { const id = `x${i}`; putItem(r, { type: "entry", id, kind: "lab", date: `${2000 + (i % 26)}-01-0${1 + (i % 9)}`, title: "t", labels: [], files: [] }); for (let j = 0; j < 25; j++) putItem(r, { type: "result", id: `${id}-${j}`, entry: id, order: j, test: ["tsh", "haemoglobin", "glucose", "alt", "ast", "ferritin", "esr", "sodium", "potassium", "platelets"][j % 10], name: names[j % 10], raw: "14,2", unit: "", range: "10-20", note: "" }); }
  V.overview(r, now); const time = (f) => Math.min(...[1, 2, 3].map(() => { const s = performance.now(); f(); return performance.now() - s; }));
  const t = [time(() => V.overview(structuredClone(r), now)), time(() => V.search(r, "emoglobina")), time(() => V.timeline(r, {}))]; assert.ok(t.every((x) => x < 250), t.join());
});
