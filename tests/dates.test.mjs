// Every record has two dates: when it was added, and the date it belongs to. The second is what everything sorts by.
import test from "node:test";
import assert from "node:assert/strict";
import { emptyRecords, putItem } from "../js/records.js";
import * as E from "../js/entries.js";
import { timeline, overview } from "../js/views.js";

const entry = (id, date, more = {}) => ({ id, kind: "letter", date, title: id, labels: [], place: "", person: "", text: "x", files: [], results: [], ...more });
const backdate = (r, id, created) => putItem(r, { ...r.items[id], created });

test("without a date, a record takes the day it was added, and says so", () => {
  const r = emptyRecords(); E.saveEntry(r, entry("a", "  "));
  assert.equal(r.items.a.date, E.localDay(r.items.a.created)); assert.equal(r.items.a.dateIs, "added"); assert.equal(E.dateText(r.items.a), `${E.dateText({ date: r.items.a.date })} (date added)`);
});
test("the timeline goes by the date a record belongs to, not by when it was added", () => {
  const r = emptyRecords(); for (const [id, d] of [["new", "1/12/2025"], ["old", "3/2/2009"], ["none", ""], ["middle", "5/2018"]]) E.saveEntry(r, entry(id, d));
  assert.deepEqual(timeline(r).flatMap((y) => y.entries.map((e) => e.entry.id)), ["none", "new", "middle", "old"]);
});
test("editing later keeps the day it was added; a date typed later replaces it, and can be taken away again", () => {
  const r = emptyRecords(); E.saveEntry(r, entry("a", "")); backdate(r, "a", "2020-03-04T12:00:00.000Z");
  let d = E.editable(r, "a"); assert.equal(d.date, ""); E.saveEntry(r, { ...d, text: "y" }, d.seen); assert.deepEqual([r.items.a.date, r.items.a.dateIs, r.items.a.created], ["2020-03-04", "added", "2020-03-04T12:00:00.000Z"]);
  d = E.editable(r, "a"); E.saveEntry(r, { ...d, date: "7/6/2011" }, d.seen); assert.deepEqual([r.items.a.date, r.items.a.dateIs, r.items.a.created], ["2011-06-07", "", "2020-03-04T12:00:00.000Z"]);
  d = E.editable(r, "a"); assert.equal(d.date, "7 Jun 2011"); E.saveEntry(r, { ...d, date: "" }, d.seen); assert.equal(r.items.a.date, "2020-03-04");
});
test("results without a date are marked as such where the latest values are shown", () => {
  const r = emptyRecords(), row = (id, raw) => ({ id, name: "TSH", raw, unit: "mIU/L", range: "", note: "" });
  E.saveEntry(r, entry("a", "", { kind: "lab", dateIs: "report", results: [row("x", "2")] })); E.saveEntry(r, entry("b", "3/2/2024", { kind: "lab", dateIs: "report", results: [row("y", "3")] }));
  const latest = overview(r).groups.flatMap((g) => g.tests)[0].latest; assert.equal(latest.raw, "2"); assert.equal(latest.dateIs, "added"); assert.equal(r.items.b.dateIs, "report");
});
test("a date that can't be read is still refused, never replaced", () => { assert.throws(() => E.saveEntry(emptyRecords(), entry("a", "soon")), /day\/month\/year/); });
