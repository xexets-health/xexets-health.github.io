// All records, in one encrypted file (records.bin), changed from several devices and merged item by item.
import { seal, open, randomBytes, keyId, VaultError } from "./crypto.js";
import { readVault, writeVault, finishReset } from "./vault.js";
import { ConflictError, DriveError } from "./onedrive.js";

const FORMAT = 1, TAGS = 200, KEEP = 12, WEEK = 7 * 86400000;
export const EMPTY_SIZE = 150;   // records.bin with nothing in it is smaller than this
const FILE = "records.bin", VAULT = "vault.json", FOLDERS = ["files", "suggestions", "backups"];

const MESSAGES = {
  missing: "The records file is missing from OneDrive.",
  rollback: "OneDrive has an older copy of your records than this device.",
  "newer-format": "These records were saved by a newer version of the app. Reload to update.",
  closed: "The records are locked.",
  exists: "There is already a vault in this OneDrive.",
  leftover: "OneDrive has encrypted records, but the file that unlocks them is missing.",
};
export class RecordsError extends Error {
  constructor(code, details = {}) { super(MESSAGES[code]); this.name = "RecordsError"; this.code = code; Object.assign(this, details); }
}

const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const encode = (v) => new TextEncoder().encode(JSON.stringify(v));
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const same = (a, b) => stable(a) === stable(b);
const live = (doc) => Object.values(doc.items).filter((i) => !i.deleted);

export const emptyRecords = () => ({ format: FORMAT, revision: 0, tags: [], items: {} });

export function putItem(records, item, when = new Date().toISOString()) {
  const id = item.id || hex(randomBytes(16));
  return (records.items[id] = { ...item, id, created: item.created || when, changed: when });
}
export function deleteItem(records, id, when = new Date().toISOString()) { records.items[id] = { id, deleted: true, changed: when }; }

