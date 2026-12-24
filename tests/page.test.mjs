import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { TRANSFER_HOST } from "../js/onedrive.js";

const root = new URL("../", import.meta.url), read = (p) => readFileSync(new URL(p, root), "utf8");
const html = read("index.html"), scripts = readdirSync(new URL("js", root), { recursive: true }).filter((f) => f.endsWith(".js"));

test("nothing can turn record text into page code", () => {
  // OneNote's pages are HTML. One file takes the words out of them, in a document of their own, and may not touch the page.
  const reader = read("js/onenote.js"); assert.equal(reader.match(/DOMParser/g).length, 1); assert.doesNotMatch(reader, /append|replaceChildren|replaceWith|insertBefore|importNode|adoptNode|createElement|\bdocument\.|globalThis\.document|^import /m);
  for (const f of scripts) assert.doesNotMatch(f === "onenote.js" ? reader.replace("DOMParser", "") : read(`js/${f}`), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|srcdoc|DOMParser|createContextualFragment/, f);
});

test("the policy allows only this app and the three Microsoft addresses", () => {
  const policy = Object.fromEntries(html.match(/Content-Security-Policy" content="([^"]+)"/)[1].split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  assert.deepEqual(policy, {
    "default-src": ["'none'"], "script-src": ["'self'"], "style-src": ["'self'"], "img-src": ["'self'", "blob:"], "manifest-src": ["'self'"], "worker-src": ["'self'"],
    "connect-src": ["https://login.microsoftonline.com", "https://graph.microsoft.com", `https://${TRANSFER_HOST}`], "base-uri": ["'none'"], "form-action": ["'none'"],
  });
  assert.ok(html.indexOf("Content-Security-Policy") < html.search(/<(script|link)/), "before anything loads");
});

test("the page has no inline code or styles, and everything it loads exists", () => {
  assert.doesNotMatch(html, /\son\w+=|\sstyle=|<style|javascript:/i);
  for (const [, attrs, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) { assert.match(attrs, /src=/); assert.equal(body, ""); }
  for (const [, p] of html.matchAll(/(?:src|href)="([^"]+)"/g)) { assert.doesNotMatch(p, /^(https?:)?\/\//); assert.ok(existsSync(new URL(p, root)), p); }
});

test("nothing is written to the console", () => { for (const f of scripts) assert.doesNotMatch(read(`js/${f}`), /console\./, f); });

test("every import names something that exists", async () => {
  for (const f of scripts) for (const [, names, from] of read(`js/${f}`).matchAll(/import \{([^}]+)\} from "([^"]+)"/g)) {
    const m = await import(new URL(from, new URL(`js/${f}`, root)));
    for (const n of names.split(",").map((x) => x.trim()).filter(Boolean)) assert.ok(n in m, `${f}: ${n} from ${from}`);
  }
});
