// Everything the app does with the vault, without any screens: set up, unlock, lock, save, change keys.
import { createVault, unlockWithPassword, unlockWithRecovery, unlockWithPasskey, changePassword, replaceRecovery, addPasskey, removePasskey,
  startReset, previousMasters, nextRevision, readVault, writeVault, b64, unb64 } from "./vault.js";
import { open, randomBytes, sealedWith, VaultError } from "./crypto.js";
import { RecordStore, setUpVault, hasLeftovers, putAside, mergeRecords, startedFrom, emptyRecords, putItem } from "./records.js";
import { ConflictError } from "./onedrive.js";
import { drafts } from "./local.js";
import { sendFile, sendReading, fetchFile, openBlob, relockFiles, removeFiles, filesIn } from "./files.js";
import { draftAsNote } from "./entries.js";
import { Session } from "./session.js";
import { AfterLock } from "./after-lock.js";
import { Kept } from "./kept.js";
import { createPasskey, getPrf } from "./passkey.js";

const VAULT = "vault.json", DRAFT = "note";
const TROUBLE = ["missing", "rollback", "newer-format", "auth", "format", "key", "older-key", "vault-missing", "vault-older", "vault-replaced"];   // the records can't be used as they are

const MESSAGES = {
  locked: "The records are locked.",
  exists: "Another device has already set up a vault here.",
  changed: "Another device changed the security settings at the same time. Start again.",
  "reset-elsewhere": "The password was reset on another device. Lock the app and unlock it with the new password.",
  "passkey-gone": "Face ID or Touch ID was turned off for this device. Use your password.",
  "vault-older": "OneDrive has an older copy of the file that unlocks your records.",
  "vault-replaced": "OneDrive has a different vault from the one on this device.",
  "older-key": "The records file in OneDrive is locked with a different key.",
  "vault-missing": "The file that unlocks your records is missing from OneDrive.",
};
export class KeeperError extends Error {
  constructor(code) { super(MESSAGES[code]); this.name = "KeeperError"; this.code = code; }
}

export class Keeper {
  vault = null; store = null; trouble = null; source = null; problem = null; mustSetPassword = false;
  /**
   * What this device had under another key file, kept whenever that file changes: { id, at, why, vault, device, draft, must, pending, all }.
   * why the file changed: "reset" (on another device), "chosen" (the older or different one was picked here), "back" (undone here).
   * must: it has something that may not be in OneDrive. pending: the records haven't opened since, so it may be the good one.
   * all: everything in it may be missing from OneDrive, not only the unsent changes.
   */
  #archives = [];
  resetProblem = false; finishingReset = Promise.resolve();
  /** Set by the screens: returns unfinished typing, or null. */
  draft = () => null;
  /** Set by the scanner: whether it has something to finish after locking, and what then gets the stand-in for this keeper. */
  unfinished = () => false;
  standIn = () => {};
  #after = null; #leaving = false; #shut = null;
  #turn = 0; #pending = null; #pendingPasskey = null; #refreshing = Promise.resolve(); #closing = Promise.resolve(); #olds = [];
  #vaultProblem = null; #opening = false; #fresh = false; #keepDraft = true;

