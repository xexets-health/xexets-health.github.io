// The readable copy: ZIPs that ordinary tools can open, with everything in them or a list of what isn't.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keeper } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { putItem } from "../js/records.js";
import { saveEntry, saveHealth } from "../js/entries.js";
import { addWaiting } from "../js/waiting.js";
import { zipParts } from "../js/zip.js";
import { exportAll, csvCell } from "../js/export.js";
import { FakeDrive } from "./fake-drive.mjs";
import { samplePdf, samplePhoto } from "./demo.mjs";

const PW = "copper-lantern-orbit-0", enc = (s) => new TextEncoder().encode(s);
async function* list(...files) { for (const [name, bytes] of files) yield { name, bytes }; }
/** Unpacks all parts into one new folder with the Mac's own tools, and reads the files back. */
async function unpack(t, parts) {
  const dir = mkdtempSync(join(tmpdir(), "export-")); t.after(() => rmSync(dir, { recursive: true }));
  const names = [];
  for (const [i, p] of parts.entries()) {
    const zip = join(dir, `${i}.zip`); writeFileSync(zip, new Uint8Array(await p.arrayBuffer()));
    const check = spawnSync("unzip", ["-tq", zip], { encoding: "utf8" }); assert.equal(check.status, 0, check.stdout + check.stderr);
    const py = spawnSync("python3", ["-I", "-c", "import sys,zipfile,json; z=zipfile.ZipFile(sys.argv[1]); z.extractall(sys.argv[2]); print(json.dumps(z.namelist()))", zip, dir], { encoding: "utf8" }); assert.equal(py.status, 0, py.stderr);
    names.push(JSON.parse(py.stdout));
  }
  return { names, read: (n) => readFileSync(join(dir, n)), text: (n) => readFileSync(join(dir, n), "utf8") };
}
const open = new Set(); test.after(async () => { for (const k of open) await k.lock(); });
async function filled() {
  const drive = new FakeDrive(Date.now), k = new Keeper({ drive, local: memoryLocal() }); open.add(k);
  await k.start(); await k.prepare(PW); await k.finishSetup();
  const a = await k.attach({ name: "Referto perché.pdf", bytes: samplePdf("one") }), b = await k.attach({ name: "referto PERCHÉ.pdf", bytes: samplePdf("two") }), c = await k.attach({ name: "../../Foto: ginocchio.png", bytes: samplePhoto() }), w = await k.attach({ name: "In attesa.pdf", bytes: samplePdf("three") });
  await k.save((r) => {
    saveEntry(r, { id: "e1", kind: "lab", date: "12/11/2026", dateIs: "sample", title: "", labels: ["Annual, check"], place: "Lab <b>A</b>", person: "", text: "", files: [a, b], results: [{ id: "x1", name: "TSH", raw: "1,82", unit: "mUI/L", range: "0,27 - 4,20", note: "=HYPERLINK(\"http://x\")" }, { id: "x2", name: "=1+1", own: true, raw: "-2,1", unit: "", range: "", note: "" }] });
    saveEntry(r, { id: "e2", kind: "note", date: "", dateIs: "", title: "Ginocchio", labels: [], place: "", person: "", text: "Line one\nline <script>alert(1)</script>", files: [c], results: [] });
    saveHealth(r, { type: "allergy", id: "h1", name: "Penicillin", reaction: "rash", text: "" }); addWaiting(r, [w], { id: "w1" });
    putItem(r, { type: "note", id: "gone", text: "Deleted text" }); r.items.gone = { ...r.items.gone, deleted: true };
  });
  return { drive, k, a, b, c, w };
}