/** The same content always gets the same ID, so repeating an interrupted merge can't add a second copy. Not a security measure. */
function contentId(text) {
  let h = [1779033703, 3144134277, 1013904242, 2773480762];
  for (let i = 0; i < text.length; i++) h = h.map((x, n) => { const y = Math.imul(x ^ text.charCodeAt(i), 2654435761 + n * 1013904226); return y ^ (y >>> 15); });
  return h.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

/** base is what both sides started from. Nothing passed in is changed. */
export function mergeRecords(base, mine, theirs) {
  const items = {}, conflicts = [];
  for (const id of new Set([...Object.keys(theirs.items), ...Object.keys(mine.items), ...Object.keys(base.items)])) {
    const b = base.items[id], m = mine.items[id], t = theirs.items[id];
    let keep;
    if (same(m, t) || same(b, m)) keep = t;
    else if (same(b, t)) keep = m;
    else if (!m || m.deleted) keep = t || m;         // an edit beats a deletion
    else if (!t || t.deleted) keep = m;
    else {
      keep = t;
      const copy = contentId(stable(m));
      items[copy] = { ...m, id: copy, conflictOf: id };
      conflicts.push(copy);
    }
    if (keep) items[id] = keep;
  }
  return { records: structuredClone({ ...theirs, items }), conflicts };
}

/** After a rollback there is no common starting point: for each item, the most recently changed version wins. */
function newest(a, b) {
  const items = { ...b.items };
  for (const [id, i] of Object.entries(a.items)) if (!items[id] || i.changed >= items[id].changed) items[id] = i;
  return items;
}
const joinTags = (...lists) => [...new Set(lists.flat())];

function parse(bytes) {
  let d;
  try { d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { throw new VaultError("format"); }
  if (Number.isInteger(d?.format) && d.format > FORMAT) throw new RecordsError("newer-format");
  if (d?.format !== FORMAT || !Number.isInteger(d.revision) || !Array.isArray(d.tags) || !d.items || typeof d.items !== "object") throw new VaultError("format");
  return d;
}

/** Records first, vault.json last: if vault.json exists, setup finished. */
export async function setUpVault({ drive, vault, master, setAside = false }) {
  if (await drive.read(VAULT)) throw new RecordsError("exists");
  const there = await drive.read(FILE);
  if (there) {
    // Never throw away records just because their key file is missing.
    if (there.bytes.length > EMPTY_SIZE && !setAside) throw new RecordsError("leftover");
    await drive.write(`aside/${hex(randomBytes(8))}.bin`, there.bytes);
  }
  const first = { ...emptyRecords(), revision: 1, tags: [hex(randomBytes(4))] };
  await drive.write(FILE, await seal(master, "records", "main", encode(first)), there?.etag ?? null);
  try { await drive.write(VAULT, writeVault(vault)); }
  catch (e) { throw e instanceof ConflictError ? new RecordsError("exists") : e; }
}

export class RecordStore {
  records = null; unsent = false; rollback = null; backupProblem = false; strandedCopy = false;
  #base = null; #etag = null; #seen = null; #queue = Promise.resolve();

  /** olds: earlier master keys, while an exposed-password reset is finishing. */
  constructor({ drive, local, master, vaultId = null, olds = [], now = Date.now }) { Object.assign(this, { drive, local, master: master.slice(), vaultId, olds: olds.map((k) => k.slice()), now }); }

  /** Lets a save in progress finish, then wipes the keys. Uses its own copies, so locking can wipe the session's at once. */
  close() {
    this.closing = true;
    return this.#queue.then(() => { for (const k of [this.master, ...this.olds]) k.fill(0); this.records = this.#base = this.rollback = null; });
  }
  #stillOpen() { if (this.closing) throw new RecordsError("closed"); }

  #serial(work) { if (this.closing) return Promise.reject(new RecordsError("closed")); const p = this.#queue.then(work); this.#queue = p.catch(() => {}); return p; }

  async #open(type, id, blob) {
    for (const key of [this.master, ...this.olds]) {
      try { return await open(key, type, id, blob); } catch (e) { if (e.code !== "key") throw e; }
    }
    throw new VaultError("key");
  }

  // ---------------------------------------------------------------- this device's copy
  async #fromDevice() {
    if (this.records) return;
    const seen = await this.local.get("seen");
    this.#seen = seen?.vaultId === this.vaultId ? seen : null;
    const blob = await this.local.get("device");
    if (!blob) return;
    let d;
    try { d = JSON.parse(new TextDecoder().decode(await this.#open("device", "records", blob))); }
    catch {   // another vault's, damaged, or left behind by a reset elsewhere. If it has unsent changes, keep it.
      if (!await this.local.get("unsent")) return;
      await this.local.set("stranded", blob);
      this.strandedCopy = true; return;
    }
    this.#base = d.base; this.#etag = d.etag; this.unsent = !!d.mine; this.records = d.mine || d.base;
  }
  async #toDevice() {
    if (this.retired) return;   // a newer store has taken over this device's copy
    await this.local.set("device", await seal(this.master, "device", "records", encode({ base: this.#base, etag: this.#etag, mine: this.unsent ? this.records : null })));
    await this.local.set("unsent", this.unsent);
    if (this.#seen) await this.local.set("seen", this.#seen);
  }

  // ---------------------------------------------------------------- OneDrive's copy
  async #remote() {
    const r = await this.drive.read(FILE);
    if (!r) throw new RecordsError("missing");
    const doc = parse(await this.#open("records", "main", r.bytes));
    const s = this.#seen;
    if (s && !doc.tags.includes(s.tag) && doc.revision < s.revision + TAGS) {
      this.rollback = { doc, etag: r.etag };
      const about = (d) => ({ items: live(d).length, changed: Object.values(d.items).map((i) => i.changed).sort().at(-1) || null });
      throw new RecordsError("rollback", { device: this.records && about(this.records), onedrive: about(doc) });
    }
    this.rollback = null;
    return { doc, etag: r.etag };
  }
  #saw(doc) { this.#seen = { vaultId: this.vaultId, revision: doc.revision, tag: doc.tags.at(-1) }; }

  load() {
    return this.#serial(async () => {
      await this.#fromDevice();
      let r;
      try { r = await this.#remote(); }
      catch (e) { if (e instanceof DriveError && this.records) return { records: this.records, source: "device", problem: e.code || "failed", conflicts: [] }; throw e; }
      if (!this.unsent) {
        this.records = this.#base = r.doc; this.#etag = r.etag; this.#saw(r.doc);
        await this.#toDevice();
        return { records: this.records, source: "onedrive", conflicts: [] };
      }
      const m = mergeRecords(this.#base, this.records, r.doc);
      Object.assign(this, { records: m.records }); this.#base = r.doc; this.#etag = r.etag; this.#saw(r.doc);
      await this.#toDevice();
      const sent = await this.#trySend();
      return { source: "onedrive", ...sent, records: this.records, conflicts: [...m.conflicts, ...sent.conflicts] };
    });
  }

  /** change(records) edits a copy. The change is kept on this device even when it can't be sent: check `sent`. */
  save(change) {
    return this.#serial(async () => {
      const next = structuredClone(this.records);
      change(next);
      this.records = next; this.unsent = true;
      const kept = await this.#toDevice().then(() => true, () => false);
      const r = await this.#trySend();
      if (!r.sent && !kept) throw new Error("This change couldn't be saved on this device or in OneDrive.");
      return { records: this.records, ...r };
    });
  }

  sync() { return this.#serial(async () => (this.unsent ? this.#trySend() : { sent: true, conflicts: [] })); }

  async #trySend() {
    try { return { sent: true, conflicts: await this.#send() }; }
    catch (e) { return { sent: false, problem: e.code || "failed", conflicts: [] }; }
  }

  async #send(force = false) {
    const conflicts = [];
    for (let i = 0; i < 6; i++) {
      const before = this.#base, tag = hex(randomBytes(4));
      const next = { ...this.records, revision: Math.max(this.#seen?.revision || 0, before?.revision || 0) + 1, tags: [...this.records.tags, tag].slice(-TAGS) };
      try {
        this.#etag = await this.drive.write(FILE, await seal(this.master, "records", "main", encode(next)), this.#etag);
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e;
        const r = await this.#remote(), m = mergeRecords(before || emptyRecords(), this.records, r.doc);
        conflicts.push(...m.conflicts);
        this.records = m.records; this.#base = r.doc; this.#etag = r.etag; this.#saw(r.doc);
        if (!force && same(m.records.items, r.doc.items)) { await this.#sent(r.doc); return conflicts; }   // an earlier attempt did arrive
        await this.#toDevice().catch(() => {});
        continue;
      }
      await this.#sent(next);
      if (before && Object.keys(before.items).length) await this.#weekly(before);
      return conflicts;
    }
    throw new ConflictError();
  }
  async #sent(doc) {
    this.records = this.#base = doc; this.unsent = false; this.rollback = null; this.#saw(doc);
    await this.#toDevice().catch(() => {});
  }

  // ---------------------------------------------------------------- when something is wrong
  resolveRollback(choice) {
    return this.#serial(async () => {
      const r = this.rollback;
      if (!r) return;
      const tags = joinTags(r.doc.tags, this.records.tags, this.#seen ? [this.#seen.tag] : []);
      if (choice === "accept-older") await this.#snapshot(this.records);   // must work before anything is replaced
      const items = choice === "accept-older" ? r.doc.items : newest(this.records, r.doc);
      this.records = { ...r.doc, items: structuredClone(items), tags }; this.#base = r.doc; this.#etag = r.etag; this.unsent = true;
      await this.#send(true);
    });
  }

  /** Puts this device's copy back when records.bin has gone. */
  restoreMissing() {
    return this.#serial(async () => {
      if (!this.records) throw new RecordsError("missing");
      this.#etag = null; this.unsent = true;
      await this.#send(true);
    });
  }

  // ---------------------------------------------------------------- backups
  async listBackups() { return (await this.drive.list("backups")).filter((b) => /^[a-z0-9-]+\.bin$/.test(b.name)).sort((a, b) => (a.name < b.name ? -1 : 1)); }

  async openBackup(name) {
    const f = await this.drive.read(`backups/${name}`);
    if (!f) throw new RecordsError("missing");
    return parse(await this.#open("backups", name.replace(/\.bin$/, ""), f.bytes));
  }

  restoreBackup(name) {
    return this.#serial(async () => {
      const doc = await this.openBackup(name);
      if (this.records) await this.#snapshot(this.records);
      const there = await this.drive.read(FILE);
      this.records = { ...doc, tags: joinTags(doc.tags, this.records?.tags || [], this.#seen ? [this.#seen.tag] : []) };
      this.#base = this.#base || emptyRecords(); this.#etag = there?.etag ?? null; this.unsent = true;
      await this.#send(true);
    });
  }

  async #snapshot(doc) {
    const stamp = new Date(this.now()).toISOString().replace(/\D/g, "").slice(0, 14), id = `${stamp}-${hex(randomBytes(4))}`, name = `${id}.bin`;
    await this.drive.write(`backups/${name}`, await seal(this.master, "backups", id, encode(doc)));
    if (!same(await this.openBackup(name), doc)) throw new VaultError("auth");
  }

  /** A failed backup never stops a save, and old backups go only once a new one has been read back. */
  async #weekly(doc) {
    try {
      if (this.now() < (await this.local.get("nextBackup") || 0)) return;
      const latest = (await this.listBackups()).at(-1), due = latest ? Date.parse(latest.changed) + WEEK : 0;
      if (this.now() >= due) {
        await this.#snapshot(doc);
        for (const b of (await this.listBackups()).slice(0, -KEEP)) await this.drive.remove(`backups/${b.name}`);
      }
      await this.local.set("nextBackup", this.now() >= due ? this.now() + WEEK : due);
      this.backupProblem = false;
    } catch { this.backupProblem = true; }
  }

  // ---------------------------------------------------------------- after an exposed password
  /** Re-encrypts everything still locked with an older key. Safe to stop at any point and run again, on any device. */
  async continueReset(onProgress = () => {}) {
    if (!this.olds.length) return { failed: [] };
    const id = await keyId(this.master), done = new Set([FILE]), failed = [];
    const current = (b) => hex(b.slice(4, 8)) === id;
    await this.#serial(async () => {
      const f = await this.drive.read(FILE);
      if (!f) throw new RecordsError("missing");
      if (!current(f.bytes) || this.unsent) await this.#send(true);
    });
    for (;;) {   // list again afterwards, in case another device added a file meanwhile. Saving still works during this.
      const paths = [];
      for (const folder of FOLDERS) for (const x of await this.drive.list(folder)) paths.push(`${folder}/${x.name}`);
      const todo = paths.filter((p) => !done.has(p));
      onProgress(done.size, done.size + todo.length);
      if (!todo.length) break;
      for (const [n, path] of todo.entries()) {
        this.#stillOpen();
        if (!await this.#reseal(path, current)) failed.push(path);
        done.add(path);
        onProgress(done.size, done.size + todo.length - n - 1);
      }
    }
    this.#stillOpen();
    if (failed.length) return { failed };   // keep the older key: it may still be needed for these
    for (let i = 0; i < 4; i++) {
      const v = await this.drive.read(VAULT), vault = readVault(v.bytes);
      if (vault.keyId !== id || !vault.previous.length) break;
      try { await this.drive.write(VAULT, writeVault(finishReset(vault)), v.etag); break; } catch (e) { if (!(e instanceof ConflictError)) throw e; }
    }
    this.olds = [];
    return { failed };
  }

  async #reseal(path, current) {
    const [type, name] = path.split("/"), id = name.replace(/\.bin$/, "");
    for (let i = 0; i < 3; i++) {
      const f = await this.drive.read(path);
      if (!f || current(f.bytes)) return true;
      let bytes;
      try { bytes = await this.#open(type, id, f.bytes); } catch { return false; }
      try { await this.drive.write(path, await seal(this.master, type, id, bytes), f.etag); return true; }
      catch (e) { if (!(e instanceof ConflictError)) throw e; }
    }
    return false;
  }
}
