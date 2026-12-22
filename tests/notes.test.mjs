import test from "node:test";
import assert from "node:assert/strict";
import { saveNote, deleteNote, listNotes, sameGroup } from "../js/notes.js";
import { emptyRecords, putItem } from "../js/records.js";

const at = (n) => new Date(n * 1000).toISOString();
const start = () => { const r = emptyRecords(); return { r, a: { ...putItem(r, { type: "note", text: "A" }, at(1)) } }; };

test("new note and edit", () => {
  const { r, a } = start(); saveNote(r, { text: "B" }); saveNote(r, { ...a, text: "A2" });
  assert.deepEqual(listNotes(r).map((n) => n.text).sort(), ["A2", "B"]);
});
test("a note changed elsewhere while being edited: both versions kept", () => {
  const { r, a } = start(); putItem(r, { ...a, text: "from the iPhone" }, at(2)); saveNote(r, { ...a, text: "mine" });
  const l = listNotes(r); assert.deepEqual(l.map((n) => n.text).sort(), ["from the iPhone", "mine"]); assert.equal(l.find((n) => n.text === "mine").conflictOf, a.id);
});
test("a note deleted elsewhere while being edited comes back with the edit", () => {
  const { r, a } = start(); deleteNote(r, a); saveNote(r, { ...a, text: "A2" });
  assert.deepEqual(listNotes(r).map((n) => n.text), ["A2"]); assert.equal(r.items[a.id].deleted, undefined);
});
test("deleting a note that changed elsewhere is refused", () => {
  const { r, a } = start(); putItem(r, { ...a, text: "newer" }, at(2)); assert.throws(() => deleteNote(r, a), /changed/);
});
test("newest first", () => {
  const { r } = start(); putItem(r, { type: "note", text: "B" }, at(9)); assert.deepEqual(listNotes(r).map((n) => n.text), ["B", "A"]);
});
test("typing back part of the recovery code allows look-alikes", () => {
  assert.ok(sameGroup(" 01ab ", "01AB")); assert.ok(sameGroup("oIaB", "01AB")); assert.ok(!sameGroup("01AC", "01AB")); assert.ok(!sameGroup("", "01AB"));
});

test("saving the same new note twice doesn't make two", () => {
  const { r } = start(); saveNote(r, { id: "n1", text: "B" }); saveNote(r, { id: "n1", text: "B" });
  assert.equal(listNotes(r).filter((n) => n.text === "B").length, 1);
});
