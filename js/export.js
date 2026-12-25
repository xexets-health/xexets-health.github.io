// A readable copy of everything: the originals, a table of results, the data, and a page to read. Nothing in it is encrypted.
import { items, entries, resultsOf, lostResults, titleOf, dateText, localDay, KINDS, kindsOf, HEALTH, extras } from "./entries.js";
import { showDate } from "./values.js";
import { testById } from "./catalogue.js";
import { read, FLAGS, bloodType } from "./views.js";
import { waiting } from "./waiting.js";
import { zipParts } from "./zip.js";
import { StopError } from "./reading.js";

const NUMBER = /^[-+]\d+(?:[.,]\d+)*$/;
/** A spreadsheet would run a cell beginning with = + - or @ as a formula. Plain numbers are left alone. */
export const csvCell = (v) => { const s = String(v ?? ""); return `"${(/^\s*[=+\-@]|^[\t\r]/.test(s) && !NUMBER.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
const safe = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const linked = (name) => name.split("/").map(encodeURIComponent).join("/");

/** Names that work on every computer, each used once. */
function namer() {
  const used = new Set();
  return (name) => {
    const clean = String(name).replace(/\p{Cs}/gu, " ").normalize("NFC").replace(/[\p{Cc}\p{Cf}\\/:*?"<>|]+/gu, " ").replace(/^[\s.]+|[\s.]+$/g, "") || "file", dot = clean.lastIndexOf("."), cut = dot > 0 && clean.length - dot < 7 ? dot : clean.length, base = [...clean.slice(0, cut)].slice(0, 100).join("").trim(), end = clean.slice(cut);
    for (let n = 1; ; n++) { const one = `${base}${n > 1 ? ` (${n})` : ""}${end}`; if (!used.has(one.toLowerCase())) { used.add(one.toLowerCase()); return `originals/${one}`; } }
  };
}

function table(r) {
  const extra = extras(r), of = new Map(entries(r).map((e) => [e.id, e])), order = (x) => of.get(x.entry)?.date || "";
  const rows = items(r, "result").sort((a, b) => (order(a) < order(b) ? 1 : order(a) > order(b) ? -1 : a.entry < b.entry ? -1 : a.entry > b.entry ? 1 : a.order - b.order)).map((x) => {
    const e = of.get(x.entry), v = read(x, extra);
    return [e?.date, e?.dateIs, testById(x.test, extra)?.name || x.name, x.name, x.raw, v.value.kind === "number" ? `${v.value.sign}${v.value.number}` : "", x.unit, x.range, FLAGS[v.flag], x.note, e?.place, e && titleOf(e), e?.labels?.join("; "), x.conflictOf || e?.conflictOf ? "second version" : ""];
  });
  return `\ufeff${[["Date", "Date is", "Test", "Name on the report", "Result as written", "Number", "Unit", "Range", "Flag", "Note", "Lab", "Record", "Tags", "Version"], ...rows].map((l) => l.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

const STYLE = "body{font:16px/1.5 system-ui,sans-serif;max-width:50rem;margin:2rem auto;padding:0 1rem;color:#0b2c33}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:.3rem .5rem;border-bottom:1px solid #ccd}article{margin:2rem 0;padding-top:1rem;border-top:2px solid #0a5c50}.text{white-space:pre-wrap}.warn{background:#ffefd0;padding:1rem}@media(prefers-color-scheme:dark){body{background:#0b2c33;color:#e6f4ef}a{color:#93efc8}.warn{color:#4a3300}}";
export function readable(r, { names, failed, older, now }) {
  const extra = extras(r), list = [...entries(r)].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)), files = (l) => (l?.length ? `<p>${l.map((f) => (names[f.id] ? `<a href="${linked(names[f.id])}">${safe(f.name)}</a>` : `${safe(f.name)} (not in this copy)`)).join("<br>")}</p>` : "");
  const results = (l) => (l.length ? `<table><tr><th>Test</th><th>Result</th><th>Unit</th><th>Range</th><th></th></tr>${l.map((x) => `<tr><td>${safe(x.name)}${testById(x.test, extra) && testById(x.test, extra).name !== x.name ? `<br><small>${safe(testById(x.test, extra).name)}</small>` : ""}</td><td>${safe(x.raw)}</td><td>${safe(x.unit)}</td><td>${safe(x.range)}</td><td>${safe([FLAGS[read(x, extra).flag], x.conflictOf && "second version", x.note].filter(Boolean).join(". "))}</td></tr>`).join("")}</table>` : "");
  const summary = Object.entries(HEALTH).map(([type, name]) => { const l = items(r, type); return l.length ? `<h3>${name}</h3><ul>${l.map((i) => `<li>${safe([i.name, i.reaction, i.dose, i.how, i.since && `since ${showDate(i.since)}`, i.until && `until ${showDate(i.until)}`, i.text].filter(Boolean).join(", "))}</li>`).join("")}</ul>` : ""; }).join("");
  const blood = bloodType(r), lost = lostResults(r), wait = waiting(r);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Health records</title><style>${STYLE}</style></head><body>
<h1>Health records</h1><p>Exported ${safe(showDate(localDay(now)))}. This copy isn't encrypted: anyone who has it can read it. If there are several ZIP files, unpack them all into one folder so that the links work.</p>
${failed.length || older ? `<div class="warn"><strong>This copy is not complete.</strong>${failed.length ? `<ul>${failed.map((f) => `<li>${safe(f.name)}: ${safe(f.why)}</li>`).join("")}</ul>` : ""}${older ? "<p>Records locked with an earlier password are not included.</p>" : ""}</div>` : ""}
${(summary || blood) ? `<h2>Health summary</h2>${blood ? `<h3>Blood type</h3><p>${safe(blood.text)}</p>` : ""}${summary}` : ""}
<h2>Records</h2>${list.map((e) => `<article><h3>${safe(titleOf(e))}</h3><p>${safe([dateText(e), ...kindsOf(e).map((k) => KINDS[k]), e.place, e.person, e.conflictOf && "second version"].filter(Boolean).join(", "))}${e.folder ? `<br>Folder on the Mac: ${safe(e.folder)}` : ""}${e.labels?.length ? `<br>Tags: ${safe(e.labels.join(", "))}` : ""}</p>${results(resultsOf(r, e.id))}${e.text ? `<p class="text">${safe(e.text)}</p>` : ""}${files(e.files)}</article>`).join("\n") || "<p>None.</p>"}
${lost.length ? `<h2>Results without a report</h2>${results(lost)}` : ""}
${wait.length ? `<h2>Documents not checked yet</h2>${wait.map((w) => files(w.files)).join("")}` : ""}
</body></html>`;
}

/** -> { parts: [Blob], files, failed: [{ name, why }] }. Either everything that can be read, or an error; never a silent gap. */
export async function exportAll(keeper, { onProgress = () => {}, alive = () => true, limit, now = new Date() } = {}) {
  const r = structuredClone(keeper.records), name = namer(), names = {}, failed = [], all = [...new Map(Object.values(r.items).filter((i) => !i.deleted).flatMap((i) => i.files || []).map((f) => [f.id, f])).values()];
  const go = () => { if (!alive()) throw new StopError(); };
  async function* everything() {
    for (const [n, f] of all.entries()) {
      go(); let bytes;
      try { bytes = await keeper.openFile(f); } catch (e) {
        if (e.code !== "missing" && e.code !== "damaged") throw e.name === "DriveError" ? new Error("OneDrive can't be reached, so nothing was exported. Try again when you're online.") : e;
        failed.push({ id: f.id, name: f.name, why: e.message }); onProgress((n + 1) / all.length); continue;
      }
      if (!alive()) { bytes.fill(0); throw new StopError(); }
      yield { name: names[f.id] = name(f.name), bytes };
      onProgress((n + 1) / all.length);
    }
    go();
    const text = (s) => new TextEncoder().encode(s), older = !!keeper.archived;
    yield { name: "results.csv", bytes: text(table(r)) };
    yield { name: "records.json", bytes: text(JSON.stringify({ exported: now.toISOString(), complete: !failed.length && !older, missing: failed, files: names, items: Object.values(r.items).filter((i) => !i.deleted) }, null, 1)) };
    yield { name: "index.html", bytes: text(readable(r, { names, failed, older, now })) };
  }
  const parts = await zipParts(everything(), { ...(limit && { limit }), now });
  go();
  return { parts, files: Object.keys(names).length, failed };
}
