import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const root = new URL("../", import.meta.url), read = (p) => readFileSync(new URL(p, root), "utf8");
const BASE = "https://app.example/";

/** Runs sw.js with an invented browser around it. */
function worker({ net = async () => new Response("net") } = {}) {
  const on = {}, stores = new Map(), calls = [], key = (r) => new URL(typeof r === "string" ? r : r.url, BASE).href;
  const caches = {
    async open(n) { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n); return { put: async (r, v) => { m.set(key(r), v); }, match: async (r) => m.get(key(r))?.clone() }; },
    keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n),
  };
  const self = { addEventListener: (n, f) => { on[n] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} }, registration: { scope: BASE }, location: new URL("sw.js", BASE) };
  const context = vm.createContext({ self, caches, URL, Response, Promise, Object, fetch: (u, o) => { calls.push([key(u), o]); return net(key(u), o); } });
  vm.runInContext(read("sw.js") + "\nself.FILES = FILES; self.VERSION = VERSION;", context);
  const fire = async (n, e = {}) => { let p; on[n]({ ...e, waitUntil: (x) => { p = x; }, respondWith: (x) => { p = x; } }); return p; };
  return { fire, stores, calls, files: self.FILES, version: self.VERSION };
}
const get = (url, mode = "no-cors", method = "GET") => ({ request: { url: new URL(url, BASE).href, mode, method } });

test("everything the page loads is stored for offline use, and exists", () => {
  const files = Object.keys(worker().files), need = new Set(["./"]), html = read("index.html");
  const follow = (p) => { if (need.has(p)) return; need.add(p); if (/^js\/|^config/.test(p)) for (const [, from] of read(p).matchAll(/^import [^"]*"([^"]+)"/gm)) follow(new URL(from, new URL(p, "http://x/")).pathname.slice(1)); };
  for (const [, p] of html.matchAll(/(?:src|href)="([^"]+)"/g)) follow(p);
  assert.deepEqual([...need].filter((p) => !files.includes(p)), []);
  for (const f of files) if (f !== "./") assert.ok(existsSync(new URL(f, root)), f);
});

test("the stored hashes match the files", () => { execFileSync("node", ["scripts/stamp.mjs", "--check"], { cwd: root }); });

test("installing fetches fresh, checked copies of everything", async () => {
  const w = worker(); await w.fire("install");
  assert.equal(w.calls.length, Object.keys(w.files).length);
  for (const [, o] of w.calls) { assert.equal(o.cache, "reload"); assert.match(o.integrity, /^sha256-/); }
  assert.equal(w.stores.get(w.version).size, w.calls.length);
});

test("one failed file means the new version isn't installed", async () => {
  const w = worker({ net: async (u) => { if (u.endsWith("app.css")) throw new TypeError("integrity"); return new Response("x"); } });
  await assert.rejects(w.fire("install"));
  const v = worker({ net: async (u) => new Response("x", { status: u.endsWith("app.css") ? 404 : 200 }) });
  await assert.rejects(v.fire("install"));
});

test("only one version is kept", async () => {
  const w = worker(); w.stores.set("records-old", new Map()); await w.fire("install"); await w.fire("activate");
  assert.deepEqual([...w.stores.keys()], [w.version]);
});

test("opens without a connection", async () => {
  let up = true; const w = worker({ net: async (u) => { if (!up) throw new TypeError("offline"); return new Response(u); } });
  await w.fire("install"); up = false;
  assert.equal(await (await w.fire("fetch", get("./", "navigate"))).text(), BASE);
  assert.equal(await (await w.fire("fetch", get("js/app.js"))).text(), BASE + "js/app.js");
});

test("Microsoft and anything else is left alone", async () => {
  const w = worker(); await w.fire("install");
  for (const e of [get("https://graph.microsoft.com/v1.0/me"), get("https://my.microsoftpersonalcontent.com/x"), get("js/app.js", "no-cors", "POST"), get("tests/demo.mjs"), get("https://graph.microsoft.com/js/app.js")])
    assert.equal(await w.fire("fetch", e), undefined, e.request.url);
});

test("the installed app starts at the main page, and the old test page leads there", () => {
  assert.equal(JSON.parse(read("manifest.webmanifest")).start_url, "./");
  assert.match(read("check.html"), /http-equiv="refresh" content="0; ?url=\.\/"/); assert.doesNotMatch(read("check.html"), /<script/);
  assert.ok(!existsSync(new URL("js/check.js", root)));
});
