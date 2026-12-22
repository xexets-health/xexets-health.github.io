// Holds the master key while unlocked, and decides when to lock.
const DRAFT_WAIT = 2000;   // how long saving a draft may delay locking

export class Session {
  #key = null; #timer = null; #last = 0; #hiddenAt = null; #locking = null;

  /** onCover(bool) hides or shows the page; onLock(master) saves drafts; onLocked() clears records and shows the lock screen. */
  constructor({ now = Date.now, idleMs = 300000, hiddenMs = 60000, onCover = () => {}, onLock = async () => {}, onLocked = () => {},
    timers = { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id) } } = {}) {
    Object.assign(this, { now, idleMs, hiddenMs, onCover, onLock, onLocked, timers });
  }

  get unlocked() { return !!this.#key && !this.#locking; }
  /** The key is still here, even if locking has begun. */
  get held() { return !!this.#key; }
  get master() { if (!this.#key) throw new Error("The records are locked."); return this.#key; }

  /** While already unlocked this only swaps the key: it doesn't restart either clock. */
  unlock(master) {
    if (!this.#key) { this.#hiddenAt = null; this.#last = this.now(); }
    this.#key = master; this.#schedule();
  }

  #schedule() {
    this.timers.clear(this.#timer);
    const end = Math.min(this.#last + this.idleMs, this.#hiddenAt === null ? Infinity : this.#hiddenAt + this.hiddenMs);
    this.#timer = this.timers.set(() => (this.#expired() ? this.lock() : this.#schedule()), Math.max(0, end - this.now()));
  }
  /** By the clock, not the timer: iOS pauses timers in the background. A clock that went backwards can't be trusted, so it counts. */
  #expired() {
    const t = this.now(), over = (from, limit) => t - from >= limit || t < from;
    return over(this.#last, this.idleMs) || (this.#hiddenAt !== null && over(this.#hiddenAt, this.hiddenMs));
  }

  async activity() {
    if (!this.unlocked) return;
    if (this.#expired()) return this.lock();
    this.#last = this.now(); this.#schedule();
  }

  /** Out of use: the minute starts, if it hasn't already. */
  #leave() { if (this.#hiddenAt === null) { this.#hiddenAt = this.now(); this.#schedule(); } }

  hidden() {
    if (!this.unlocked) return;
    this.onCover(true);
    this.#leave();
  }

  /** Another window is in use, but this one may still be in sight (on a computer it usually is), so it isn't covered. */
  blurred() { if (this.unlocked) this.#leave(); }

  /** inUse: false when the page can be seen but another window is the one in use. */
  async visible(inUse = true) {
    if (this.#locking) return this.#locking;
    if (!this.unlocked) return this.onCover(false);
    if (this.#expired()) return this.lock();
    if (inUse) this.#hiddenAt = null;
    else this.#leave();
    this.#schedule(); this.onCover(false);
  }

  lock() {
    if (this.#locking) return this.#locking;
    if (!this.#key) return Promise.resolve();
    this.onCover(true);
    this.timers.clear(this.#timer);
    const key = this.#key;
    this.#locking = (async () => {
      let limit;
      const tooLong = new Promise((ok) => { limit = this.timers.set(ok, DRAFT_WAIT); });
      await Promise.race([(async () => this.onLock(key))().catch(() => {}), tooLong]);
      this.timers.clear(limit);
      key.fill(0);
      this.#key = null; this.#hiddenAt = null; this.#locking = null;
      this.onLocked();
      this.onCover(false);   // only the lock screen is left underneath
    })();
    return this.#locking;
  }
}
