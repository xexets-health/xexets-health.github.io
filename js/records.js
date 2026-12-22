// All records, in one encrypted file (records.bin), changed from several devices and merged item by item.
import { seal, open, randomBytes, keyId, VaultError, sealedWith } from "./crypto.js";
import { readVault, writeVault, finishReset } from "./vault.js";
import { ConflictError, DriveError } from "./onedrive.js";

const FORMAT = 1, TAGS = 200, KEEP = 12, WEEK = 7 * 86400000;
const LATEST = new Set(["text", "setting", "test"]);
const EMPTY_SIZE = 150;   // records.bin with nothing in it is smaller than this
const FILE = "records.bin", VAULT = "vault.json", FOLDERS = ["files", "suggestions", "backups"];

const MESSAGES = {
  missing: "The records file is missing from OneDrive.",
  rollback: "OneDrive has an older copy of your records than this device.",
  "newer-format": "These records were saved by a newer version of the app. Reload to update.",
  busy: "The records are being repaired. Try again in a moment.",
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
const content = ({ changed, created, ...rest }) => rest, isWaiting = (i) => i.type === "waiting";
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

const union = (a, b, key) => [...a, ...b.filter((x) => !a.some((y) => y[key] === x[key]))];
/** Two states of one waiting document. Photos joined on either side stay. */
function bothWaiting(m, t) {
  const [last, other] = m.changed > t.changed ? [m, t] : [t, m], [long, short] = m.files.length > t.files.length ? [m, t] : [t, m], files = union(long.files, short.files, "id"), readings = union(last.readings || [], other.readings || [], "file");
  return { ...last, files, readings, state: files.every((f) => readings.some((x) => x.file === f.id)) ? "read" : files.length === last.files.length ? last.state : "unread" };
}
/** Pages joined to a document on one side while it was checked or dismissed on the other: they go on waiting by themselves. */
export function leftWaiting(w, known) {
  const files = w.files.filter((f) => !known.has(f.id)), readings = (w.readings || []).filter((x) => files.some((f) => f.id === x.file));
  return files.length ? { type: "waiting", id: `more-${files[0].id}`, files, readings, state: readings.length === files.length ? "read" : "unread", created: w.created, changed: w.changed } : null;
}

/** base is what both sides started from. Nothing passed in is changed. */
export function mergeRecords(base, mine, theirs) {
  const items = {}, conflicts = [], more = [];
  for (const id of new Set([...Object.keys(theirs.items), ...Object.keys(mine.items), ...Object.keys(base.items)])) {
    const b = base.items[id], m = mine.items[id], t = theirs.items[id];
    let keep;
    if (same(m, t) || same(b, m)) keep = t;
    else if (same(b, t)) keep = m;
    else if (m && t && isWaiting(m) !== isWaiting(t)) {   // checked or dismissed on one device: that settles it
      keep = isWaiting(m) ? t : m; more.push(leftWaiting(isWaiting(m) ? m : t, new Set([...(b?.files || []), ...(keep.files || [])].map((f) => f.id))));
    }
    else if (m && t && !m.deleted && same(content(m), content(t))) keep = m.changed > t.changed ? m : t;   // the same thing done on both
    else if (!m || m.deleted) keep = t || m;         // an edit beats a deletion
    else if (!t || t.deleted) keep = m;
    else if (isWaiting(m) && isWaiting(t)) keep = bothWaiting(m, t);
    else if (LATEST.has(m.type) && m.type === t.type) keep = m.changed > t.changed ? m : t;   // nothing the user wrote: no second version
    else {
      keep = t;
      const copy = contentId(stable(m));
      items[copy] = { ...m, id: copy, conflictOf: id };
      conflicts.push(copy);
    }
    if (keep) items[id] = keep;
  }
  for (const w of more) if (w && !items[w.id]) items[w.id] = w;
  // A report that was edited here and deleted there comes back, and so must the results that went with it.
  for (const [id, b] of Object.entries(base.items)) {
    if ((b.type !== "result" && b.type !== "text") || !items[id]?.deleted || !items[b.entry] || items[b.entry].deleted) continue;
    const [edited] = [[mine, theirs], [theirs, mine]].filter(([x, y]) => x.items[b.entry] && !x.items[b.entry].deleted && y.items[b.entry]?.deleted).map(([x]) => x);
    if (edited?.items[id] && !edited.items[id].deleted) items[id] = edited.items[id];
  }
  return { records: structuredClone({ ...theirs, items }), conflicts };
}

/** After a rollback there is no common starting point: for each item, the most recently changed version wins. */
function newest(a, b) {
  const items = { ...b.items };
  for (const [id, i] of Object.entries(a.items)) if (!items[id] || i.changed >= items[id].changed) items[id] = i;
  return items;
}
/** What later changes were really made from: the known version, or one sent without a reply that did arrive after all. */
export function startedFrom({ base, tried = [] }, tags) {
  const n = tried.findLastIndex((t) => tags.includes(t.tag));
  return n < 0 ? base : { ...(base || emptyRecords()), items: Object.assign({}, base?.items, ...tried.slice(0, n + 1).map((t) => t.items)) };
}
const joinTags = (...lists) => [...new Set(lists.flat())];

function parse(bytes) {
  let d;
  try { d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { throw new VaultError("format"); }
  if (Number.isInteger(d?.format) && d.format > FORMAT) throw new RecordsError("newer-format");
  if (d?.format !== FORMAT || !Number.isInteger(d.revision) || !Array.isArray(d.tags) || !d.items || typeof d.items !== "object") throw new VaultError("format");
  return d;
}

export const putAside = (drive, bytes, type = "bin") => drive.write(`aside/${hex(randomBytes(8))}.${type}`, bytes);

/** Is there anything in OneDrive from a vault whose vault.json has gone? */
export async function hasLeftovers(drive) {
  const f = await drive.read(FILE);
  if (f && f.bytes.length > EMPTY_SIZE) return true;
  for (const folder of FOLDERS) if ((await drive.list(folder)).length) return true;
  return false;
}

/** Records first, vault.json last: if vault.json exists, setup finished. */
export async function setUpVault({ drive, vault, master, setAside = false }) {
  if (await drive.read(VAULT)) throw new RecordsError("exists");
  // Never throw away records just because their key file is missing.
  if (!setAside && await hasLeftovers(drive)) throw new RecordsError("leftover");
  const there = await drive.read(FILE);
  if (there) await putAside(drive, there.bytes);
  for (const b of await drive.list("backups")) {   // out of the way of the new vault's own backups
    const f = await drive.read(`backups/${b.name}`);
    if (f) await putAside(drive, f.bytes);
    await drive.remove(`backups/${b.name}`);
  }
  const first = { ...emptyRecords(), revision: 1, tags: [hex(randomBytes(4))] };
  await drive.write(FILE, await seal(master, "records", "main", encode(first)), there?.etag ?? null);
  try { await drive.write(VAULT, writeVault(vault)); }
  catch (e) { throw e instanceof ConflictError ? new RecordsError("exists") : e; }
}

/**
 * base is what this device last knew to be in OneDrive; records is that plus changes not sent yet (unsent).
 * Requests to OneDrive run one at a time (#queue), but a change is applied and stored on the device at once, whatever
 * the network is doing. So after every wait, network code merges into the current records and never puts back older ones.
 */
export class RecordStore {
  records = null; unsent = false; rollback = null; backupProblem = false; retired = false; replacing = false;
  /** Versions sent without hearing back, as { tag, items } with only what changed since the one before. */
  #tried = [];
  #base = null; #etag = null; #seen = null; #queue = Promise.resolve(); #disk = Promise.resolve(); #read = false;

  /** olds: earlier master keys, while an exposed-password reset is finishing. */
  constructor({ drive, local, master, vaultId = null, olds = [], now = Date.now }) { Object.assign(this, { drive, local, master: master.slice(), vaultId, olds: olds.map((k) => k.slice()), now }); }

  /** Lets a save in progress finish, then wipes the keys. Uses its own copies, so locking can wipe the session's at once. */
  close() {
    this.closing = true;
    return this.#queue.then(() => this.#disk).then(() => { for (const k of [this.master, ...this.olds]) k.fill(0); this.records = this.#base = this.rollback = null; });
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
    if (this.#read) return;
    const seen = await this.local.get("seen"), blob = await this.local.get("device");
    let d = null;
    // Unreadable means another vault's or damaged. Keeper archives another vault's copy before getting here.
    if (blob) try { d = JSON.parse(new TextDecoder().decode(await this.#open("device", "records", blob))); } catch { /* OneDrive has the real one */ }
    this.#seen = seen?.vaultId === this.vaultId ? seen : null;
    if (d) { this.#base = d.base; this.#etag = d.etag; this.#tried = d.tried || []; this.unsent = !!d.mine; this.records = d.mine || d.base; }
    this.#read = true;
    if (d && hex(blob.slice(4, 8)) !== await keyId(this.master)) await this.#toDevice().catch(() => {});   // from before a reset: the older key won't be around for long
  }
  /** Writes run in order, each storing the newest state. */
  #toDevice() {
    const p = this.#disk.then(async () => {
      if (this.retired) throw new RecordsError("closed");   // a newer store has taken over this device's copy
      const unsent = this.unsent, seen = this.#seen;
      await this.local.set("device", await seal(this.master, "device", "records", encode({ base: this.#base, etag: this.#etag, mine: unsent ? this.records : null, tried: this.#tried })));
      await this.local.set("unsent", unsent);
      if (seen) await this.local.set("seen", seen);
    });
    this.#disk = p.catch(() => {});
    return p;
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

  /** Takes in OneDrive's copy, keeping whatever hasn't been sent. */
  #take(doc, etag) {
    let conflicts = [];
    const base = startedFrom({ base: this.#base, tried: this.#tried }, doc.tags);
    this.#tried = [];
    if (this.unsent) { const m = mergeRecords(base || emptyRecords(), this.records, doc); this.records = m.records; conflicts = m.conflicts; }
    else this.records = doc;
    this.#base = doc; this.#etag = etag; this.#saw(doc);
    return conflicts;
  }

  load() {
    return this.#serial(async () => {
      await this.#fromDevice();
      let r;
      try { r = await this.#remote(); }
      catch (e) { if (e instanceof DriveError && this.records) return { records: this.records, source: "device", problem: e.code || "failed", conflicts: [] }; throw e; }
      const conflicts = this.#take(r.doc, r.etag);
      await this.#toDevice().catch(() => {});
      const sent = this.unsent ? await this.#trySend() : { conflicts: [] };
      return { source: "onedrive", ...sent, records: this.records, conflicts: [...conflicts, ...sent.conflicts] };
    });
  }

  /** change(records) edits a copy. The change is kept on this device even when it can't be sent: check `sent`. */
  async save(change) {
    this.#stillOpen();
    if (this.replacing) throw new RecordsError("busy");
    const next = structuredClone(this.records);
    change(next);
    this.records = next; this.unsent = true;
    const keeping = this.#toDevice().then(() => true, () => false);
    const r = await this.#serial(async () => { await keeping; return this.unsent ? this.#trySend() : { sent: true, conflicts: [] }; });
    if (!r.sent && !await keeping) throw new Error("This change couldn't be saved on this device or in OneDrive.");
    return { records: this.records, ...r };
  }

  sync() { return this.#serial(async () => (this.unsent ? this.#trySend() : { sent: true, conflicts: [] })); }

  async #trySend() {
    try { return { sent: true, conflicts: await this.#send() }; }
    catch (e) { return { sent: false, problem: e.code || "failed", conflicts: [] }; }
  }

  async #send(force = false) {
    const conflicts = [];
    let clashes = 0;
    while (clashes < 6) {
      const before = this.#base, mine = this.records, tag = hex(randomBytes(4));
      const next = { ...mine, revision: Math.max(this.#seen?.revision || 0, before?.revision || 0) + 1, tags: [...mine.tags, tag].slice(-TAGS) };
      const known = Object.assign({}, before?.items, ...this.#tried.map((t) => t.items));
      this.#tried = [...this.#tried, { tag, items: Object.fromEntries(Object.entries(next.items).filter(([id, i]) => !same(i, known[id]))) }];
      await this.#toDevice().catch(() => {});   // before sending, in case the app closes before the reply
      try {
        this.#etag = await this.drive.write(FILE, await seal(this.master, "records", "main", encode(next)), this.#etag);
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e;
        clashes++;
        const r = await this.#remote();
        conflicts.push(...this.#take(r.doc, r.etag));
        if (!force && same(this.records.items, r.doc.items)) { await this.#sent(r.doc); return conflicts; }   // an earlier attempt did arrive
        await this.#toDevice().catch(() => {});
        continue;
      }
      this.#tried = [];
      if (this.records !== mine) {   // changed again meanwhile: send that too
        this.records = { ...this.records, revision: next.revision, tags: next.tags }; this.#base = next; this.#saw(next); force = false;
        await this.#toDevice().catch(() => {});
        continue;
      }
      await this.#sent(next);
      if (before && Object.keys(before.items).length) await this.#weekly(before);
      if (this.unsent) continue;
      return conflicts;
    }
    throw new ConflictError();
  }
  async #sent(doc) {
    this.records = this.#base = doc; this.unsent = false; this.rollback = null; this.#saw(doc);
    await this.#toDevice().catch(() => {});
  }

  // ---------------------------------------------------------------- when something is wrong
  /** Repairs replace everything, so nothing may be saved while one runs. */
  #repair(work) { return this.#serial(async () => { this.replacing = true; try { return await work(); } finally { this.replacing = false; } }); }

  /** Replaces what is in OneDrive. If that fails, this device goes back to what it had. */
  async #replace(records, base, etag) {
    const was = { records: this.records, unsent: this.unsent, rollback: this.rollback }, wasBase = this.#base, wasEtag = this.#etag, wasSeen = this.#seen;
    this.records = records; this.#base = base; this.#etag = etag; this.#tried = []; this.unsent = true;
    try { await this.#send(true); }
    catch (e) { Object.assign(this, was); this.#base = wasBase; this.#etag = wasEtag; this.#seen = wasSeen; await this.#toDevice().catch(() => {}); throw e; }
  }
  /** The version to replace. A file this key can't open is copied to aside/ first: it may be good, and only locked differently. */
  async #standing() {
    const f = await this.drive.read(FILE);
    if (!f) return null;
    try { parse(await this.#open("records", "main", f.bytes)); } catch { await putAside(this.drive, f.bytes); }
    return f.etag;
  }

  resolveRollback(choice) {
    return this.#repair(async () => {
      const r = this.rollback;
      if (!r) return;
      if (!this.records && choice !== "accept-older") throw new RecordsError("missing");
      const tags = joinTags(r.doc.tags, this.records?.tags || [], this.#seen ? [this.#seen.tag] : []);
      if (choice === "accept-older" && this.records) await this.#snapshot(this.records);   // must work before anything is replaced
      const items = choice === "accept-older" ? r.doc.items : newest(this.records, r.doc);
      await this.#replace({ ...r.doc, items: structuredClone(items), tags }, r.doc, r.etag);
    });
  }

  /** Puts this device's copy back when records.bin has gone or can't be opened. */
  restoreMissing() {
    return this.#repair(async () => {
      if (!this.records) throw new RecordsError("missing");
      await this.#replace(this.records, this.#base, await this.#standing());
    });
  }

  /** When there is nothing left to restore. The unreadable file is kept in aside/. */
  startEmpty() { return this.#repair(async () => this.#replace(emptyRecords(), emptyRecords(), await this.#standing())); }

  // ---------------------------------------------------------------- backups
  /** Oldest first. made comes from the name: a reset rewrites the files, which changes OneDrive's own date. */
  async listBackups() {
    return (await this.drive.list("backups")).filter((b) => /^\d{14}-[a-f0-9]+\.bin$/.test(b.name)).sort((a, b) => (a.name < b.name ? -1 : 1))
      .map((b) => ({ ...b, made: b.name.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d).*/, "$1-$2-$3T$4:$5:$6Z") }));
  }

  async openBackup(name) {
    const f = await this.drive.read(`backups/${name}`);
    if (!f) throw new RecordsError("missing");
    return parse(await this.#open("backups", name.replace(/\.bin$/, ""), f.bytes));
  }

  restoreBackup(name) {
    return this.#repair(async () => {
      const doc = await this.openBackup(name);
      if (this.records) await this.#snapshot(this.records);
      const tags = joinTags(doc.tags, this.records?.tags || [], this.#seen ? [this.#seen.tag] : []);
      await this.#replace({ ...doc, tags }, this.#base || emptyRecords(), await this.#standing());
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
      const next = await this.local.get("nextBackup") || 0;
      if (this.now() < next && next <= this.now() + WEEK) return;
      // A device whose clock was wrong may have dated one in the future.
      const latest = (await this.listBackups()).filter((b) => Date.parse(b.made) <= this.now()).at(-1), due = latest ? Date.parse(latest.made) + WEEK : 0;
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
        if (!await this.#reseal(path, current) && await this.#ours(path)) failed.push(path);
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

  /** Files left by another vault use a key nobody here has, and can't hold up a reset. */
  async #ours(path) {
    const f = await this.drive.read(path), ids = await Promise.all(this.olds.map(keyId));
    return !!f && ids.includes(sealedWith(f.bytes));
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
