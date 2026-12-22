import test from "node:test";
import assert from "node:assert/strict";
import { OneDrive, ConflictError, DriveError, createSignIn, PIECE } from "../js/onedrive.js";

const GRAPH = "https://graph.microsoft.com", ROOT = "/v1.0/me/drive/special/approot", UP = "https://my.microsoftpersonalcontent.com/up";
const json = (status, body = {}, headers = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
// Answers requests with `handler` and records every one.
function drive(handler) {
  const calls = [], waits = [];
  const fetch = async (url, o = {}) => {
    const c = { url: String(url), method: o.method || "GET", headers: new Headers(o.headers), body: o.body };
    calls.push(c);
    return handler(c, calls.length);
  };
  return { calls, waits, od: new OneDrive({ getToken: async (o) => (o?.force ? "FRESH" : "TOKEN"), fetch, wait: async (ms) => { waits.push(ms); } }) };
}
const bytes = (n) => Uint8Array.from({ length: n }, (_, i) => i % 251);

test("missing file is null", async () => {
  assert.equal(await drive(() => json(404)).od.read("a.bin"), null);
});

test("reads bytes and version, without sending the token to the download link", async () => {
  const { od, calls } = drive((c) => c.url.startsWith(GRAPH)
    ? json(200, { eTag: "v1", "@microsoft.graph.downloadUrl": "https://my.microsoftpersonalcontent.com/down/x" }) : new Response(bytes(5)));
  assert.deepEqual(await od.read("files/a.bin"), { bytes: bytes(5), etag: "v1" });
  assert.equal(calls[0].headers.get("authorization"), "Bearer TOKEN");
  assert.equal(calls[1].headers.get("authorization"), null);
});

test("write sends the version it expects to replace", async () => {
  const { od, calls } = drive(() => json(200, { eTag: "v2" }));
  assert.equal(await od.write("a.bin", bytes(3), "v1"), "v2");
  assert.equal(calls[0].headers.get("if-match"), "v1");
  await od.write("new.bin", bytes(3));
  assert.match(calls[1].url, /conflictBehavior=fail/);
});

test("conflict", async () => {
  await assert.rejects(drive(() => json(412)).od.write("a.bin", bytes(1), "old"), ConflictError);
  await assert.rejects(drive(() => json(409)).od.write("a.bin", bytes(1)), ConflictError);
});

test("only the app folder", async () => {
  const { od, calls } = drive((c) => c.method === "DELETE" ? json(204) : c.method === "POST" ? json(200, { uploadUrl: UP })
    : json(200, { eTag: "v", "@microsoft.graph.downloadUrl": "https://my.microsoftpersonalcontent.com/down/x" }));
  await od.read("a.bin"); await od.write("a b.bin", bytes(1)); await od.uploadLarge("c.bin", bytes(1)).catch(() => {}); await od.remove("a.bin");
  for (const c of calls.filter((c) => c.url.startsWith(GRAPH))) assert.ok(new URL(c.url).pathname.startsWith(ROOT + ":/"), c.url);
});

test("refuses paths that climb out of the folder", async () => {
  const { od, calls } = drive(() => json(200));
  for (const p of ["../x", "a/../../x", "", "/", "a//b"]) await assert.rejects(od.read(p), /path/i, p);
  assert.equal(calls.length, 0);
});

// A pretend OneDrive with one upload session. `trouble(n)` may drop or answer the nth piece itself;
// `lose(n)` accepts the piece but loses the reply. Once complete, the session is gone (404).
function session(total, { trouble = () => null, lose = () => false, final = json(201, { eTag: "done" }) } = {}) {
  const got = new Uint8Array(total); let next = 0, puts = 0;
  const d = drive((c) => {
    if (c.method === "POST") return json(200, { uploadUrl: UP });
    if (c.url.startsWith(GRAPH)) return next === total ? json(200, { eTag: "done", "@microsoft.graph.downloadUrl": "https://my.microsoftpersonalcontent.com/down/x" }) : json(404);
    if (c.url.startsWith("https://my.microsoftpersonalcontent.com/down")) return new Response(got.slice());
    if (next === total) return json(404);
    if (c.method === "GET") return json(200, { nextExpectedRanges: [`${next}-`] });
    const t = trouble(++puts); if (t) return t;
    const [, from, to] = c.headers.get("content-range").match(/^bytes (\d+)-(\d+)\/\d+$/).map(Number);
    assert.equal(from, next, "no gap or repeat");
    got.set(new Uint8Array(c.body), from); next = to + 1;
    if (lose(puts)) throw new TypeError("network");
    return next === total ? final : json(202, { nextExpectedRanges: [`${next}-`] });
  });
  return { ...d, got };
}

test("large upload sends every piece in order", async () => {
  const total = PIECE * 2 + 10, s = session(total), seen = [];
  assert.equal(await s.od.uploadLarge("big.bin", bytes(total), (n) => seen.push(n)), "done");
  assert.ok(Buffer.from(s.got).equals(Buffer.from(bytes(total))));
  assert.deepEqual(seen, [PIECE, PIECE * 2, total]);
});

test("resumes after a dropped piece", async () => {
  const total = PIECE * 2 + 10;
  const s = session(total, { trouble: (n) => { if (n === 2) throw new TypeError("network"); return null; } });
  assert.equal(await s.od.uploadLarge("big.bin", bytes(total)), "done");
  assert.ok(Buffer.from(s.got).equals(Buffer.from(bytes(total))));
});

test("gives up cleanly", async () => {
  const s = session(PIECE * 2, { trouble: () => json(503) });
  await assert.rejects(s.od.uploadLarge("big.bin", bytes(PIECE * 2)), /upload/i);
  assert.equal(s.calls.filter((c) => c.method === "PUT").length, 6);
});

test("a finished-looking upload without a version isn't treated as saved", async () => {
  const { od } = drive((c) => c.method === "POST" ? json(200, { uploadUrl: UP }) : c.url.startsWith(GRAPH) ? json(404) : json(202, { nextExpectedRanges: [] }));
  await assert.rejects(od.uploadLarge("a.bin", bytes(4)), /upload/i);
});

test("busy", async () => {
  const { od, waits } = drive((c, n) => n === 1 ? json(429, {}, { "Retry-After": "3" }) : json(200, { eTag: "v2" }));
  assert.equal(await od.write("a.bin", bytes(1), "v1"), "v2");
  assert.deepEqual(waits, [3000]);
});

test("token stays with Graph", async () => {
  const s = session(10);
  await s.od.uploadLarge("a.bin", bytes(10));
  for (const c of s.calls) assert.equal(c.headers.has("authorization"), c.url.startsWith(GRAPH), c.url);
});

// Seen once on a real account: the very first save answered 404 although the file was stored.
test("a new file saved despite a 404 reply counts as saved", async () => {
  const { od, calls } = drive((c) => c.method === "PUT" ? json(404)
    : c.url.startsWith(GRAPH) ? json(200, { eTag: "v1", "@microsoft.graph.downloadUrl": "https://my.microsoftpersonalcontent.com/down/x" }) : new Response(bytes(5)));
  assert.equal(await od.write("a.bin", bytes(5)), "v1");
  assert.equal(calls.filter((c) => c.method === "PUT").length, 1);
});

test("a new file that really wasn't saved is sent again", async () => {
  let puts = 0;
  const { od } = drive((c) => c.method === "PUT" ? (++puts === 1 ? json(404) : json(201, { eTag: "v1" })) : json(404));
  assert.equal(await od.write("a.bin", bytes(5)), "v1");
  assert.equal(puts, 2);
});

test("a different file found after a 404 reply is a conflict", async () => {
  const { od } = drive((c) => c.method === "PUT" ? json(404)
    : c.url.startsWith(GRAPH) ? json(200, { eTag: "v9", "@microsoft.graph.downloadUrl": "https://my.microsoftpersonalcontent.com/down/x" }) : new Response(bytes(6)));
  await assert.rejects(od.write("a.bin", bytes(5)), ConflictError);
});

test("keeps failing with 404 -> an error, not an endless loop", async () => {
  await assert.rejects(drive(() => json(404)).od.write("a.bin", bytes(5)), (e) => e.status === 404);
});

test("replacing a file that has gone is an error, not a new file", async () => {
  const { od, calls } = drive(() => json(404));
  await assert.rejects(od.write("a.bin", bytes(5), "v1"), (e) => e.status === 404);
  assert.equal(calls.length, 1);
});

// ------------------------------------------------------------------ lost replies
// One stored file. `faults` maps the nth PUT to "lost" (saved, no reply), "dropped" (not saved, no reply) or "error" (saved, 503).
function store({ initial = null, faults = {}, readable = true } = {}) {
  let file = initial, version = initial ? 1 : 0, puts = 0;
  const tag = () => `v${version}`;
  const d = drive((c) => {
    if (c.method === "PUT") {
      const fault = faults[++puts], match = c.headers.get("if-match");
      if (fault === "dropped") throw new TypeError("network");
      if (typeof fault === "function") { file = fault(); version++; throw new TypeError("network"); }
      if (match ? match !== tag() : file) return json(match ? 412 : 409);
      file = new Uint8Array(c.body); version++;
      if (fault === "lost") throw new TypeError("network");
      return fault === "error" ? json(503) : json(200, { eTag: tag() });
    }
    if (!readable) throw new TypeError("network");
    if (!c.url.startsWith(GRAPH)) return new Response(file);
    return file ? json(200, { eTag: tag(), "@microsoft.graph.downloadUrl": "https://my.microsoftpersonalcontent.com/down/x" }) : json(404);
  });
  return { ...d, puts: () => puts, file: () => file };
}

for (const fault of ["lost", "error"]) {
  test(`a save that worked but whose reply was ${fault} counts as saved`, async () => {
    const a = store({ initial: bytes(9), faults: { 1: fault } });
    assert.equal(await a.od.write("a.bin", bytes(5), "v1"), "v2");
    const b = store({ faults: { 1: fault } });
    assert.equal(await b.od.write("a.bin", bytes(5)), "v1");
    assert.equal(a.puts() + b.puts(), 2, "not sent twice");
  });
}

test("a save that never arrived is sent again", async () => {
  const s = store({ initial: bytes(9), faults: { 1: "dropped" } });
  assert.equal(await s.od.write("a.bin", bytes(5), "v1"), "v2");
  assert.deepEqual(s.file(), bytes(5));
});

test("another device saving during a lost save is a conflict, and its file is kept", async () => {
  const theirs = bytes(7), s = store({ initial: bytes(9), faults: { 1: () => theirs } });
  await assert.rejects(s.od.write("a.bin", bytes(5), "v1"), ConflictError);
  assert.deepEqual(s.file(), theirs);
});

test("offline: says the save couldn't be confirmed", async () => {
  const s = store({ initial: bytes(9), faults: { 1: "lost" }, readable: false });
  await assert.rejects(s.od.write("a.bin", bytes(5), "v1"), (e) => e instanceof DriveError && e.code === "unconfirmed");
});

test("offline reading is a plain error", async () => {
  await assert.rejects(drive(() => { throw new TypeError("network"); }).od.read("a.bin"), (e) => e instanceof DriveError && e.code === "offline");
});

test("large upload whose last reply is lost counts as saved", async () => {
  const total = PIECE + 10;
  assert.equal(await session(total, { lose: (n) => n === 2 }).od.uploadLarge("a.bin", bytes(total)), "done");
  const garbled = session(total, { final: new Response("{", { status: 201 }) });
  assert.equal(await garbled.od.uploadLarge("a.bin", bytes(total)), "done");
});

test("large upload whose middle reply is lost carries on", async () => {
  const total = PIECE * 2 + 10, s = session(total, { lose: (n) => n === 1 });
  assert.equal(await s.od.uploadLarge("a.bin", bytes(total)), "done");
  assert.ok(Buffer.from(s.got).equals(Buffer.from(bytes(total))));
});

test("large upload never replaces an existing file", async () => {
  const s = session(10);
  await s.od.uploadLarge("a.bin", bytes(10));
  assert.equal(JSON.parse(s.calls[0].body).item["@microsoft.graph.conflictBehavior"], "fail");
  await assert.rejects(drive(() => json(409)).od.uploadLarge("a.bin", bytes(10)), ConflictError);
});

// ------------------------------------------------------------------ sign-in
function signIn(error) {
  const seen = { redirects: 0 };
  class InteractionRequiredAuthError extends Error {}
  class PublicClientApplication {
    initialize() {} handleRedirectPromise() {} getAllAccounts() { return [{ username: "invented" }]; }
    logoutRedirect() {}
    acquireTokenSilent(o) { seen.asked = o; if (error) throw error === "expired" ? new InteractionRequiredAuthError() : new Error("network"); return { accessToken: "T" }; }
    acquireTokenRedirect() { seen.redirects++; } loginRedirect() { seen.redirects++; }
  }
  const msal = { PublicClientApplication, InteractionRequiredAuthError, CacheLookupPolicy: { AccessTokenAndRefreshToken: 2 } };
  return { seen, s: createSignIn({ clientId: "x", redirectUri: "https://app.example/", msal }) };
}

test("an expired sign-in is reported and never leaves the page", async () => {
  const { s, seen } = signIn("expired"); await s.init();
  await assert.rejects(s.getToken(), (e) => e instanceof DriveError && e.code === "signin");
  assert.equal(seen.redirects, 0);
});

test("sign-in renewal skips the hidden frame the page's policy blocks", async () => {
  const { s, seen } = signIn(); await s.init();
  assert.equal(await s.getToken(), "T");
  assert.equal(seen.asked.cacheLookupPolicy, 2);
});

test("no connection during renewal is not mistaken for an expired sign-in", async () => {
  const { s } = signIn("network"); await s.init();
  await assert.rejects(s.getToken(), (e) => e instanceof DriveError && e.code === "offline");
});

test("an expired sign-in stops a save before anything is sent", async () => {
  const calls = [];
  const od = new OneDrive({ getToken: async () => { throw new DriveError("x", { code: "signin" }); }, fetch: async (u) => { calls.push(u); return json(200); }, wait: async () => {} });
  await assert.rejects(od.write("a.bin", bytes(1), "v1"), (e) => e.code === "signin");
  assert.equal(calls.length, 0);
});

test("listing a folder follows pages, and a missing folder is empty", async () => {
  const next = `${GRAPH}/v1.0/me/drive/special/approot:/files:/children?$skiptoken=2`;
  const row = (n) => ({ name: n, size: 3, lastModifiedDateTime: "2026-01-01T00:00:00Z", file: {} });
  const { od } = drive((c, n) => json(200, n === 1 ? { value: [row("a.bin"), { name: "folder", folder: {} }], "@odata.nextLink": next } : { value: [row("b.bin")] }));
  assert.deepEqual((await od.list("files")).map((f) => f.name), ["a.bin", "b.bin"]);
  assert.deepEqual(await drive(() => json(404)).od.list("files"), []);
});

test("listing never sends the token to another site", async () => {
  const { od, calls } = drive(() => json(200, { value: [], "@odata.nextLink": "https://evil.example/x" }));
  await assert.rejects(od.list("files"), DriveError);
  assert.equal(calls.length, 1);
});

// ------------------------------------------------------------------ hardening
const meta = (n, extra) => json(200, { eTag: "v1", size: n, "@microsoft.graph.downloadUrl": `https://my.microsoftpersonalcontent.com/down?${Math.random()}`, ...extra });

test("a download is tried again with a fresh link", async () => {
  let n = 0;
  const { od, calls } = drive((c) => { if (c.url.startsWith(GRAPH)) return meta(5); if (++n === 1) return json(503); if (n === 2) throw new TypeError("network"); return new Response(bytes(5)); });
  assert.deepEqual((await od.read("a.bin")).bytes, bytes(5));
  assert.equal(new Set(calls.filter((c) => !c.url.startsWith(GRAPH)).map((c) => c.url)).size, 3);
  await assert.rejects(drive((c) => (c.url.startsWith(GRAPH) ? meta(5) : json(503))).od.read("a.bin"), (e) => e.status === 503);
});

test("a download of the wrong size is never accepted", async () => {
  let n = 0;
  const { od } = drive((c) => (c.url.startsWith(GRAPH) ? meta(5) : new Response(bytes(++n === 1 ? 3 : 5))));
  assert.equal((await od.read("a.bin")).bytes.length, 5);
  await assert.rejects(drive((c) => (c.url.startsWith(GRAPH) ? meta(5) : new Response(bytes(3)))).od.read("a.bin"), /complete/);
});

test("downloads never come from the browser's cache", async () => {
  let seen; const od = new OneDrive({ getToken: async () => "T", wait: async () => {}, fetch: async (u, o) => { if (u.startsWith(GRAPH)) return meta(1); seen = o; return new Response(bytes(1)); } });
  await od.read("a.bin"); assert.equal(seen.cache, "no-store");
});

test("an expired token is replaced once; then it's a sign-in problem", async () => {
  const { od, calls } = drive((c) => (c.headers.get("authorization") === "Bearer FRESH" ? json(200, { eTag: "v2" }) : json(401)));
  assert.equal(await od.write("a.bin", bytes(1), "v1"), "v2");
  assert.equal(calls.length, 2);
  await assert.rejects(drive(() => json(401)).od.write("a.bin", bytes(1), "v1"), (e) => e.code === "signin");
});

test("waits are capped at a minute", async () => {
  const { od, waits } = drive((c, n) => (n === 1 ? json(429, {}, { "Retry-After": "3600" }) : json(200, { eTag: "v2" })));
  await od.write("a.bin", bytes(1), "v1"); assert.deepEqual(waits, [60000]);
});

test("a request that never answers counts as a lost connection", async () => {
  const od = new OneDrive({ getToken: async () => "T", wait: async () => {}, limits: { quick: 20, transfer: 20 },
    fetch: (u, o) => new Promise((_, no) => { const keep = setTimeout(() => {}, 1000); o.signal.addEventListener("abort", () => { clearTimeout(keep); no(o.signal.reason); }); }) });
  await assert.rejects(od.read("a.bin"), (e) => e.code === "offline");
});

test("a long upload over a poor connection carries on as long as it progresses", async () => {
  const total = PIECE * 9; const s = session(total, { trouble: (n) => (n % 2 ? json(503) : null) });
  assert.equal(await s.od.uploadLarge("a.bin", bytes(total)), "done");
});

test("OneDrive asking for a different piece is followed", async () => {
  const total = PIECE + 10, s = session(total, { trouble: (n) => (n === 1 ? json(416) : null) });
  assert.equal(await s.od.uploadLarge("a.bin", bytes(total)), "done");
});

test("an empty file is refused before anything is sent", async () => {
  const { od, calls } = drive(() => json(200)); await assert.rejects(od.uploadLarge("a.bin", bytes(0)), /empty/); assert.equal(calls.length, 0);
});

test("an address the page's policy doesn't allow is named", async () => {
  const d = drive((c) => (c.url.startsWith(GRAPH) ? meta(1, { "@microsoft.graph.downloadUrl": "https://other.example/x?token=secret" }) : new Response(bytes(1))));
  await assert.rejects(d.od.read("a.bin"), (e) => e.code === "address" && e.message.includes("other.example") && !e.message.includes("secret"));
  assert.equal(d.calls.length, 1);
});

test("failures to list, look up or delete are errors", async () => {
  for (const f of [(o) => o.list("files"), (o) => o.read("a.bin"), (o) => o.remove("a.bin")]) await assert.rejects(f(drive(() => json(403)).od), (e) => e.status === 403);
  await drive(() => json(404)).od.remove("a.bin");
});

function accounts(all, returned) {
  class PublicClientApplication { initialize() {} handleRedirectPromise() { return returned ? { account: returned } : null; } getAllAccounts() { return all; } }
  return createSignIn({ clientId: "x", redirectUri: "https://app.example/", msal: { PublicClientApplication } });
}
const one = { homeAccountId: "1" }, two = { homeAccountId: "2" };

test("uses the account chosen before, not whichever comes first", async () => {
  const s = accounts([one, two]); assert.equal(await s.init("2"), true); assert.equal(s.accountId, "2");
  assert.equal(await accounts([one]).init("2"), false);
  const only = accounts([one]); assert.equal(await only.init(), true); assert.equal(only.accountId, "1");
});

test("signing in with a different account is noticed", async () => {
  const s = accounts([one, two], two); await s.init("1");
  assert.deepEqual([s.accountId, s.accountChanged], ["2", true]);
  const t = accounts([one], one); await t.init("1"); assert.equal(t.accountChanged, false);
});

test("a cancelled Microsoft sign-in keeps the remembered account, or asks to sign in", async () => {
  class PublicClientApplication { initialize() {} async handleRedirectPromise() { throw new Error("access_denied"); } getAllAccounts() { return this.all; } }
  const make = (all) => createSignIn({ clientId: "x", redirectUri: "https://app.example/", msal: { PublicClientApplication: class extends PublicClientApplication { all = all; } } });
  const s = make([one, two]); assert.equal(await s.init("2"), true); assert.equal(s.accountId, "2"); assert.equal(s.failed, true);
  const none = make([]); assert.equal(await none.init(), false);
  await assert.rejects(none.getToken(), (e) => e.code === "signin");
});
