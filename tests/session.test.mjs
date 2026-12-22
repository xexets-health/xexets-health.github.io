import test from "node:test";
import assert from "node:assert/strict";
import { Session } from "../js/session.js";

function setup(onLock = async () => {}) {
  const w = { t: 1_000_000, log: [], timers: new Map(), n: 0 };
  const timers = { set: (f, ms) => { w.timers.set(++w.n, { f, at: w.t + ms }); return w.n; }, clear: (id) => w.timers.delete(id) };
  w.key = new Uint8Array(32).fill(7);
  w.s = new Session({ now: () => w.t, timers, onCover: (on) => w.log.push(on ? "cover" : "uncover"), onLock: async (m) => { w.log.push("save drafts:" + m[0]); await onLock(); } , onLocked: () => w.log.push("locked") });
  /** Time passes. asleep: iOS has paused the page, so nothing fires. */
  w.pass = async (ms, { asleep = false } = {}) => {
    w.t += ms;
    if (!asleep) for (const [id, x] of [...w.timers]) if (x.at <= w.t) { w.timers.delete(id); x.f(); }
    await new Promise((r) => setImmediate(r));
  };
  w.s.unlock(w.key);
  return w;
}
const MIN = 60000;

test("locks after 5 minutes idle, not before", async () => {
  const w = setup();
  await w.pass(5 * MIN - 1000); assert.equal(w.s.unlocked, true);
  await w.pass(1000); assert.equal(w.s.unlocked, false);
});

test("activity starts the 5 minutes again", async () => {
  const w = setup();
  await w.pass(4 * MIN); w.s.activity(); await w.pass(4 * MIN); assert.equal(w.s.unlocked, true);
  await w.pass(MIN); assert.equal(w.s.unlocked, false);
});

test("going to the background covers the page at once", () => {
  const w = setup(); w.s.hidden(); assert.deepEqual(w.log, ["cover"]);
});

test("back within a minute: uncovered, still unlocked", async () => {
  const w = setup(); w.s.hidden(); await w.pass(59000, { asleep: true }); await w.s.visible();
  assert.equal(w.s.unlocked, true); assert.equal(w.log.at(-1), "uncover");
});

test("back after a minute asleep: locked before anything is shown", async () => {
  const w = setup(); w.s.hidden(); await w.pass(61000, { asleep: true }); await w.s.visible();
  assert.equal(w.s.unlocked, false);
  assert.ok(w.log.indexOf("locked") < w.log.indexOf("uncover"), w.log.join());
});

test("a minute in the background locks even while it stays there", async () => {
  const w = setup(); w.s.hidden(); await w.pass(MIN); assert.equal(w.s.unlocked, false);
});

test("a tap after sleeping past the limit locks instead of carrying on", async () => {
  const w = setup(); await w.pass(6 * MIN, { asleep: true }); await w.s.activity(); assert.equal(w.s.unlocked, false);
});

test("the clock going backwards locks", async () => {
  const w = setup(); w.s.hidden(); w.t -= 5000; await w.s.visible(); assert.equal(w.s.unlocked, false);
});

test("drafts are saved with the key, then the key is wiped", async () => {
  const w = setup(); await w.s.lock();
  assert.deepEqual(w.log, ["cover", "save drafts:7", "locked", "uncover"]);
  assert.ok(w.key.every((b) => b === 0));
  assert.throws(() => w.s.master, /locked/i);
});

test("a draft that can't be saved, or never finishes saving, doesn't stop locking", async () => {
  const w = setup(async () => { throw new Error("full"); }); await w.s.lock(); assert.equal(w.s.unlocked, false);
  const x = setup(() => new Promise(() => {})); const p = x.s.lock();
  await x.pass(3000); await p;
  assert.equal(x.s.unlocked, false); assert.ok(x.key.every((b) => b === 0));
});

test("locking twice at once runs once", async () => {
  const w = setup(); await Promise.all([w.s.lock(), w.s.lock()]); await w.s.lock();
  assert.equal(w.log.filter((x) => x === "locked").length, 1);
});

test("nothing fires after locking, and unlocking again works", async () => {
  const w = setup(); await w.s.lock(); await w.pass(10 * MIN);
  assert.equal(w.log.filter((x) => x === "locked").length, 1);
  w.s.unlock(new Uint8Array(32).fill(3)); assert.equal(w.s.master[0], 3);
  await w.pass(5 * MIN); assert.equal(w.s.unlocked, false);
});

test("a new key while hidden doesn't stop the hidden clock", async () => {
  const w = setup(); w.s.hidden(); await w.pass(30000); w.s.unlock(new Uint8Array(32).fill(3)); await w.pass(31000); assert.equal(w.s.unlocked, false);
});

test("a window left for another one locks after a minute, and isn't covered meanwhile", async () => {
  const w = setup(); w.s.blurred(); assert.deepEqual(w.log, []); await w.pass(59000); assert.equal(w.s.unlocked, true);
  await w.pass(1000); assert.equal(w.s.unlocked, false);
});

test("coming back to the window within a minute stops the clock", async () => {
  const w = setup(); w.s.blurred(); await w.pass(59000); await w.s.visible(); await w.pass(59000); assert.equal(w.s.unlocked, true);
});

test("a window left, then hidden: covered, with the minute counted from when it was left", async () => {
  const w = setup(); w.s.blurred(); await w.pass(30000); w.s.hidden(); assert.deepEqual(w.log, ["cover"]);
  await w.pass(30000); assert.equal(w.s.unlocked, false);
});

test("in sight again but not in use: uncovered, still counting", async () => {
  const w = setup(); w.s.hidden(); await w.pass(30000); await w.s.visible(false); assert.equal(w.log.at(-1), "uncover");
  await w.pass(30000); assert.equal(w.s.unlocked, false);
});
