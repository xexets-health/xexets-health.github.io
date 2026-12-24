// Notes from elsewhere as records: dates, types, batches and undo. Invented notes.
import test from "node:test";
import assert from "node:assert/strict";
import { emptyRecords } from "../js/records.js";
import { entryById, editable, saveEntry, items } from "../js/entries.js";
import { dayOf, kindOfTitle, keyOf, addNote, imported, batches, undoImport } from "../js/importing.js";
import { oneNote } from "../js/onenote.js";

const now = new Date("2026-12-24T12:00:00Z");
test("the date in the title counts, else the day the note was written", () => {
  for (const [t, want] of [["Visita 12/11/2025", "2025-11-12"], ["Esami 3.2.24", "2024-02-03"], ["2024-03-02 blood test", "2024-03-02"], ["Visita del 5 marzo 2023", "2023-03-05"], ["MRI March 2022", "2022-03"], ["Esami 2019", "2019"], ["Esami 2021", "2021-06-07"], ["Knee pain", "2021-06-07"], ["Visita 40/13/2020 ", "2020"], ["Richiamo 12/11/2030", "2021-06-07"], ["12/11/2025 e 13/11/2025", "2021-06-07"], ["Tel 0432 201912", "2021-06-07"]]) assert.equal(dayOf(t, "2021-06-07T10:00:00Z", now), want, t);
});
test("the type comes from the title only", () => {
  for (const [t, want] of [["Esami del sangue marzo", "lab"], ["Blood test", "lab"], ["Emocromo", "lab"], ["Risonanza ginocchio", "scan"], ["Visita ortopedica", "visit"], ["Vaccino tetano", "vaccination"], ["Knee pain", "note"], ["", "note"]]) assert.equal(kindOfTitle(t), want, t);
});
const note = (key, more = {}) => ({ key, batch: "b1", source: "OneNote", title: "Visita 12/11/2025", created: "2025-11-20T10:00:00Z", text: "Testo inventato", files: [], labels: ["Ortopedia"], ...more });
test("a note becomes one record, and is never imported twice", async () => {
  const r = emptyRecords(), key = await keyOf("0-abc!1-2"); assert.match(key, /^[0-9a-f]{32}$/);
  addNote(r, note(key), now); const [m] = items(r, "entry"); assert.deepEqual([m.title, m.date, m.kind, m.labels, m.text], ["Visita 12/11/2025", "2025-11-12", "visit", ["Ortopedia"], "Testo inventato"]);
  addNote(r, note(key, { text: "again" }), now); assert.equal(items(r, "entry").length, 1); assert.equal(entryById(r, m.id).text, "Testo inventato"); assert.equal(imported(r, key), true);
  addNote(r, note("k2", { title: "", labels: ["x".repeat(60)] }), now); assert.equal(items(r, "entry").length, 2);
});
test("undo takes back a batch, but not what was changed since; undone notes can come again", () => {
  const r = emptyRecords(); for (const k of ["a", "b", "c"]) addNote(r, note(k), now); addNote(r, note("d", { batch: "b2" }), now);
  const [one] = batches(r).filter((b) => b.id === "b1"); assert.equal(one.entries.length, 3); assert.equal(batches(r).length, 2);
  const id = one.entries[0], e = editable(r, id); for (const from = Date.now(); Date.now() < from + 2;); saveEntry(r, { ...e, text: "mine now" }, e.seen);
  assert.deepEqual(undoImport(r, "b1"), { removed: 2, kept: 1 }); assert.equal(entryById(r, id).text, "mine now"); assert.equal(items(r, "entry").length, 2); assert.deepEqual(batches(r).map((b) => b.id), ["b2"]);
  const gone = ["a", "b", "c"].filter((k) => !imported(r, k)); assert.equal(gone.length, 2); addNote(r, note(gone[0], { batch: "b3" }), now); assert.equal(items(r, "entry").length, 3);
});

const G = "https://graph.microsoft.com/v1.0", reply = (status, body, head = {}) => ({ ok: status < 300, status, headers: { get: (n) => head[n.toLowerCase()] ?? null }, json: async () => body, text: async () => body, arrayBuffer: async () => new Uint8Array(body).buffer });
test("every page of every section, also in nested groups, however many answers it takes", async () => {
  const say = { "/me/onenote/notebooks?$top=100&$select=id,displayName": { value: [{ id: "n1", displayName: "Salute" }] }, "/me/onenote/notebooks/n1/sections?$top=100&$select=id,displayName": { value: [{ id: "s1", displayName: "Esami" }] }, "/me/onenote/notebooks/n1/sectionGroups?$top=100&$select=id,displayName": { value: [{ id: "g1", displayName: "Vecchi" }] },
    "/me/onenote/sectionGroups/g1/sections?$top=100&$select=id,displayName": { value: [{ id: "s2", displayName: "2019" }] }, "/me/onenote/sectionGroups/g1/sectionGroups?$top=100&$select=id,displayName": { value: [{ id: "g2", displayName: "Più vecchi" }] }, "/me/onenote/sectionGroups/g2/sections?$top=100&$select=id,displayName": { value: [{ id: "s3", displayName: "2009" }] }, "/me/onenote/sectionGroups/g2/sectionGroups?$top=100&$select=id,displayName": { value: [] },
    "/me/onenote/sections/s1/pages?$top=100&$select=id,title,createdDateTime": { value: [{ id: "p1", title: "Uno", createdDateTime: "2020-01-01T00:00:00Z" }], "@odata.nextLink": `${G}/next?x=1` }, "/next?x=1": { value: [{ id: "p2", title: null, createdDateTime: "2020-01-02T00:00:00Z" }] } };
  let busy = 2; const waits = [], n = oneNote({ fetch: async (_, o) => { const path = decodeURIComponent(o.headers["X-Path"]); if (busy-- > 0) return reply(429, {}, { "retry-after": "40" }); assert.ok(say[path], path); return reply(200, say[path]); }, wait: async (s) => { waits.push(s); } });
  assert.deepEqual(await n.notebooks(), [{ id: "n1", name: "Salute" }]);
  assert.deepEqual(await n.sections("n1"), [{ id: "s1", name: "Esami" }, { id: "s2", name: "2019", group: "Vecchi" }, { id: "s3", name: "2009", group: "Vecchi / Più vecchi" }]);
  assert.deepEqual(waits, [40, 40]); assert.deepEqual((await n.pages("s1")).map((p) => [p.id, p.title]), [["p1", "Uno"], ["p2", ""]]);
});
test("a lost sign-in, no connection and a missing page are told apart", async () => {
  for (const [status, code] of [[401, "signin"], [403, "signin"], [502, "offline"], [404, "missing"]]) await assert.rejects(oneNote({ fetch: async () => reply(status, {}), wait: async () => {} }).notebooks(), { code });
});
