import test from "node:test";
import assert from "node:assert/strict";
import { createPasskey, getPrf, PasskeyError } from "../js/passkey.js";

const SECRET = new Uint8Array(32).fill(5), ID = new Uint8Array([1, 2, 3]);
// A stand-in for navigator.credentials: hands back what the browser would, and records what it was asked.
function browser({ onCreate, onGet }) {
  const seen = {};
  const reply = (prf) => ({ rawId: ID.buffer, getClientExtensionResults: () => (prf ? { prf: { enabled: true, results: { first: prf.buffer } } } : {}) });
  const act = (what, name) => async (o) => { seen[name] = o.publicKey; if (what instanceof Error) throw what; return reply(what); };
  return { seen, create: act(onCreate, "create"), get: act(onGet, "get") };
}
const named = (name) => Object.assign(new Error("invented"), { name });
const fails = (p, code) => assert.rejects(p, (e) => e instanceof PasskeyError && e.code === code);

test("returns 32-byte secret", async () => {
  const r = await createPasskey(browser({ onCreate: SECRET }));
  assert.deepEqual(r, { credentialId: ID, prf: SECRET });
  assert.deepEqual(await getPrf(ID, browser({ onGet: SECRET })), SECRET);
});

test("falls back to get after create", async () => {
  const b = browser({ onCreate: null, onGet: SECRET });
  assert.deepEqual((await createPasskey(b)).prf, SECRET);
  assert.deepEqual(new Uint8Array(b.seen.get.allowCredentials[0].id), ID);
});

test("cancelled", async () => {
  await fails(createPasskey(browser({ onCreate: named("NotAllowedError") })), "cancelled");
  await fails(getPrf(ID, browser({ onGet: named("NotAllowedError") })), "cancelled");
});

test("no PRF", async () => {
  await fails(createPasskey(browser({ onCreate: null, onGet: null })), "no-prf");
  await fails(getPrf(ID, browser({ onGet: new Uint8Array(8) })), "no-prf");
});

test("unavailable", async () => {
  await fails(createPasskey(null), "unavailable");
  await fails(createPasskey(browser({ onCreate: named("NotSupportedError") })), "unavailable");
});

test("requires verification", async () => {
  const b = browser({ onCreate: null, onGet: SECRET });
  await createPasskey(b);
  assert.equal(b.seen.create.authenticatorSelection.userVerification, "required");
  assert.equal(b.seen.create.authenticatorSelection.residentKey, "required");
  assert.equal(b.seen.create.authenticatorSelection.authenticatorAttachment, "platform");
  assert.equal(b.seen.get.userVerification, "required");
});

test("asks for the same secret when creating and unlocking", async () => {
  const b = browser({ onCreate: null, onGet: SECRET });
  await createPasskey(b);
  const asked = (o) => new TextDecoder().decode(o.extensions.prf.eval.first);
  assert.equal(asked(b.seen.create), "health-records/prf/v1");
  assert.equal(asked(b.seen.get), "health-records/prf/v1");
});

test("cancelling the second prompt gives back the new passkey, so it can be finished without making another", async () => {
  assert.deepEqual(await createPasskey(browser({ onCreate: null, onGet: named("NotAllowedError") })), { credentialId: ID, prf: null });
});

test("a passkey belongs to this app's address", async () => {
  globalThis.location = { hostname: "app.example" };
  try {
    const b = browser({ onCreate: null, onGet: SECRET }); await createPasskey(b);
    assert.deepEqual([b.seen.create.rp.id, b.seen.get.rpId], ["app.example", "app.example"]);
  } finally { delete globalThis.location; }
});