  constructor({ drive, local, passkeys = { create: createPasskey, get: getPrf }, refreshWait = 1500, session = {}, onLocked = () => {}, onStandIn = () => {}, keep = null, now = Date.now }) {
    Object.assign(this, { drive, local, passkeys, refreshWait, now, onStandIn });
    /** Copies of the documents on this device, only where asked for. */
    this.kept = keep && new Kept({ drive, local, records: () => this.records, keyIds: () => (this.vault ? [this.vault.keyId, ...this.vault.previous.map((x) => x.keyId)] : []), ...keep });
    this.session = new Session({ ...session, onLock: () => { this.kept?.stop(); this.#handOver(); return this.#keepDraft ? this.saveDraft() : null; }, onLocked: () => { this.#forget(); onLocked(); } });
  }

  get unlocked() { return this.session.unlocked; }
  get records() { return this.store?.records ?? null; }
  get unsent() { return !!this.store?.unsent; }
  /** Kept notes to offer, or null. The password from that time opens them. */
  get archived() { return this.#archives.findLast((a) => a.must) || null; }
  get canGoBack() { return this.#archives.some((a) => a.pending); }
  /** Why the key file last changed, until the records have opened with it. */
  get changedBy() { return this.#archives.findLast((a) => a.pending)?.why || null; }
  get canRestoreHere() { return !!this.store?.records; }
  #need() { if (!this.unlocked) throw new KeeperError("locked"); }
  #limit(work) { let t; return Promise.race([work, new Promise((ok) => { t = setTimeout(ok, this.refreshWait); })]).finally(() => clearTimeout(t)); }

  // ---------------------------------------------------------------- vault.json
  async #read() {
    const f = await this.drive.read(VAULT);
    if (!f) throw new KeeperError("vault-missing");
    return { vault: readVault(f.bytes), etag: f.etag };
  }
  async #adopt(vault) { this.vault = vault; await this.local.set("vault", writeVault(vault)).catch(() => {}); }

  /** What is odd about OneDrive's vault.json compared with this device's, if anything. Never adopt it then without asking. */
  #compare(theirs, ours = this.vault) {
    if (!ours) return null;
    if (theirs.vaultId !== ours.vaultId) return "vault-replaced";
    if (theirs.revision < ours.revision) return "vault-older";
    return theirs.revision === ours.revision && String(writeVault(theirs)) !== String(writeVault(ours)) ? "vault-older" : null;
  }

  /** "new" | "locked" | "leftover" (records without their key file) | "vault-missing" | "vault-older" | "vault-replaced" */
  async start() {
    await this.#limit(this.#closing);
    this.#archives = await this.local.get("archives") || [];
    const kept = await this.local.get("vault");
    if (!kept) {
      const f = await this.drive.read(VAULT);
      if (f) { await this.#adopt(readVault(f.bytes)); return "locked"; }
      return await hasLeftovers(this.drive) ? "leftover" : "new";
    }
    this.vault = readVault(kept);
    // Don't hold up unlocking for a slow connection. Without one, the copy on this device is used.
    this.#refresh();
    await this.#limit(this.#refreshing);
    return this.#vaultProblem || "locked";
  }

  #refresh() {
    this.#vaultProblem = null;
    this.#refreshing = (async () => {
      const { vault } = await this.#read();
      if (this.#opening || this.unlocked) return;   // too late: sync() finds out instead
      this.#vaultProblem = this.#compare(vault);
      if (!this.#vaultProblem) await this.#change(vault);
    })().catch((e) => { if ((e.code === "vault-missing" || e.code === "format") && !this.#opening && !this.unlocked) this.#vaultProblem = "vault-missing"; });
  }

  async #keepArchives(list) { await (list.length ? this.local.set("archives", list) : this.local.remove("archives")); this.#archives = list; }

  /** Switches this device to another vault.json. If its key is different, everything held under the old one is kept. */
  async #change(vault, why = "reset") {
    const back = this.#archives.findLast((a) => a.pending && a.vaultId === vault.vaultId && readVault(a.vault).keyId === vault.keyId);
    if (back && why === "reset") why = "back";   // going back was interrupted after OneDrive had the file
    const old = this.vault, draftKey = `draft:${DRAFT}`;
    if (old) {
      const device = await this.local.get("device"), draft = await this.local.get(draftKey), unsent = !!await this.local.get("unsent");
      const opens = new Set([vault.keyId, ...vault.previous.map((p) => p.keyId)]), shut = (blob) => blob && !opens.has(sealedWith(blob));
      const changed = vault.keyId !== old.keyId;
      if (changed) await this.#after?.close();
      if (changed || shut(device) || shut(draft)) {
        const must = (unsent && !!device) || !!draft || (!!device && vault.vaultId !== old.vaultId);
        // If this fails, nothing below happens.
        await this.#keepArchives([...this.#archives, { id: b64(randomBytes(8)), why, vaultId: old.vaultId, vault: writeVault(old), device, draft, unsent, at: new Date().toISOString(), must, pending: changed }]);
        for (const k of ["device", "unsent", draftKey]) await this.local.remove(k);
      }
    }
    if (back) {   // this device still has what belongs to that key file
      for (const [k, v] of [["device", back.device], ["unsent", back.unsent], [draftKey, back.draft]]) if (v) await this.local.set(k, v);
      await this.#keepArchives(this.#archives.filter((a) => a.id !== back.id));
    }
    await this.#adopt(vault);
  }
  /** The records opened, so the key file is right: only archives with something to add are still needed. Tidying: it may fail. */
  async #settleArchives() {
    if (this.canGoBack) await this.#keepArchives(this.#archives.filter((a) => a.must).map((a) => ({ ...a, pending: false }))).catch(() => {});
  }

  /**
   * Undoes the latest change of key file: this device's earlier one goes back to OneDrive. Ends locked.
   * password: the one from before the change. It will open the records again on every device, so it must be known.
   */
  async goBack(password) {
    const a = this.#archives.findLast((x) => x.pending);
    if (!a) return;
    await this.#confirm(readVault(a.vault), password);
    const vault = await this.#putBack(readVault(a.vault));   // OneDrive first: if this fails, nothing here has changed
    if (this.store) this.store.retired = true;               // it must not write over what is put back
    await this.#change(vault, "back");
    this.#vaultProblem = null;
    this.#keepDraft = false;
    try { await this.lock(); } finally { this.#keepDraft = true; }
  }

  /** Puts this device's vault.json back in OneDrive, keeping a copy of the one it replaces. */
  async putVaultBack() { await this.#adopt(await this.#putBack(readVault(await this.local.get("vault")))); }
  async #putBack(mine) {
    const f = await this.drive.read(VAULT);
    if (f) await putAside(this.drive, f.bytes, "json");
    let theirs = null;
    try { theirs = f && readVault(f.bytes); } catch { /* damaged: replace it */ }
    // Above both, so no device takes it for an older copy.
    if (theirs && theirs.vaultId === mine.vaultId) mine = { ...mine, revision: nextRevision(mine, theirs) };
    await this.drive.write(VAULT, writeVault(mine), f?.etag ?? null);
    return mine;
  }
  async useOneDriveVault() { await this.#change((await this.#read()).vault, "chosen"); this.#vaultProblem = null; }

  // ---------------------------------------------------------------- kept from another key
  async dropArchive() { const a = this.archived; if (a) await this.#keepArchives(this.#archives.filter((x) => x.id !== a.id)); }

  /** Adds what was kept to the records, and brings back its draft. password: the one it was locked with. */
  async openArchive(password) {
    this.#need();
    const a = this.archived;
    if (!a) return;
    const vault = readVault(a.vault), master = await unlockWithPassword(vault, password), keys = [master, ...await previousMasters(vault, master)];
    const read = async (blob, type, id) => {
      for (const k of keys) try { return JSON.parse(new TextDecoder().decode(await open(k, type, id, blob))); } catch (e) { if (e.code !== "key") throw e; }
      throw new VaultError("key");
    };
    try {
      const d = a.device && await read(a.device, "device", "records"), value = a.draft && await read(a.draft, "draft", DRAFT);
      const there = new Set(filesIn(this.records)), files = [...filesIn(d?.mine || d?.base).filter((id) => !there.has(id)), ...(value?.files || []).map((f) => f.id)];
      await relockFiles(this.drive, this.session.master, files, keys);
      if (d) {
        const known = a.vaultId === this.vault.vaultId;
        if (!known || a.all || d.mine) await this.save((r) => { r.items = mergeRecords(known && !a.all ? startedFrom(d, r.tags) : emptyRecords(), d.mine || d.base, r).records.items; });
      }
      if (value) {
        if (!await this.loadDraft()) await drafts(this.local, this.session.master).save(DRAFT, value);
        else await this.save((r) => { putItem(r, draftAsNote(value)); });
      }
    } finally { for (const k of keys) k.fill(0); }
    await this.#keepArchives(this.#archives.filter((x) => x.id !== a.id));
  }

  // ---------------------------------------------------------------- attachments
  /** Sends a file at once, so locking while the form is open loses nothing. */
  async attach(file, onProgress) {
    this.#need();
    const turn = this.#turn, master = this.session.master.slice();
    try {
      const f = await sendFile(this.drive, master, file, onProgress, async (x, blob) => { if (turn === this.#turn) await this.kept?.put(x, blob); });
      if (turn !== this.#turn) throw new KeeperError("locked");
      return f;
    } finally { master.fill(0); }
  }
  async openFile(f) {
    this.#need();
    const turn = this.#turn, keys = [this.session.master, ...this.#olds], copy = f.kind && await this.kept?.get(f.id);
    let bytes = copy ? await openBlob(keys, f.id, copy) : null;
    if (turn !== this.#turn) { bytes?.fill(0); throw new KeeperError("locked"); }
    if (copy && !bytes) await this.kept.remove(f.id);   // damaged: OneDrive has the real one
    bytes ??= await fetchFile(this.drive, keys, f, async (blob) => { if (f.kind && turn === this.#turn) await this.kept?.put(f, blob); });
    if (turn !== this.#turn) { bytes.fill(0); throw new KeeperError("locked"); }
    return bytes;
  }
  /** Brings the copies on this device up to date, as long as the records are open. */
  async fillKept() { if (this.kept && this.unlocked && !this.trouble && this.records) await this.kept.fill(); }
  async saveReading(reading) {
    this.#need();
    const turn = this.#turn, master = this.session.master.slice();
    try { const f = await sendReading(this.drive, master, reading); if (turn !== this.#turn) throw new KeeperError("locked"); return f; } finally { master.fill(0); }
  }
  async openReading(f) { return JSON.parse(new TextDecoder().decode(await this.openFile({ ...f, name: "What was read" }))); }
  /** Tidying, only when everything is certain: any doubt or error means nothing is removed. */
  async removeUnused() {
    this.#need();
    await this.sync();
    if (this.unsent || this.trouble || this.source !== "onedrive" || this.vault.previous.length || this.#archives.length) return;
    const used = new Set(filesIn(this.records)), draft = await this.loadDraft();
    for (const f of [...(this.draft()?.files || []), ...(draft?.files || [])]) used.add(f.id);
    for (const b of await this.listBackups()) for (const id of filesIn(await this.store.openBackup(b.name))) used.add(id);
    this.#need();
    const since = Math.min(...Object.values(this.records.items).map((i) => Date.parse(i.created || i.changed)));
    await removeFiles(this.drive, used, this.now(), since);
  }

  /** The newest vault.json, as long as it still uses the key this device is unlocked with. */
  async #readSame() {
    const r = await this.#read(), problem = this.#compare(r.vault);
    if (problem) throw new KeeperError(problem);
    if (r.vault.keyId !== this.vault.keyId) throw new KeeperError("reset-elsewhere");
    return r;
  }

  /** Applies a change to the newest vault.json, again if another device got there first. */
  async #update(change) {
    this.#need();
    for (let i = 0; i < 4; i++) {
      const { vault, etag } = await this.#readSame(), next = { ...await change(vault), revision: nextRevision(vault) };
      this.#need();   // it may have been locked, and the key wiped, during the change
      try { await this.drive.write(VAULT, writeVault(next), etag); } catch (e) { if (e instanceof ConflictError) continue; throw e; }
      await this.#adopt(next);
      return;
    }
    throw new KeeperError("changed");
  }

  // ---------------------------------------------------------------- setting up
  async prepare(password) {
    this.#pending = { kind: "setup", ...await createVault({ password }) };
    return { recoveryText: this.#pending.recoveryText };
  }
  async finishSetup({ setAside = false } = {}) {
    const p = this.#pending;
    if (p?.kind !== "setup") throw new KeeperError("changed");
    try { await setUpVault({ drive: this.drive, vault: p.vault, master: p.master, setAside }); }
    catch (e) {
      if (e.code !== "exists") throw e;
      if ((await this.#read()).vault.keyId !== p.vault.keyId) throw new KeeperError("exists");   // otherwise an earlier try did arrive
    }
    await this.#adopt(p.vault);
    await this.#openStore(p.master.slice(), ++this.#turn);   // a copy: if this fails, it can be tried again
    p.master.fill(0); this.#pending = null; this.#fresh = true;
  }

  // ---------------------------------------------------------------- unlocking and locking
  unlockPassword(text) { return this.#unlock((v) => unlockWithPassword(v, text)); }
  async unlockRecovery(text) { await this.#unlock((v) => unlockWithRecovery(v, text)); this.mustSetPassword = true; }

  async unlockPasskey() {
    const here = await this.local.get("passkey");
    if (!here) throw new KeeperError("passkey-gone");
    const id = unb64(here.id), prf = await this.passkeys.get(id);   // first: some browsers only allow it right after a tap
    await this.#unlock(async (v) => {
      if (!v.passkeys.some((p) => p.id === here.id)) { await this.local.remove("passkey"); throw new KeeperError("passkey-gone"); }
      return unlockWithPasskey(v, id, prf);
    });
  }

  async #unlock(how) {
    const turn = ++this.#turn;
    await this.#limit(this.#refreshing);
    if (this.#vaultProblem) throw new KeeperError(this.#vaultProblem);
    this.#opening = true;
    try { await this.#openStore(await how(this.vault), turn); } catch (e) { this.#opening = false; this.#refresh(); throw e; }
    this.#opening = false;
  }

  async #openStore(master, turn) {
    const check = () => { if (turn !== this.#turn) throw new KeeperError("locked"); };
    let store;
    try {
      const olds = await previousMasters(this.vault, master);
      await this.#limit(Promise.all([this.#closing, this.#after?.close()]));
      check();
      this.last && (this.last.retired = true);
      store = new RecordStore({ drive: this.drive, local: this.local, master, vaultId: this.vault.vaultId, olds, now: this.now });
      const trouble = await this.#load(store);
      check();
      this.store = this.last = store; this.trouble = trouble; this.#olds = olds;
      this.session.unlock(master);
      if (!trouble && this.source === "onedrive") await this.#settleArchives();
    } catch (e) { store?.close(); master.fill(0); throw e; }
    if (this.vault.previous.length && !this.trouble) this.finishingReset = this.#finishReset().catch(() => {});
  }

  async #load(store) {
    try { const r = await store.load(); this.source = r.source; this.problem = r.problem || null; return null; }
    catch (e) {
      if (e.code === "key") return this.#whichKey(e);
      if (TROUBLE.includes(e.code)) return e;
      throw e;
    }
  }
  /** The records use another key. Was the password reset elsewhere, or is one of the two files an older copy? */
  async #whichKey(e) {
    let r;
    try { r = await this.#read(); } catch (x) { return TROUBLE.includes(x.code) || x.code === "vault-missing" ? x : e; }
    const problem = this.#compare(r.vault) || (r.vault.keyId === this.vault.keyId ? "older-key" : null);
    return problem ? new KeeperError(problem) : e;
  }

  async lock() { this.#turn++; await this.session.lock(); }
  /** Before sleep and quitting: locks, and nothing goes on afterwards. */
  async leave() {
    this.#leaving = true;
    try { this.#after?.close(); await this.lock(); this.#after?.close(); } finally { this.#leaving = false; }
  }
  /** While the key is still here: a copy of it for finishing what is being scanned. */
  #handOver() {
    if (this.#leaving || !this.#keepDraft || !this.store || this.trouble || !this.unfinished()) return;
    this.#after = new AfterLock({ drive: this.drive, local: this.local, keys: [this.session.master, ...this.#olds], vaultId: this.vault.vaultId, keyId: this.vault.keyId, now: this.now,
      ready: new Promise((ok) => { this.#shut = ok; }), onStore: (s) => { this.last = s; } });
    this.standIn(this.#after); this.onStandIn(this.#after);
  }
  #forget() {
    this.#turn++;
    this.#closing = this.store?.close() || Promise.resolve();
    this.#shut?.(this.#closing); this.#shut = null;
    this.#pending?.master?.fill(0);
    for (const k of this.#olds) k.fill(0);
    Object.assign(this, { store: null, trouble: null, source: null, problem: null, mustSetPassword: false });
    this.#fresh = false; this.#pending = this.#pendingPasskey = null; this.#olds = [];
  }

  /** Leaves OneDrive alone. */
  async forgetDevice() {
    this.#keepDraft = false; this.kept?.stop();
    try { await this.lock(); await Promise.all([this.#closing, this.#after?.close()]); await this.local.clear(); } finally { this.#keepDraft = true; }
    this.vault = null; this.#archives = [];
  }

  // ---------------------------------------------------------------- unfinished typing
  async saveDraft() {
    const value = this.draft();
    if (!value || !this.session.held) return;
    const saving = drafts(this.local, this.session.master).save(DRAFT, value);
    this.#drafting = Promise.allSettled([this.#drafting, saving]);
    await saving;
  }
  async loadDraft() {
    this.#need();
    for (const key of [this.session.master, ...this.#olds]) {
      try { return await drafts(this.local, key).load(DRAFT); } catch (e) { if (!(e instanceof VaultError)) throw e; }
    }
    return null;
  }
  #drafting = null;
  /** After any save still on its way, which would bring it back. */
  async dropDraft() { await this.#drafting; await this.local.remove(`draft:${DRAFT}`); }

  // ---------------------------------------------------------------- records
  async save(change) {
    this.#need();
    const r = await this.store.save(change);
    this.problem = r.problem || null;
    if (r.sent) this.source = "onedrive";
    if (TROUBLE.includes(r.problem)) await this.sync().catch(() => {});   // find out exactly what is wrong
    return r;
  }
  /** Sends anything waiting and fetches changes from other devices. */
  async sync() {
    this.#need();
    const store = this.store, trouble = await this.#load(store);
    if (store !== this.store) throw new KeeperError("locked");
    this.trouble = trouble;
    if (trouble) throw trouble;
    if (this.source === "onedrive") await this.#settleArchives();
  }
  async #repair(work) { this.#need(); await work(this.store); this.trouble = null; await this.#settleArchives(); }
  async resolveRollback(choice) {
    this.#need();
    // Without a copy here to back up, the kept one is the only place the newer records are.
    if (!this.store.records) await this.#keepArchives(this.#archives.map((a) => (a.pending && a.device ? { ...a, must: true, all: true } : a)));
    return this.#repair((s) => s.resolveRollback(choice));
  }
  restoreMissing() { return this.#repair((s) => s.restoreMissing()); }
  startEmpty() { return this.#repair((s) => s.startEmpty()); }
  restoreBackup(name) { return this.#repair((s) => s.restoreBackup(name)); }
  listBackups() { this.#need(); return this.store.listBackups(); }

  // ---------------------------------------------------------------- Face ID / Touch ID
  async hasPasskey() { return !!await this.local.get("passkey"); }
  /** current: the password, needed except straight after setting up or resetting. Returns false when the second prompt was cancelled: call again to finish with the same passkey. */
  async addPasskey(name, current) {
    this.#need();
    const p = this.#pendingPasskey || await this.passkeys.create();
    this.#pendingPasskey = p;
    if (!p.prf) {
      if (!p.asked) { p.asked = true; return false; }
      p.prf = await this.passkeys.get(p.credentialId);
    }
    await this.#update(async (v) => { await this.#allow(v, current); return addPasskey(v, this.session.master, { ...p, name }); });
    await this.local.set("passkey", { id: b64(p.credentialId) });
    this.#pendingPasskey = null;
    return true;
  }
  async removePasskey(credentialId, current) {
    await this.#update(async (v) => { await this.#confirm(v, current); return removePasskey(v, credentialId); });
    if ((await this.local.get("passkey"))?.id === b64(credentialId)) await this.local.remove("passkey");
  }

  // ---------------------------------------------------------------- password and recovery code
  get needsPassword() { return !this.#fresh; }
  async #allow(vault, current) { if (!this.#fresh) await this.#confirm(vault, current); }
  async #confirm(vault, current) {
    if (typeof current !== "string") throw new VaultError("auth");
    (await unlockWithPassword(vault, current)).fill(0);
  }

  /** current may be null only straight after unlocking with the recovery code. */
  async changePassword(current, next) {
    this.#need();
    if (current === null && !this.mustSetPassword) throw new VaultError("auth");
    await this.#update(async (v) => {
      if (current !== null) await this.#confirm(v, current);
      return changePassword(v, this.session.master, next);
    });
    this.mustSetPassword = false;
  }

  /** Throws unless this is the password now. */
  async confirmPassword(password) { this.#need(); await this.#confirm((await this.#readSame()).vault, password); }

  /** The new code replaces the old one only at commitRecovery(). */
  async prepareRecovery(current) {
    this.#need();
    await this.#confirm((await this.#readSame()).vault, current);
    const { vault, recoveryText } = await replaceRecovery(this.vault, this.session.master);
    this.#pending = { kind: "recovery", recovery: vault.recovery };
    return { recoveryText };
  }
  async commitRecovery() {
    const p = this.#pending;
    if (p?.kind !== "recovery") throw new KeeperError("changed");
    await this.#update((v) => ({ ...v, recovery: p.recovery }));
    this.#pending = null;
  }

  // ---------------------------------------------------------------- exposed password
  /** Nothing changes until commitReset(). */
  async prepareReset(current, next) {
    this.#need();
    const { vault, etag } = await this.#readSame();
    await this.#confirm(vault, current);
    this.#pending = { kind: "reset", etag, ...await startReset(vault, this.session.master, next) };
    return { recoveryText: this.#pending.recoveryText };
  }
  /** Safe to call again after a lost connection. Later interruptions finish by themselves after the next unlock. */
  async commitReset(onProgress = () => {}) {
    this.#need();
    const p = this.#pending, turn = this.#turn;
    if (p?.kind !== "reset") throw new KeeperError("changed");
    const there = await this.#read();
    if (there.vault.keyId !== p.vault.keyId) {   // otherwise an earlier try did arrive
      if (there.etag !== p.etag) throw new KeeperError("changed");
      try { await this.drive.write(VAULT, writeVault(p.vault), p.etag); } catch (e) { throw e instanceof ConflictError ? new KeeperError("changed") : e; }
    }
    this.#need();   // if it was locked meanwhile, the next unlock takes the new vault from OneDrive
    const master = p.master.slice(), draft = await this.loadDraft();
    await this.store.close();   // anything it was still saving is on this device by now
    if (turn !== this.#turn) { master.fill(0); throw new KeeperError("locked"); }
    this.#pending = null; p.master.fill(0);
    await this.#adopt(p.vault);
    await this.local.remove("passkey");
    if (draft) await drafts(this.local, master).save(DRAFT, draft);
    const old = this.session.master;
    this.onProgress = onProgress;
    await this.#openStore(master, turn);
    old.fill(0); this.#fresh = true;
    await this.finishingReset;
    if (this.trouble) throw this.trouble;
  }
  onProgress = () => {};
  /** How many copies were set aside in OneDrive. A reset doesn't touch them: they may be all that is left of other records. */
  async setAside() { return (await this.drive.list("aside")).length; }
  async #finishReset() {
    const store = this.store;
    try {
      const { failed } = await store.continueReset((n, of) => this.onProgress(n, of));
      this.resetProblem = failed.length > 0;
      if (!failed.length && store === this.store) await this.#adopt((await this.#readSame()).vault);
    } catch (e) { this.resetProblem = true; throw e; }
  }
}
