// What this device keeps between visits. Records and drafts are stored here only in encrypted form.
export function memoryLocal() {
  const m = new Map();
  return {
    get: async (k) => structuredClone(m.get(k)), set: async (k, v) => { m.set(k, structuredClone(v)); },
    remove: async (k) => { m.delete(k); }, clear: async () => { m.clear(); }, values: () => [...m.values()],
  };
}
