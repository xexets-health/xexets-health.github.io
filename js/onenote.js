// Reads OneNote through the Mac app, which holds the sign-in and only passes on requests that read notes.
const GRAPH = "https://graph.microsoft.com/v1.0", LIST = "?$top=100&$select=", RETRIES = 8, BUSY = [429, 500, 503, 504];
const WHY = { signin: "Sign in to OneNote again.", offline: "There's no connection to OneNote.", busy: "OneNote is asking the app to wait. Go on in a few minutes.", missing: "OneNote doesn't have this any more.", refused: "OneNote doesn't allow this to be opened.", stopped: "Stopped." };
export class NotesError extends Error { constructor(code) { super(WHY[code]); this.name = "NotesError"; this.code = code; } }

const second = () => new Promise((r) => setTimeout(r, 1000));
/** halt: true once a long wait should end. wait: seconds. */
export function oneNote({ fetch = (...a) => globalThis.fetch(...a), halt = () => false, onWait = () => {}, wait = async (s) => { for (; s > 0 && !halt(); s--) await second(); } } = {}) {
  async function get(url) {
    const path = url.startsWith(GRAPH) ? url.slice(GRAPH.length) : url;
    if (!path.startsWith("/")) throw new NotesError("missing");
    for (let n = 1; ; n++) {
      let r;
      try { r = await fetch("/mac/onenote", { headers: { "X-Path": encodeURIComponent(path) } }); } catch { throw new NotesError("offline"); }
      if (r.ok) return r;
      if (!BUSY.includes(r.status)) throw Object.assign(new NotesError(r.status === 401 || r.status === 403 ? "signin" : r.status === 502 ? "offline" : "missing"), { status: r.status });
      if (n > RETRIES) throw new NotesError("busy");
      onWait(true); await wait(Math.max(Number(r.headers.get("Retry-After")) || 0, 15 * n)); onWait(false);
      if (halt()) throw new NotesError("stopped");
    }
  }
  async function all(url) { const out = []; while (url) { const d = await (await get(url)).json(); out.push(...d.value || []); url = d["@odata.nextLink"]; } return out; }
  async function sectionsOf(at, group) {
    const [own, groups] = await Promise.all([all(`${at}/sections${LIST}id,displayName`), all(`${at}/sectionGroups${LIST}id,displayName`)]), list = own.map((s) => ({ id: s.id, name: s.displayName, ...(group && { group }) }));
    for (const g of groups) list.push(...await sectionsOf(`/me/onenote/sectionGroups/${g.id}`, group ? `${group} / ${g.displayName}` : g.displayName));
    return list;
  }
  return {
    async notebooks() { return (await all(`/me/onenote/notebooks${LIST}id,displayName`)).map((n) => ({ id: n.id, name: n.displayName })); },
    /** One notebook at a time: with all of them, it takes long. [{ id, name, group }] */
    sections: (notebook) => sectionsOf(`/me/onenote/notebooks/${notebook}`),
    async pages(section) { return (await all(`/me/onenote/sections/${section}/pages${LIST}id,title,createdDateTime`)).map((x) => ({ id: x.id, title: (x.title || "").trim(), created: x.createdDateTime })); },
    async content(id) { return readPage(await (await get(`/me/onenote/pages/${id}/content`)).text()); },
    async file(url) { return new Uint8Array(await (await get(url)).arrayBuffer()); },
  };
}

const BLOCKS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "TABLE", "TR", "BLOCKQUOTE", "PRE", "CITE"]);
/** A page's HTML -> { text, files: [{ name, url }], ink }. The page is only read, never shown: nothing in it runs or loads. */
export function readPage(html) {
  const doc = new DOMParser().parseFromString(html, "text/html"), files = new Map(); let out = "", pictures = 0;
  const line = () => { if (out && !out.endsWith("\n")) out += "\n"; }, objects = [...doc.querySelectorAll("object")], hasPdf = objects.some((o) => /\.pdf$/i.test(o.getAttribute("data-attachment") || "") || o.getAttribute("type") === "application/pdf");
  const mark = (n) => { const t = n.getAttribute("data-tag") || ""; if (/\bto-do\b/.test(t)) out += /to-do:completed/.test(t) ? "[x] " : "[ ] "; };
  const add = (url, name) => { if (url && !files.has(url)) files.set(url, name()); };
  function walk(n, depth) {
    if (n.nodeType === 3) { const t = n.data.replace(/\s+/g, " "); out += !out || /\s$/.test(out) ? t.trimStart() : t; return; }
    if (n.nodeType !== 1 || ["SCRIPT", "STYLE", "TITLE"].includes(n.tagName)) return;
    const tag = n.tagName, kids = (d = depth) => n.childNodes.forEach((c) => walk(c, d));
    if (tag === "BR") { out += "\n"; return; }
    if (tag === "IMG") { if (!(hasPdf && /printout/.test(n.getAttribute("data-options") || ""))) add([n.getAttribute("data-fullres-src"), n.getAttribute("src")].find((u) => u?.includes("/onenote/resources/")), () => `Picture ${++pictures}`); return; }
    if (tag === "OBJECT") { add(n.getAttribute("data"), () => n.getAttribute("data-attachment") || "Attachment"); return; }
    if (tag === "TABLE") { for (const row of n.rows) { line(); [...row.cells].forEach((c, i) => { if (i) out = `${out.trimEnd()}  `; const before = out; out = ""; c.childNodes.forEach((x) => walk(x, depth)); out = before + out.trim().replace(/\n+/g, before.trim() || row.cells.length > 1 ? " " : "\n"); }); line(); } return; }
    if (tag === "A") { const from = out.length, to = n.getAttribute("href") || ""; kids(); const shown = out.slice(from).trim(); if (/^(https?|mailto):/i.test(to) && shown !== to) out += shown ? ` (${to})` : to; return; }
    const block = BLOCKS.has(tag); if (block) line();
    if (tag === "LI") out += `${"  ".repeat(Math.max(0, depth - 1))}${n.parentElement?.tagName === "OL" ? `${[...n.parentElement.children].indexOf(n) + 1}.` : "-"} `;
    mark(n); const empty = out.length; kids(tag === "UL" || tag === "OL" ? depth + 1 : depth);
    if (block) { if (tag === "P" && out.length === empty) out += "\n"; else line(); }
  }
  walk(doc.body, 0);
  return { text: out.replace(/[^\S\n]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), files: [...files].map(([url, name]) => ({ url, name })), ink: /InkNode is not supported/i.test(html) };
}
