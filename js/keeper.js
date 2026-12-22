// Everything the app does with the vault, without any screens: set up, unlock, lock, save, change keys.
import { createVault, unlockWithPassword, unlockWithRecovery, unlockWithPasskey, changePassword, replaceRecovery, addPasskey, removePasskey,
  startReset, previousMasters, readVault, writeVault, b64, unb64 } from "./vault.js";
import { VaultError } from "./crypto.js";
import { RecordStore, setUpVault, EMPTY_SIZE } from "./records.js";
import { ConflictError } from "./onedrive.js";
import { drafts } from "./local.js";
import { Session } from "./session.js";
import { createPasskey, getPrf } from "./passkey.js";

const VAULT = "vault.json", DRAFT = "note";
const TROUBLE = ["missing", "rollback", "newer-format", "auth", "format", "key"];   // the records can't be used as they are

const MESSAGES = {
  locked: "The records are locked.",
  exists: "Another device has already set up a vault here.",
  changed: "Another device changed the security settings at the same time. Start again.",
  "reset-elsewhere": "The password was reset on another device. Lock the app and unlock it with the new password.",
  "passkey-gone": "Face ID or Touch ID was turned off for this device. Use your password.",
  "vault-missing": "The file that unlocks your records is missing from OneDrive.",
};
export class KeeperError extends Error {
  constructor(code) { super(MESSAGES[code]); this.name = "KeeperError"; this.code = code; }
}

export class Keeper {
  vault = null; store = null; trouble = null; source = null; problem = null; mustSetPassword = false;
  resetProblem = false; finishingReset = Promise.resolve();
  /** Set by the screens: returns unfinished typing, or null. */
  draft = () => null;
  #turn = 0; #pending = null; #pendingPasskey = null; #refreshing = Promise.resolve(); #closing = Promise.resolve(); #olds = [];

