// Making documents findable. A PDF's own words are picked up quietly on every device; pictures are scanned only on a computer, when asked.
import { el, p, guard, count } from "../ui.js";
import { entries, setText, textStates } from "../entries.js";
import { toScan } from "../views.js";
import { StopError, readFile, readText, textOf } from "../reading.js";
import { Scanner } from "../scanning.js";
import { app, records, refresh } from "./frame.js";
import { readOne } from "./read.js";

/** Pictures are read, and values filled in, only here. */
export const isComputer = () => app.device !== "iPhone" && app.device !== "iPad";
const TOGETHER = 5;
/** Keeps texts, but only of files a record still has. list: [{ id, text, state }] */
const keep = (list, always) => app.keeper.save((r) => {
  const owner = new Map(entries(r).flatMap((e) => (e.files || []).map((f) => [f.id, e.id]))), states = textStates(r);
  for (const t of list) if (owner.has(t.id) && (always || !states.has(t.id))) setText(r, t.id, owner.get(t.id), t.text, t.state);
});

// ------------------------------------------------------------------ the words PDFs already hold
let looking = false, more = false;
/** After opening, saving and syncing. A file that can't be fetched now is tried again next time. */
export async function findText() {
  if (looking) { more = true; return; }
  looking = true;
  const { turn } = guard, alive = () => turn === guard.turn && app.keeper.unlocked, tried = new Set();
  try {
    do {
      more = false;
      const states = textStates(records()), todo = entries(records()).flatMap((e) => e.files || []).filter((f) => f.kind === "pdf" && !states.has(f.id) && !tried.has(f.id) && tried.add(f.id)); let got = [];
      for (const [i, f] of todo.entries()) {
        try {
          const bytes = await app.keeper.openFile(f);
          if (!alive()) { bytes.fill(0); return; }
          const { text, scan } = await readText(bytes, { alive }); got.push({ id: f.id, text, state: scan ? "scan" : "" });
        } catch (e) { if (!alive()) return; if (e.name === "ReadError" && !e.passing) got.push({ id: f.id, text: "", state: "failed" }); }
        if (got.length && (got.length >= TOGETHER || i === todo.length - 1) && alive()) { await keep(got); got = []; refresh(); }
      }
      if (got.length && alive()) { await keep(got); refresh(); }
    } while (more && alive());
  } catch { /* next time */ } finally { looking = false; if (more && app.keeper.unlocked) { more = false; findText(); } else scanner?.check(); }
}

// ------------------------------------------------------------------ scanning by itself, in the Mac app
let scanner = null;
export function startScanner(mac) {
  scanner = new Scanner({ keeper: app.keeper, onBusy: mac.scanning, read: (bytes, { kind }, alive) => readFile(bytes, { kind, alive, scanner: mac.scanner }),
    onChange: () => { if (app.keeper.unlocked) refresh(); for (const n of document.querySelectorAll(".scans")) n.replaceChildren(...line()); } });
}
export const scansItself = () => !!scanner;
const line = () => [...el("div", {}, says()).childNodes];
function says() {
  const button = (label, go) => el("button", { type: "button", class: "plain", onclick: go }, label), left = toScan(records()).length;
  if (!left) return null;
  if (scanner.paused) return [el("span", {}, "Scanning is paused"), button("Continue", () => scanner.resume())];
  if (scanner.busy) return [el("span", {}, `Scanning ${scanner.at} of ${scanner.of}`), button("Pause", () => scanner.pause())];
  if (scanner.offline) return el("span", {}, "Scanning goes on once OneDrive can be reached");
  return scanner.stuck > 0 && [el("span", {}, `${count(scanner.stuck, "file")} couldn't be scanned this time`), button("Try again", () => scanner.retry())];
}
/** One small line, kept up to date where it stands. */
export const scanLine = () => scanner && el("p", { class: "scans hint" }, says());

// ------------------------------------------------------------------ scanning pictures in a browser, when asked
let job = null, problems = [];
const redraw = () => refresh({ force: true });
async function scan(list) {
  if (job) return;
  const mine = job = { stop: false, at: 0, of: list.length, done: 0, bar: null }, { turn } = guard, alive = () => !mine.stop && turn === guard.turn && app.keeper.unlocked;
  problems = []; redraw();
  try {
    for (const [i, { file }] of list.entries()) {
      mine.at = i; mine.done = 0; redraw();
      try {
        const reading = await readOne(file, (x) => { mine.done = x; if (mine.bar) mine.bar.value = (i + x) / mine.of; }, alive);
        if (!alive()) return;
        await keep([{ id: file.id, text: textOf(reading), state: "scanned" }], true);
      } catch (e) {
        if (e instanceof StopError || !alive()) return;
        problems.push(`${file.name}: ${e.message}`);
        if (e.name === "ReadError" && !e.passing) await keep([{ id: file.id, text: "", state: "failed" }], true).catch(() => {});
      }
    }
  } finally { if (job === mine) { job = null; if (turn === guard.turn && app.keeper.unlocked) redraw(); } }
}
/** What to do about files that need scanning. list: from toScan() */
export function scanBox(list) {
  if (scanner) return list.length > 0 && scanLine();
  const failed = problems.map((t) => el("p", { class: "error", role: "alert" }, t));
  if (job) return [el("p", { role: "status" }, `Scanning ${job.of > 1 ? `${job.at + 1} of ${job.of}` : "on this device"}…`), job.bar = el("progress", { max: 1, value: (job.at + job.done) / job.of, "aria-label": "Scanning" }), el("button", { type: "button", class: "second", onclick: () => { job.stop = true; job = null; redraw(); } }, "Stop scanning"), failed];
  if (!list.length) return failed;
  if (!isComputer()) return el("p", { class: "hint" }, list.length > 1 ? "Open the app on your Mac to scan them. Then their words can be searched here too." : "Its words can be searched once it's scanned on your Mac.");
  return [failed, el("button", { type: "button", class: "second", onclick: () => scan(list) }, list.length > 1 ? `Scan ${count(list.length, "file")} now` : "Scan now"), el("p", { class: "hint" }, "Scanning happens on this Mac. It makes the words in pictures searchable.")];
}
/** Under search results: what may be missing from them. */
export const unscannedNote = () => { const n = new Set(toScan(records()).map((x) => x.entry)).size; return n > 0 && el("p", { class: "hint last" }, `${n} ${n === 1 ? "record has a picture" : "records have pictures"} that ${n === 1 ? "isn't" : "aren't"} scanned yet, so words in ${n === 1 ? "it" : "them"} can't be found yet.`); };
export function resetTexts() { if (job) job.stop = true; job = null; problems = []; }
