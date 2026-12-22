// In-memory OneDrive with the same methods as js/onedrive.js, plus faults and version history.
import { ConflictError, DriveError } from "../js/onedrive.js";

export class FakeDrive {
  files = new Map(); history = new Map(); offline = false; /** Set to a promise to make every request wait for it. */ hold = null; ops = 0; version = 0;
  /** fault(op, path, n) may return "before" (nothing happens, connection lost) or "after" (it happens, reply lost). */
  fault = () => null;
  constructor(now = () => 0) { this.now = now; }

  async #do(op, path, work) {
    await this.hold;
    const f = this.offline ? "before" : this.fault(op, path, ++this.ops);
    const lost = () => new DriveError("invented", { code: op === "write" ? "unconfirmed" : "offline" });
    if (f === "before") throw lost();
    const r = work();
    if (f === "after") throw lost();
    return r;
  }
  #put(path, bytes) {
    const f = { bytes: bytes.slice(), etag: `v${++this.version}`, changed: this.now() };
    this.files.set(path, f); this.history.set(path, [...(this.history.get(path) || []), f]);
    return f.etag;
  }
  read(path) { return this.#do("read", path, () => { const f = this.files.get(path); return f ? { bytes: f.bytes.slice(), etag: f.etag } : null; }); }
  write(path, bytes, etag = null) {
    return this.#do("write", path, () => { if ((this.files.get(path)?.etag ?? null) !== etag) throw new ConflictError(); return this.#put(path, bytes); });
  }
  uploadLarge(path, bytes) { return this.write(path, bytes); }
  remove(path) { return this.#do("remove", path, () => { this.files.delete(path); }); }
  list(folder) {
    return this.#do("list", folder, () => [...this.files].filter(([p]) => p.startsWith(folder + "/"))
      .map(([p, f]) => ({ name: p.slice(folder.length + 1), size: f.bytes.length, changed: new Date(f.changed).toISOString() })));
  }
  /** As if someone restored version n (0 is the first) in OneDrive. */
  restore(path, n) { this.#put(path, this.history.get(path)[n].bytes); }
}
