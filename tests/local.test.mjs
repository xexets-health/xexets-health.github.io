import test from "node:test";
import assert from "node:assert/strict";
import { memoryLocal, drafts } from "../js/local.js";
import { VaultError } from "../js/crypto.js";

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