test("a ZIP opens with ordinary tools, with accents in names and exact contents", async (t) => {
  const big = new Uint8Array(300000).map((_, i) => i * 7), z = await unpack(t, await zipParts(list(["perché/Così.txt", enc("però")], ["empty.txt", new Uint8Array()], ["big.bin", big.slice()]), { limit: 1e6 }));
  assert.deepEqual(z.names, [["perché/Così.txt", "empty.txt", "big.bin"]]); assert.equal(z.text("perché/Così.txt"), "però"); assert.deepEqual(new Uint8Array(z.read("big.bin")), big);
});
test("above the limit it becomes several ZIPs, each complete in itself", async (t) => {
  const f = (n) => [`${n}.bin`, new Uint8Array(400).fill(n)], z = await unpack(t, await zipParts(list(f(1), f(2), f(3), f(4), f(5)), { limit: 1000 }));
  assert.equal(z.names.length, 3); assert.deepEqual(z.names.flat(), ["1.bin", "2.bin", "3.bin", "4.bin", "5.bin"]); assert.equal(z.read("5.bin")[0], 5);
});
test("everything is in the export: originals, table, data and a page to read", async (t) => {
  const { k } = await filled(), out = await exportAll(k, {}), z = await unpack(t, out.parts), names = z.names.flat();
  assert.deepEqual(out.failed, []); assert.equal(out.files, 4);
  assert.deepEqual(names.filter((n) => !n.startsWith("originals/")).sort(), ["index.html", "records.json", "results.csv"]);
  const originals = names.filter((n) => n.startsWith("originals/")); assert.equal(originals.length, 4); assert.equal(new Set(originals.map((n) => n.toLowerCase())).size, 4); assert.ok(originals.every((n) => !/\.\.|:/.test(n) && n.split("/").length === 2), originals.join());
  assert.deepEqual(originals.map((n) => z.read(n).length).sort(), [samplePdf("one").length, samplePdf("two").length, samplePhoto().length, samplePdf("three").length].sort());
  const page = z.text("index.html"); assert.ok(!page.includes("<script") && !page.includes("<b>A")); for (const x of ["Penicillin", "TSH", "1,82", "Ginocchio", "12 Nov 2026", "date added", "not checked"]) assert.ok(page.includes(x), x);
  for (const m of page.matchAll(/href="([^"#]+)"/g)) assert.ok(names.includes(decodeURIComponent(m[1])), m[1]);
  const data = JSON.parse(z.text("records.json")); assert.equal(data.items.filter((i) => i.type === "entry").length, 2); assert.ok(!z.text("records.json").includes("Deleted text")); assert.equal(Object.keys(data.files).length, 4);
});
test("the table opens in a spreadsheet and nothing in it can run as a formula", async (t) => {
  const { k } = await filled(), z = await unpack(t, (await exportAll(k, {})).parts), csv = z.text("results.csv"), lines = csv.trim().split("\r\n");
  assert.equal(csv.codePointAt(0), 0xfeff); assert.equal(lines.length, 3); assert.match(lines[1], /2026-11-12/); assert.match(lines[1], /"1,82"/); assert.match(lines[1], /"'=HYPERLINK\(""http/); assert.match(lines[2], /"'=1\+1"/); assert.match(lines[2], /"-2,1"/);
  assert.deepEqual(["@x", "+cmd", "\tx", "-x", "+", " =1", "-2,1", "+3"].map(csvCell), ['"\'@x"', '"\'+cmd"', '"\'\tx"', '"\'-x"', '"\'+"', '"\' =1"', '"-2,1"', '"+3"']);
});
test("a damaged and a missing original are listed, and the export says it isn't complete", async (t) => {
  const { k, drive, a, c } = await filled(); drive.files.get(`files/${a.id}.bin`).bytes[60] ^= 1; drive.files.delete(`files/${c.id}.bin`);
  const out = await exportAll(k, {}), z = await unpack(t, out.parts), page = z.text("index.html"); assert.equal(out.failed.length, 2); assert.equal(out.files, 2); assert.match(page, /not complete/i); assert.ok(page.includes("Referto perché.pdf")); assert.equal(JSON.parse(z.text("records.json")).missing.length, 2);
});
test("without a connection, or once locked or cancelled, there is no export at all", async () => {
  const { k, drive } = await filled(); drive.offline = true; await assert.rejects(exportAll(k, {}), /OneDrive/); drive.offline = false;
  let n = 0; await assert.rejects(exportAll(k, { alive: () => ++n < 3 }), { name: "StopError" });
  await assert.rejects(exportAll(k, { onProgress: () => { k.lock(); } }), (e) => e.name === "StopError" || e.code === "locked");
});
test("a long name with an emoji where it is cut doesn't stop the export", async (t) => {
  const { k } = await filled(), x = await k.attach({ name: `${"a".repeat(99)}😀 fine.pdf`, bytes: samplePdf("four") }); await k.save((r) => { addWaiting(r, [x], { id: "w9" }); });
  const out = await exportAll(k, {}); assert.equal(out.files, 5); await unpack(t, out.parts);
});
test("the password is asked again: a wrong one is refused", async () => {
  const { k } = await filled(); await assert.rejects(k.confirmPassword("wrong-password-here-9"), { code: "auth" }); await k.confirmPassword(PW);
});
