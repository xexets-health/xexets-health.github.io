// Scans, by itself, whatever still needs it: newest first, one file at a time. Only in the Mac app, which has something to scan with.
import { entries, needsScan, setText, textStates } from "./entries.js";
import { toScan } from "./views.js";
import { textOf } from "./reading.js";

export class Scanner {
  paused = false; offline = false;
  #source = null; #left = null; #current = null; #running = false; #again = false; #done = 0;
  /** Files not to take again before the next time: they failed, though nothing seems wrong with them. */
  #tried = new Set();

  /** read(bytes, file, alive) -> Reading. onChange: something to show has changed. */
  constructor({ keeper, read, onChange = () => {}, onBusy = () => {} }) {
    Object.assign(this, { keeper, read, onChange, onBusy });
    keeper.unfinished = () => this.#running && !this.paused;
    // The records have just locked. Only what is needed to finish is remembered: no names, no dates.
    keeper.standIn = (s) => { this.#left = [this.#current, ...this.#waiting()].filter(Boolean).map(({ file, entry }) => ({ file: { id: file.id, kind: file.kind, name: "A file" }, entry })); this.#source = s; };
  }
  get busy() { return this.#running; }
  get at() { return this.#done + 1; }
  get of() { return this.#done + this.#waiting().length + (this.#current ? 1 : 0); }
  /** How many are left because they failed this time. */
  get stuck() { return this.keeper.unlocked && this.keeper.records ? toScan(this.keeper.records).filter((x) => this.#tried.has(x.file.id)).length : 0; }
  /** Newest first: what was added last, then by the record's own date. */
  #list() {
    const r = this.keeper.records, when = (x) => `${r.items[x.entry].created || ""} ${r.items[x.entry].date || ""}`;
    return r ? toScan(r).map((x) => [when(x), x]).sort((a, b) => (a[0] > b[0] ? -1 : a[0] < b[0] ? 1 : 0)).map((x) => x[1]) : [];
  }
  #waiting() { return (this.#left || this.#list()).filter((x) => x.file.id !== this.#current?.file.id && !this.#tried.has(x.file.id)); }

  /** After unlocking, saving and syncing. */
  check() {
    if (this.#running) { this.#again = true; this.onChange(); return; }
    const k = this.keeper;
    if (this.paused || !k.unlocked || k.trouble) return;
    this.offline = false; this.#left = null; this.#source = k;
    if (this.#waiting().length) this.#run();
  }
  pause() { this.paused = true; this.onChange(); }
  resume() { this.paused = false; this.check(); this.onChange(); }
  retry() { this.#tried.clear(); this.check(); this.onChange(); }

  #open(s = this.#source) { return !this.paused && (s === this.keeper ? s.unlocked : s.open); }
  /** Does it again with the stand-in if the records locked halfway. */
  async #with(work) { for (;;) { const s = this.#source; try { return await work(s); } catch (e) { if (s === this.#source) throw e; } } }

  async #run() {
    this.#running = true; this.#done = 0; this.onBusy(true);
    try {
      for (let next; this.#open() && (next = this.#waiting()[0]); this.#current = null) {
        this.#current = next; this.onChange();
        if (!await this.#one(next)) break;
        this.#done++;
        this.#left = this.#left?.filter((x) => x.file.id !== next.file.id) ?? null;
      }
    } finally {
      const s = this.#source;
      if (s !== this.keeper) { s.close(); this.#left = null; this.#tried.clear(); }
      this.#current = null; this.#running = false; this.#source = null; this.onBusy(false);
      const again = this.#again; this.#again = false;
      if (again && !this.offline) this.check();
      this.onChange();
    }
  }
  /** -> false: stop for now. */
  async #one({ file, entry }) {
    const keep = (text, state, readings) => this.#with((s) => s.save((r) => {
      const states = textStates(r);
      // It may have gone since, or another Mac was quicker.
      const owner = [entry, ...entries(r).map((e) => e.id)].find((id) => r.items[id]?.type === "entry" && !r.items[id].deleted && r.items[id].files?.some((f) => f.id === file.id));
      if (owner && needsScan(file, states)) setText(r, file.id, owner, text, state, readings);
    }));
    try {
      const bytes = await this.#with((s) => s.openFile(file));
      let reading;
      try { reading = await this.read(bytes, file, () => this.#open()); } finally { bytes.fill?.(0); }
      if (!this.#open()) return false;
      const kept = await this.#with((s) => s.saveReading(reading));
      await keep(textOf(reading), "scanned", [{ file: file.id, ...kept }]);
      return true;
    } catch (e) {
      if (!this.#open() || e.code === "locked" || e.name === "StopError") return false;
      if (e.name === "DriveError") { this.offline = true; return false; }
      if (e.name === "ReadError" && !e.passing) try { await keep("", "failed"); return true; } catch { /* the next time, then */ }
      this.#tried.add(file.id);
      return true;
    }
  }
}
