// Copies of the documents on this iPhone, so that they open without a signal. Exactly as they are in OneDrive: encrypted, and useless without unlocking.
// Each is stored under "doc:<ID of the key that locked it>:<file ID>".
import { sealedWith } from "./crypto.js";
import { blobOf } from "./files.js";

const LIMIT = 1e9, SPARE = 50e6, OFF = "docsOff";
const isDoc = (k) => k.startsWith("doc:"), idOf = (k) => k.split(":")[2], keyOf = (k) => k.split(":")[1];
/** What the browser may still store, or no idea. */
const room = async () => { try { const { quota, usage } = await navigator.storage.estimate(); return quota - usage; } catch { return Infinity; } };

/** Every document a record mentions, the newest record first. */
export function documents(r) {
  const all = new Map(), when = (i) => `${i.date || i.created || i.changed}`;
  for (const i of Object.values(r?.items || {}).filter((x) => !x.deleted && x.files?.length).sort((a, b) => (when(a) > when(b) ? -1 : when(a) < when(b) ? 1 : 0))) for (const f of i.files) if (!all.has(f.id)) all.set(f.id, f);
  return [...all.values()];
}

export class Kept {
  onChange = () => {};
  #turn = 0; #running = null; #again = false; #cap = Infinity; #full = false;
  constructor({ local, drive, records, keyIds, limit = LIMIT, spare = SPARE, room: left = room }) { Object.assign(this, { local, drive, records, keyIds, limit, spare, room: left }); }

  async isOn() { return !await this.local.get(OFF); }
  /** Off: the copies go at once. */
  async turn(on) {
    this.stop();
    if (on) await this.local.remove(OFF); else { await this.local.set(OFF, true); await this.#drop(() => true); }
    this.#cap = Infinity; this.#full = false; this.onChange();
  }
  /** A download under way isn't stored any more. */
  stop() { this.#turn++; this.#again = false; }

  async #keys() { return (await this.local.keys()).filter((k) => typeof k === "string" && isDoc(k)); }
  async #drop(which) { for (const k of await this.#keys()) if (which(k)) await this.local.remove(k); }
  async status() {
    const all = documents(this.records()), here = new Set((await this.#keys()).map(idOf)), have = all.filter((f) => here.has(f.id));
    return { on: await this.isOn(), count: have.length, of: all.length, bytes: have.reduce((n, f) => n + f.size, 0), full: this.#full };
  }

  async get(id) { for (const k of this.keyIds()) { const b = await this.local.get(`doc:${k}:${id}`); if (b) return b; } return null; }
  async remove(id) { await this.#drop((k) => idOf(k) === id); }
  /** Stores a copy that is here anyway, if there is room for it. */
  async put(f, blob) {
    const turn = this.#turn;
    try { if (await this.isOn() && await this.#max() - (await this.status()).bytes >= f.size && turn === this.#turn) await this.#store(f, blob); } catch { /* only a copy */ }
  }
  async #max() { const { bytes } = await this.status(); return Math.min(this.limit, this.#cap, bytes + await this.room() - this.spare); }
  /** -> false: no space. */
  async #store(f, blob) {
    const own = sealedWith(blob);
    if (!this.keyIds().includes(own)) return true;   // no key here opens it
    try { await this.local.set(`doc:${own}:${f.id}`, blob); return true; }
    catch {
      // The records themselves need space too: the oldest copies give some back, and no more than this is kept until the app starts again.
      let back = 0; const here = new Set((await this.#keys()).map(idOf));
      for (const old of documents(this.records()).reverse()) { if (back >= this.spare) break; if (here.has(old.id)) { await this.remove(old.id); back += old.size; } }
      this.#cap = (await this.status()).bytes; this.#full = true;
      return false;
    }
  }

  /** Quietly brings this device up to date: removes what isn't needed, then downloads what is missing. */
  fill() {
    if (this.#running) { this.#again = true; return this.#running; }
    return this.#running = this.#fill().catch(() => {}).finally(() => { this.#running = null; if (this.#again) { this.#again = false; return this.fill(); } });
  }
  async #fill() {
    const turn = this.#turn, alive = () => turn === this.#turn;
    if (!await this.isOn() || !alive()) return;
    const all = documents(this.records()), max = await this.#max(), want = new Map(); let total = 0;
    for (const f of all) if (total + f.size <= max) { want.set(f.id, f); total += f.size; }
    if (!alive()) return;
    this.#full = want.size < all.length;
    const keys = this.keyIds();
    await this.#drop((k) => alive() && (!want.has(idOf(k)) || !keys.includes(keyOf(k))));   // gone, too old for the limit, or locked with a key from before a reset
    const here = new Set((await this.#keys()).map(idOf));
    this.onChange();
    let failed = 0;
    for (const f of want.values()) {
      if (here.has(f.id)) continue;
      if (!alive()) return;
      let blob;
      try { blob = await blobOf(this.drive, f.id); failed = 0; } catch (e) { if (++failed > 2) throw e; continue; }   // one file may have a problem of its own; several in a row mean no connection, and it goes on the next time
      if (!alive()) return;
      if (blob && !await this.#store(f, blob)) { this.onChange(); return; }
      this.onChange();
    }
  }
}
