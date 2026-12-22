import test from "node:test";
import assert from "node:assert/strict";
import { OneDrive, ConflictError, PIECE } from "../js/onedrive.js";

const GRAPH = "https://graph.microsoft.com", ROOT = "/v1.0/me/drive/special/approot", UP = "https://upload.example/session";
const json = (status, body = {}, headers = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
// Answers requests with `handler` and records every one.
function drive(handler) {
  const calls = [], waits = [];
  const fetch = async (url, o = {}) => {
    const c = { url: String(url), method: o.method || "GET", headers: new Headers(o.headers), body: o.body };
    calls.push(c);
    return handler(c, calls.length);
  };
  return { calls, waits, od: new OneDrive({ getToken: async () => "TOKEN", fetch, wait: async (ms) => { waits.push(ms); } }) };
}
const bytes = (n) => Uint8Array.from({ length: n }, (_, i) => i % 251);

test("missing file is null", async () => {
  assert.equal(await drive(() => json(404)).od.read("a.bin"), null);
});

test("reads bytes and version, without sending the token to the download link", async () => {
  const { od, calls } = drive((c) => c.url.startsWith(GRAPH)
    ? json(200, { eTag: "v1", "@microsoft.graph.downloadUrl": "https://download.example/x" }) : new Response(bytes(5)));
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
    : json(200, { eTag: "v", "@microsoft.graph.downloadUrl": "https://download.example/x" }));
  await od.read("a.bin"); await od.write("a b.bin", bytes(1)); await od.uploadLarge("c.bin", bytes(1)); await od.remove("a.bin");
  for (const c of calls.filter((c) => c.url.startsWith(GRAPH))) assert.ok(new URL(c.url).pathname.startsWith(ROOT + ":/"), c.url);
});

test("refuses paths that climb out of the folder", async () => {
  const { od, calls } = drive(() => json(200));
  for (const p of ["../x", "a/../../x", "", "/", "a//b"]) await assert.rejects(od.read(p), /path/i, p);
  assert.equal(calls.length, 0);
});

// A pretend upload session that keeps the bytes it accepts.
function session(total, trouble = () => null) {
  const got = new Uint8Array(total); let next = 0, puts = 0;
  const d = drive((c) => {
    if (c.method === "POST") return json(200, { uploadUrl: UP });
    if (c.method === "GET") return json(200, { nextExpectedRanges: [`${next}-`] });
    const t = trouble(++puts); if (t) return t;
    const [, from, to] = c.headers.get("content-range").match(/^bytes (\d+)-(\d+)\/\d+$/).map(Number);
    assert.equal(from, next, "no gap or repeat");
    got.set(new Uint8Array(c.body), from); next = to + 1;
    return next === total ? json(201, { eTag: "done" }) : json(202, { nextExpectedRanges: [`${next}-`] });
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
  const s = session(total, (n) => { if (n === 2) throw new TypeError("network"); return null; });
  assert.equal(await s.od.uploadLarge("big.bin", bytes(total)), "done");
  assert.ok(Buffer.from(s.got).equals(Buffer.from(bytes(total))));
});

test("gives up cleanly", async () => {
  const s = session(PIECE * 2, () => json(503));
  await assert.rejects(s.od.uploadLarge("big.bin", bytes(PIECE * 2)), /upload/i);
  assert.equal(s.calls.filter((c) => c.method === "PUT").length, 6);
});

test("a finished-looking upload without a version isn't treated as saved", async () => {
  const { od } = drive((c) => c.method === "POST" ? json(200, { uploadUrl: UP }) : json(202, { nextExpectedRanges: [] }));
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
    : c.url.startsWith(GRAPH) ? json(200, { eTag: "v1", "@microsoft.graph.downloadUrl": "https://download.example/x" }) : new Response(bytes(5)));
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
    : c.url.startsWith(GRAPH) ? json(200, { eTag: "v9", "@microsoft.graph.downloadUrl": "https://download.example/x" }) : new Response(bytes(6)));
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
