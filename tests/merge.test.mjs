import test from "node:test";
import assert from "node:assert/strict";
import { mergeRecords, emptyRecords, putItem, deleteItem } from "../js/records.js";

const at = (n) => new Date(n * 1000).toISOString();
const doc = (...items) => ({ ...emptyRecords(), items: Object.fromEntries(items.map((i) => [i.id, i])) });
const note = (id, text, n = 1) => ({ id, type: "note", created: at(1), changed: at(n), text });
const gone = (id, n = 2) => ({ id, deleted: true, changed: at(n) });
const texts = (r) => Object.values(r.items).filter((i) => !i.deleted).map((i) => i.text).sort();

test("separate additions are both kept", () => {
  const { records, conflicts } = mergeRecords(doc(), doc(note("a", "A")), doc(note("b", "B")));
  assert.deepEqual(texts(records), ["A", "B"]); assert.deepEqual(conflicts, []);
});

test("edits to different items", () => {
  const base = doc(note("a", "A"), note("b", "B"));
  const { records, conflicts } = mergeRecords(base, doc(note("a", "A2", 2), note("b", "B")), doc(note("a", "A"), note("b", "B2", 2)));
  assert.deepEqual(texts(records), ["A2", "B2"]); assert.deepEqual(conflicts, []);
});

test("same item edited in both places: both versions kept", () => {
  const { records, conflicts } = mergeRecords(doc(note("a", "A")), doc(note("a", "mine", 2)), doc(note("a", "theirs", 3)));
  assert.equal(records.items.a.text, "theirs");
  assert.equal(conflicts.length, 1);
  const copy = records.items[conflicts[0]];
  assert.deepEqual([copy.text, copy.conflictOf, copy.id], ["mine", "a", conflicts[0]]);
  assert.match(copy.id, /^[0-9a-f]{32}$/);
});

test("the same edit made in both places isn't a conflict", () => {
  const { records, conflicts } = mergeRecords(doc(note("a", "A")), doc(note("a", "same", 2)), doc({ text: "same", ...note("a", "same", 2) }));
  assert.deepEqual([texts(records), conflicts], [["same"], []]);
});

test("an edit beats a deletion, both ways round", () => {
  const base = doc(note("a", "A")), edited = doc(note("a", "edited", 2)), removed = doc(gone("a", 3));
  assert.deepEqual(texts(mergeRecords(base, edited, removed).records), ["edited"]);
  assert.deepEqual(texts(mergeRecords(base, removed, edited).records), ["edited"]);
});

test("a deletion doesn't come back", () => {
  const base = doc(note("a", "A"));
  assert.deepEqual(texts(mergeRecords(base, doc(gone("a")), base).records), []);
  assert.deepEqual(texts(mergeRecords(base, base, doc(gone("a"))).records), []);
});

test("repeating a merge changes nothing more", () => {
  const base = doc(note("a", "A")), mine = doc(note("a", "mine", 2)), theirs = doc(note("a", "theirs", 3));
  const once = mergeRecords(base, mine, theirs);
  const again = mergeRecords(base, mine, once.records);
  assert.deepEqual(again.records, once.records);
  assert.deepEqual(again.conflicts, once.conflicts);
});

test("fields this version doesn't know are kept", () => {
  const theirs = { ...doc(note("b", "B")), future: 1 };
  const { records } = mergeRecords(doc(), doc({ ...note("a", "A"), extra: [1] }), theirs);
  assert.equal(records.future, 1); assert.deepEqual(records.items.a.extra, [1]);
});

test("inputs aren't changed", () => {
  const a = doc(note("a", "A")), b = doc(note("a", "x", 2)), c = doc(note("a", "y", 3)), before = JSON.stringify([a, b, c]);
  mergeRecords(a, b, c); assert.equal(JSON.stringify([a, b, c]), before);
});

test("putItem and deleteItem stamp times and leave a marker", () => {
  const r = emptyRecords(), item = putItem(r, { type: "note", text: "A" }, at(5));
  assert.match(item.id, /^[0-9a-f]{32}$/);
  assert.deepEqual([item.created, item.changed], [at(5), at(5)]);
  const edited = putItem(r, { ...item, text: "B" }, at(6));
  assert.deepEqual([edited.created, edited.changed, Object.keys(r.items).length], [at(5), at(6), 1]);
  deleteItem(r, item.id, at(7));
  assert.deepEqual(r.items[item.id], { id: item.id, deleted: true, changed: at(7) });
});
