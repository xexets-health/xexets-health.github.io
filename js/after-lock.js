// Finishes saving what was being scanned when the records locked. It has its own copy of the key, for ten minutes at most, and shows nothing.
import { RecordStore } from "./records.js";
import { readVault } from "./vault.js";
import { DriveError } from "./onedrive.js";
import { fetchFile, sendReading } from "./files.js";

const LIMIT = 10 * 60000;
export class ClosedError extends Error { constructor() { super("The records are locked."); this.name = "ClosedError"; this.code = "locked"; } }

export class AfterLock {
  #keys; #store = null; #working = Promise.resolve(); #timer; #from; #closed = false;
  /** keys: the current one first. ready: the ordinary store has finished. onStore: told about each store, so that a newer one can retire it. */
  constructor({ drive, local, keys, vaultId, keyId, now = Date.now, ready = Promise.resolve(), onStore = () => {} }) {
    Object.assign(this, { drive, local, vaultId, keyId, now, ready, onStore });
    this.#keys = keys.map((k) => k.slice()); this.#from = now(); this.#timer = setTimeout(() => this.close(), LIMIT); this.#timer.unref?.();
  }
  /** By the clock as well: timers stand still while the Mac sleeps. */
  get open() { const t = this.now(); if (!this.#closed && (t - this.#from >= LIMIT || t < this.#from)) this.close(); return !this.#closed; }
  get wiped() { return this.#keys.every((k) => k.every((b) => b === 0)); }
  #need() { if (!this.open) throw new ClosedError(); }

  /** The keys go at once. Resolves when a save that had already begun is over. */
  close() {
    this.#closed = true; clearTimeout(this.#timer);
    for (const k of this.#keys) k.fill(0);
    this.#store?.close();
    return this.#working;
  }

  async openFile(f) {
    this.#need();
    const keys = this.#keys.map((k) => k.slice());
    try { const bytes = await fetchFile(this.drive, keys, f); if (!this.open) { bytes.fill(0); throw new ClosedError(); } return bytes; } finally { for (const k of keys) k.fill(0); }
  }
  async saveReading(reading) {
    this.#need();
    const key = this.#keys[0].slice();
    try { return await sendReading(this.drive, key, reading); } finally { key.fill(0); }
  }
  /** Opens the records only for as long as it takes to add to them. */
  save(change) { const p = this.#save(change); this.#working = p.then(() => {}, () => {}); return p; }
  async #save(change) {
    await this.ready; this.#need();
    const f = await this.drive.read("vault.json"), v = f && readVault(f.bytes); this.#need();
    if (v?.vaultId !== this.vaultId || v.keyId !== this.keyId) { this.close(); throw new ClosedError(); }   // the password was reset meanwhile
    const [master, ...olds] = this.#keys, store = this.#store = new RecordStore({ drive: this.drive, local: this.local, master, vaultId: this.vaultId, olds, now: this.now });
    this.onStore(store);
    try {
      let r;
      try { r = await store.load(); } catch (e) { if (!(e instanceof DriveError)) this.close(); throw e instanceof DriveError ? e : new ClosedError(); }   // something is wrong with the records: the user has to see it
      if (r.source !== "onedrive") throw new DriveError("OneDrive can't be reached.", { code: "offline" });
      this.#need();
      return await store.save(change);
    } finally { this.#store = null; await store.close(); }
  }
}
