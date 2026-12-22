// What this device keeps between visits. Records and drafts are stored here only in encrypted form.
import { seal, open } from "./crypto.js";

export function memoryLocal() {
  const m = new Map();
  return {
    get: async (k) => structuredClone(m.get(k)), set: async (k, v) => { m.set(k, structuredClone(v)); },
    remove: async (k) => { m.delete(k); }, clear: async () => { m.clear(); }, values: () => [...m.values()],
  };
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
    remove: (k) => write((s) => s.delete(k)), clear: () => write((s) => s.clear()),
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
