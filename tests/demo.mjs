// Invented data for trying the screens on localhost: ?demo starts empty, ?demo=records has notes and the password below.
import { FakeDrive } from "./fake-drive.mjs";
import { Keeper } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { putItem } from "../js/records.js";

export const PASSWORD = "demo-lantern-orbit-kiosk";
export async function demo(events, kind) {
  const drive = new FakeDrive(Date.now), local = memoryLocal(), prf = new Uint8Array(32).fill(9);
  const passkeys = { create: async () => ({ credentialId: new Uint8Array([1, 2, 3, 4]), prf }), get: async () => prf };
  const signin = { accountId: "demo", username: "demo@example.com", accountChanged: false, init: async () => true, signIn: async () => { drive.signedOut = false; location.reload(); }, signOut: async () => location.reload() };
  if (kind === "records") {
    const k = new Keeper({ drive, local: memoryLocal(), passkeys });
    await k.start(); await k.prepare(PASSWORD); await k.finishSetup();
    for (const text of ["Dentist said to come back in six months.", "Vaccinazione antitetanica fatta il 3 marzo.\nProssimo richiamo tra 10 anni.", "Knee pain after long walks, better with the new shoes. Ask about it at the next visit."])
      await k.save((r) => { putItem(r, { type: "note", text }); });
    await k.lock();
  }
  const keeper = new Keeper({ drive, local, passkeys, ...events });
  globalThis.demo = { drive, local, keeper, signin };
  return { keeper, signin, local };
}
