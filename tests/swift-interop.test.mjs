import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { open } from "../js/crypto.js";

const vault = (...a) => spawnSync("swift", ["run", "--package-path", "mac", "vault-check", ...a], { encoding: "utf8" });
const unhex = (s) => new Uint8Array(Buffer.from(s, "hex"));

test("Mac passes the shared vectors", () => {
  const r = vault("tests/vectors.json");
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("web app opens a file sealed on the Mac", async () => {
  const r = vault("--seal", "tests/vectors.json");
  assert.equal(r.status, 0, r.stderr);
  const { seal: v } = JSON.parse(readFileSync("tests/vectors.json"));
  const back = await open(unhex(v.master), v.type, v.id, unhex(r.stdout.trim()));
  assert.equal(Buffer.from(back).toString("hex"), v.bytes);
});
