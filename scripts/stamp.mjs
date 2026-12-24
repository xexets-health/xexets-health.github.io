// Lists every file the app loads, with its hash, in sw.js. Run after changing the app; --check only compares.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url), read = (p) => readFileSync(new URL(p, root));
const files = new Set(["./"]);
const add = (p) => {
  if (files.has(p)) return;
  files.add(p);
  if (/\.js$/.test(p) && !p.startsWith("vendor/")) for (const [, a, b] of read(p).toString().matchAll(/^import [^"]*"([^"]+)"|new URL\("(\.\/[a-z-]+\.js)", import\.meta\.url\)/gm)) add(new URL(a || b, new URL(p, "http://x/")).pathname.slice(1));
};
for (const [, p] of read("index.html").toString().matchAll(/(?:src|href)="([^"]+)"/g)) add(p);
// The PDF reader is only loaded when a document is opened, which may be in flight mode. Its worker names the two picture decoders it may need.
for (const [, f] of read("js/pages.js").toString().matchAll(/"\.\.\/(vendor\/[^"]+\.mjs)"/g)) { add(f); for (const [, d] of read(f).toString().matchAll(/"([a-z0-9]+_nowasm_fallback\.js)"/g)) add(`vendor/${d}`); }
for (const i of JSON.parse(read("manifest.webmanifest")).icons) add(i.src);

const hash = (b, how) => createHash("sha256").update(b).digest(how);
const list = Object.fromEntries([...files].sort().map((p) => [p, `sha256-${hash(read(p === "./" ? "index.html" : p), "base64")}`]));
const text = JSON.stringify(list, null, 2), version = `records-${hash(text, "hex").slice(0, 12)}`;
const before = read("sw.js").toString();
const after = before.replace(/const VERSION = "[^"]*";/, `const VERSION = "${version}";`).replace(/const FILES = \{[^}]*\};/, () => `const FILES = ${text};`);
if (process.argv.includes("--check")) { if (before !== after) { process.stderr.write("sw.js is out of date: run npm run stamp\n"); process.exit(1); } }
else writeFileSync(new URL("sw.js", root), after);
