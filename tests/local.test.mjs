import test from "node:test";
import assert from "node:assert/strict";
import { memoryLocal, drafts } from "../js/local.js";
import { RecordStore, putItem, setUpVault } from "../js/records.js";
import { createVault } from "../js/vault.js";
import { VaultError } from "../js/crypto.js";
import { FakeDrive } from "./fake-drive.mjs";

const master = new Uint8Array(32).fill(7);

test("drafts round trip, encrypted", async () => {
  const l = memoryLocal(), d = drafts(l, master);
  await d.save("note", { text: "invented perché" });
  assert.deepEqual(await d.load("note"), { text: "invented perché" });
  assert.ok(l.values().every((v) => v instanceof Uint8Array && !Buffer.from(v).includes("invented")));
  await d.remove("note");
  assert.equal(await d.load("note"), null);
});

test("a draft can't be opened under another name or key", async () => {
  const l = memoryLocal(), d = drafts(l, master);
  await d.save("a", { x: 1 });
  await l.set("draft:b", await l.get("draft:a"));
  await assert.rejects(d.load("b"), VaultError);
  await assert.rejects(drafts(l, new Uint8Array(32).fill(8)).load("a"), VaultError);
});

test("clear leaves nothing", async () => {
  const l = memoryLocal(); await l.set("x", 1); await l.clear();
  assert.equal(await l.get("x"), undefined); assert.equal(l.values().length, 0);
});

test("a device copy this key can't open is kept and reported, not overwritten", async () => {
  const [one, two] = await Promise.all([createVault({ password: "copper-lantern-orbit" }), createVault({ password: "velvet-harbour-kiosk" })]);
  const l = memoryLocal(), d1 = new FakeDrive(), d2 = new FakeDrive();
  await setUpVault({ drive: d1, ...one }); await setUpVault({ drive: d2, ...two });
  const a = new RecordStore({ drive: d1, local: l, master: one.master, vaultId: one.vault.vaultId }); await a.load();
  d1.offline = true; await a.save((r) => { putItem(r, { type: "note", text: "unsent" }); });
  const blob = await l.get("device"), b = new RecordStore({ drive: d2, local: l, master: two.master, vaultId: two.vault.vaultId });
  await b.load();
  assert.equal(b.strandedCopy, true);
  assert.deepEqual(await l.get("stranded"), blob);
});