  constructor({ drive, local, passkeys = { create: createPasskey, get: getPrf }, refreshWait = 1500, session = {}, onLocked = () => {} }) {
    Object.assign(this, { drive, local, passkeys, refreshWait });
    this.session = new Session({ ...session, onLock: () => this.saveDraft(), onLocked: () => { this.#forget(); onLocked(); } });
  }

  get unlocked() { return this.session.unlocked; }
  get records() { return this.store?.records ?? null; }
  get unsent() { return !!this.store?.unsent; }
  get strandedCopy() { return !!this.store?.strandedCopy; }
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

  /** "new" | "locked" | "leftover" (records without their key file) | "vault-missing" (this device can put it back) */
  async start() {
    const kept = await this.local.get("vault");
    if (!kept) {
      const f = await this.drive.read(VAULT);
      if (f) { await this.#adopt(readVault(f.bytes)); return "locked"; }
      const records = await this.drive.read("records.bin");
      return records && records.bytes.length > EMPTY_SIZE ? "leftover" : "new";
    }
    this.vault = readVault(kept);
    // Don't hold up unlocking for a slow connection. Without one, the copy on this device is used.
    let missing = false;
    this.#refreshing = this.#read().then(({ vault }) => (this.unlocked ? null : this.#adopt(vault)), (e) => { missing = e.code === "vault-missing"; });
    await this.#limit(this.#refreshing);
    return missing ? "vault-missing" : "locked";
  }
  async putVaultBack() { await this.drive.write(VAULT, await this.local.get("vault")); }

  /** Applies a change to the newest vault.json, again if another device got there first. */
  async #update(change) {
    this.#need();
    for (let i = 0; i < 4; i++) {
      const { vault, etag } = await this.#read();
      if (vault.keyId !== this.vault.keyId) throw new KeeperError("reset-elsewhere");
      const next = await change(vault);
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
    await this.#openStore(p.master, ++this.#turn);
    this.#pending = null;
  }

  // ---------------------------------------------------------------- unlocking and locking
  unlockPassword(text) { return this.#unlock((v) => unlockWithPassword(v, text)); }
  async unlockRecovery(text) { await this.#unlock((v) => unlockWithRecovery(v, text)); this.mustSetPassword = true; }

  async unlockPasskey() {
    const here = await this.local.get("passkey");
    if (!here) throw new KeeperError("passkey-gone");
    const id = unb64(here.id), prf = await this.passkeys.get(id);   // first: browsers only allow it right after a tap
    await this.#unlock(async (v) => {
      if (!v.passkeys.some((p) => p.id === here.id)) { await this.local.remove("passkey"); throw new KeeperError("passkey-gone"); }
      return unlockWithPasskey(v, id, prf);
    });
  }

  async #unlock(how) {
    const turn = ++this.#turn;
    await this.#limit(this.#refreshing);
    await this.#openStore(await how(this.vault), turn);
  }

  async #openStore(master, turn) {
    const check = () => { if (turn !== this.#turn) throw new KeeperError("locked"); };
    let store;
    try {
      const olds = await previousMasters(this.vault, master);
      await this.#limit(this.#closing);
      check();
      this.last && (this.last.retired = true);
      store = new RecordStore({ drive: this.drive, local: this.local, master, vaultId: this.vault.vaultId, olds });
      const trouble = await this.#load(store);
      check();
      this.store = this.last = store; this.trouble = trouble; this.#olds = olds;
      this.session.unlock(master);
    } catch (e) { store?.close(); master.fill(0); throw e; }
    if (this.vault.previous.length && !this.trouble) this.finishingReset = this.#finishReset().catch(() => {});
  }

  async #load(store) {
    try { const r = await store.load(); this.source = r.source; this.problem = r.problem || null; return null; }
    catch (e) { if (TROUBLE.includes(e.code)) return e; throw e; }
  }

  async lock() { this.#turn++; await this.session.lock(); }
  #forget() {
    this.#turn++;
    this.#closing = this.store?.close() || Promise.resolve();
    this.#pending?.master?.fill(0);
    for (const k of this.#olds) k.fill(0);
    Object.assign(this, { store: null, trouble: null, source: null, problem: null, mustSetPassword: false });
    this.#pending = this.#pendingPasskey = null; this.#olds = [];
  }

  /** Leaves OneDrive alone. */
  async forgetDevice() { this.draft = () => null; await this.lock(); await this.#closing; await this.local.clear(); this.vault = null; }

  // ---------------------------------------------------------------- unfinished typing
  async saveDraft() {
    const value = this.draft();
    if (value) await drafts(this.local, this.session.master).save(DRAFT, value);
  }
  async loadDraft() {
    this.#need();
    for (const key of [this.session.master, ...this.#olds]) {
      try { return await drafts(this.local, key).load(DRAFT); } catch (e) { if (!(e instanceof VaultError)) throw e; }
    }
    return null;
  }
  dropDraft() { return this.local.remove(`draft:${DRAFT}`); }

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
  }
  async #repair(work) { this.#need(); await work(this.store); this.trouble = null; }
  resolveRollback(choice) { return this.#repair((s) => s.resolveRollback(choice)); }
  restoreMissing() { return this.#repair((s) => s.restoreMissing()); }
  restoreBackup(name) { return this.#repair((s) => s.restoreBackup(name)); }
  listBackups() { this.#need(); return this.store.listBackups(); }

  // ---------------------------------------------------------------- Face ID / Touch ID
  async hasPasskey() { return !!await this.local.get("passkey"); }
  /** Returns false when the second prompt was cancelled: call again to finish with the same passkey. */
  async addPasskey(name) {
    this.#need();
    const p = this.#pendingPasskey || await this.passkeys.create();
    this.#pendingPasskey = p;
    if (!p.prf) {
      if (!p.asked) { p.asked = true; return false; }
      p.prf = await this.passkeys.get(p.credentialId);
    }
    await this.#update((v) => addPasskey(v, this.session.master, { ...p, name }));
    await this.local.set("passkey", { id: b64(p.credentialId) });
    this.#pendingPasskey = null;
    return true;
  }
  async removePasskey(credentialId) {
    await this.#update((v) => removePasskey(v, credentialId));
    if ((await this.local.get("passkey"))?.id === b64(credentialId)) await this.local.remove("passkey");
  }

  // ---------------------------------------------------------------- password and recovery code
  async #confirm(vault, current) { (await unlockWithPassword(vault, current)).fill(0); }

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

  /** The new code replaces the old one only at commitRecovery(). */
  async prepareRecovery(current) {
    this.#need();
    await this.#confirm((await this.#read()).vault, current);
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
    const { vault, etag } = await this.#read();
    if (vault.keyId !== this.vault.keyId) throw new KeeperError("reset-elsewhere");
    await this.#confirm(vault, current);
    this.#pending = { kind: "reset", etag, ...await startReset(vault, this.session.master, next) };
    return { recoveryText: this.#pending.recoveryText };
  }
  /** Safe to call again after a lost connection. Later interruptions finish by themselves after the next unlock. */
  async commitReset(onProgress = () => {}) {
    this.#need();
    const p = this.#pending;
    if (p?.kind !== "reset") throw new KeeperError("changed");
    const there = await this.#read();
    if (there.vault.keyId !== p.vault.keyId) {   // otherwise an earlier try did arrive
      if (there.etag !== p.etag) throw new KeeperError("changed");
      try { await this.drive.write(VAULT, writeVault(p.vault), p.etag); } catch (e) { throw e instanceof ConflictError ? new KeeperError("changed") : e; }
    }
    this.#need();
    this.#pending = null;
    await this.#adopt(p.vault);
    await this.local.remove("passkey");
    const old = this.session.master, closing = this.store.close();
    await closing;   // anything it was still saving is on this device by now
    await this.#openStore(p.master, this.#turn);
    old.fill(0);
    this.onProgress = onProgress;
    await this.finishingReset;
    if (this.trouble) throw this.trouble;
  }
  onProgress = () => {};
  async #finishReset() {
    const store = this.store;
    try {
      const { failed } = await store.continueReset((n, of) => this.onProgress(n, of));
      this.resetProblem = failed.length > 0;
      if (!failed.length && store === this.store) await this.#adopt({ ...this.vault, previous: [] });
    } catch (e) { this.resetProblem = true; throw e; }
  }
}
