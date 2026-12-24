// Opens the real app in a Chromium test browser, if one is installed. Nothing outside this Mac can be reached from it.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readdirSync, mkdtempSync, rmSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const root = decodeURIComponent(new URL("../", import.meta.url).pathname), base = join(homedir(), "Library/Caches/ms-playwright");
const find = () => {
  if (!existsSync(base)) return null;
  for (const d of readdirSync(base).filter((x) => x.startsWith("chromium_headless_shell")).sort().reverse()) for (const e of readdirSync(join(base, d))) { const p = join(base, d, e, "chrome-headless-shell"); if (existsSync(p)) return p; }
  return null;
};
export const bin = process.env.CHROMIUM || find(), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser, server, profile, port, opening = Promise.resolve();

/** Opens the demo in a page of its own and signs in. before: code that runs ahead of the page's own. js() runs code there, with a few helpers. */
export async function page(t, path = "/?demo=records", before = "") {
  // One at a time: with dozens at the same instant, the browser refuses some.
  const target = await (opening = opening.then(async () => await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(before ? "about:blank" : `http://localhost:${server.address().port}${path}`)}`, { method: "PUT" })).json()));
  const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map(); let id = 0;
  await new Promise((r) => { ws.onopen = r; }); ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); };
  const cmd = (method, params) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (code) => { const { result: r } = await cmd("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  if (before) { await cmd("Page.enable"); await cmd("Page.addScriptToEvaluateOnNewDocument", { source: before }); await cmd("Page.navigate", { url: `http://localhost:${server.address().port}${path}` }); }
  Object.assign(js, {
    cmd,
    size: (width, height = 800) => cmd("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }),
    click: async (x, y) => { for (const type of ["mousePressed", "mouseReleased"]) await cmd("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); },
    type: (text) => cmd("Input.insertText", { text }),
    key: async (key, n = 1) => { const k = { Enter: [13, "\r"], Tab: [9, ""], Escape: [27, ""], ",": [188, ","], Backspace: [8, ""] }[key]; for (; n; n--) for (const type of ["keyDown", "keyUp"]) await cmd("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: k[0], ...(k[1] && type === "keyDown" ? { text: k[1] } : {}) }); },
  });
  t.after(async () => { ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`); });
  if (!path.includes("demo")) { for (let i = 0; i < 60 && !await js("return !!document.querySelector('h1')"); i++) await sleep(100); return js; }
  for (let i = 0; i < 60 && !await js("return !!globalThis.demo && !!document.querySelector('h1')"); i++) await sleep(100);
  await js(`Object.assign(globalThis, {
    w: (ms) => new Promise((r) => setTimeout(r, ms)), h: () => document.querySelector('h1').textContent, text: () => document.querySelector('#app').innerText,
    b: (t) => { const x = [...document.querySelectorAll('#app button')].find((e) => (e.getAttribute('aria-label') || e.textContent).startsWith(t)); if (!x) throw new Error('no button ' + t + ' on ' + h()); return x; },
    put: (i, v) => { const e = document.querySelectorAll('.sheet input:not([hidden]),.sheet textarea')[i]; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); },
    send: () => document.querySelector('form').requestSubmit(), go: (t) => b(t).click(),
    find: (t, n = 0) => { const l = [...document.querySelectorAll('#app label')].filter((e) => e.textContent.startsWith(t))[n]; if (!l) throw new Error('no field ' + t + ' on ' + h()); return document.getElementById(l.htmlFor); },
    fill: (t, v, n) => { const e = find(t, n); e.value = v; for (const x of ['input', 'change']) e.dispatchEvent(new Event(x, { bubbles: true })); },
    note: () => { go('Add'); go('Note'); }, rec: () => demo.keeper.records, all: (t) => Object.values(rec().items).filter((i) => i.type === t && !i.deleted),
    until: async (f) => { for (let i = 0; i < 80; i++) { if (f()) return; await w(50); } throw new Error('waited too long on ' + h() + ': ' + text()); },
    unlock: async (p = 'demo-lantern-orbit-kiosk') => { await until(() => h() === 'Locked' && document.querySelector('form')); put(0, p); send(); await until(() => h() !== 'Locked'); },
    hold: () => { let go; demo.drive.hold = new Promise((r) => { go = r; }); return () => { demo.drive.hold = null; go(); }; },
  });${path.includes('demo=touch') ? '' : ' await unlock();'}`);
  return js;
}

/** As in flight mode: not even the app's own files can be fetched any more. */
export const cutOff = async () => { const gone = new Promise((r) => server.close(r)); server.closeAllConnections(); await gone; };

/** Starts the browser and a server for the app's files; both end with the test. */
export async function start(t) {
  const types = { wasm: "application/wasm", html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", png: "image/png", webmanifest: "application/json" };
  server = createServer((q, r) => { const p = join(root, new URL(q.url, "http://x").pathname.replace(/\/$/, "/index.html")); if (!p.startsWith(root) || !existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": types[p.split(".").pop()] || "text/plain" }); r.end(readFileSync(p)); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  profile = mkdtempSync(join(tmpdir(), "screens-"));
  browser = spawn(bin, ["--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  port = await new Promise((ok, no) => { let s = ""; browser.stderr.on("data", (d) => { s += d; const m = s.match(/127\.0\.0\.1:(\d+)\/devtools/); if (m) ok(m[1]); }); setTimeout(() => no(new Error("browser didn't start")), 15000).unref(); });
  t.after(async () => { const gone = new Promise((r) => browser.once("exit", r)); browser.kill(); server.close(); server.closeAllConnections(); await gone; rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); });
}
