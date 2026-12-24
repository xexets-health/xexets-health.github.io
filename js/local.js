// What this device keeps between visits. Records and drafts are stored here only in encrypted form.
import { seal, open } from "./crypto.js";

export function memoryLocal() {
  const m = new Map();
  return {
    get: async (k) => structuredClone(m.get(k)), set: async (k, v) => { m.set(k, structuredClone(v)); },
    remove: async (k) => { m.delete(k); }, keys: async () => [...m.keys()], clear: async () => { m.clear(); }, values: () => [...m.values()],
  };
}

/** Two tabs would write over each other's copy, so only one may run. Resolves to false if another keeps it. */
export function onlyTab(name = "health-records") {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((ok) => {
    // A short wait, because a page being reloaded may still be letting go. Then held until this page closes.
    navigator.locks.request(name, { signal: AbortSignal.timeout(1000) }, () => { ok(true); return new Promise(() => {}); }).catch(() => ok(false));
  });
}

/** IndexedDB, one simple key-value store. */
export async function openLocal({ name = "health-records" } = {}) {
  const wait = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const opening = indexedDB.open(name, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore("kv");
  const db = await wait(opening);
  const read = (work) => wait(work(db.transaction("kv").objectStore("kv")));
  const write = (work) => new Promise((ok, no) => {
    const t = db.transaction("kv", "readwrite", { durability: "strict" });
    work(t.objectStore("kv"));
    t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error);
  });
  navigator.storage?.persist?.().catch(() => {});   // ask the browser not to clear it when space is short
  return {
    get: (k) => read((s) => s.get(k)), set: (k, v) => write((s) => s.put(v, k)),
    remove: (k) => write((s) => s.delete(k)), keys: () => read((s) => s.getAllKeys()), clear: () => write((s) => s.clear()),
  };
}

/** Unfinished typing, kept encrypted through locking and Microsoft sign-in. */
export function drafts(local, master) {
  const key = (id) => `draft:${id}`;
  return {
    save: async (id, value) => local.set(key(id), await seal(master, "draft", id, new TextEncoder().encode(JSON.stringify(value)))),
    async load(id) {
      const blob = await local.get(key(id));
      return blob ? JSON.parse(new TextDecoder().decode(await open(master, "draft", id, blob))) : null;
    },
    remove: (id) => local.remove(key(id)),
  };
}
