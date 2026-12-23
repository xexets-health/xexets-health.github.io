// vault.json: one random master key, wrapped separately by the password, the recovery code and each passkey.
// Its revision goes up with every change, so an older copy put back by OneDrive is noticed. It is the time of the change, not a count:
// after going on with an older copy, a count would give out numbers that another device has already seen.
// Nothing here touches the network. Functions return a new vault and never change the one passed in.
import { randomBytes, passwordKey, passkeyKey, recoveryKey, previousKey, keyId, wrapMaster, unwrapMaster, VaultError } from "./crypto.js";
import { checkPassword, newRecoveryCode, parseRecoveryCode } from "./secrets.js";

const ITERATIONS = 600000;
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
export const b64 = (b) => btoa(String.fromCharCode(...b));
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const nextRevision = (...vaults) => Math.max(Date.now(), ...vaults.map((v) => v.revision + 1));

async function wrapPassword(master, password) {
  const check = checkPassword(password);
  if (!check.ok) throw new Error(check.reason);
  const salt = randomBytes(16);
  return { salt: b64(salt), iterations: ITERATIONS, wrapped: b64(await wrapMaster(master, await passwordKey(password, salt, ITERATIONS), "password")) };
}

async function wrapRecovery(master) {
  const { secret, text } = newRecoveryCode();
  return { recovery: { wrapped: b64(await wrapMaster(master, await recoveryKey(secret), "recovery")) }, recoveryText: text };
}

export async function createVault({ password }) {
  const master = randomBytes(32), { recovery, recoveryText } = await wrapRecovery(master);
  const vault = { format: 1, vaultId: hex(randomBytes(16)), revision: 1, keyId: await keyId(master), password: await wrapPassword(master, password), recovery, passkeys: [], previous: [] };
  return { vault, master, recoveryText };
}

async function unwrap(vault, wrapped, key, label) {
  const master = await unwrapMaster(unb64(wrapped), key, label);
  if (await keyId(master) !== vault.keyId) throw new VaultError("format");
  return master;
}

export async function unlockWithPassword(vault, password) {
  const p = vault.password;
  return unwrap(vault, p.wrapped, await passwordKey(password, unb64(p.salt), p.iterations), "password");
}

export async function unlockWithRecovery(vault, text) {
  return unwrap(vault, vault.recovery.wrapped, await recoveryKey(parseRecoveryCode(text)), "recovery");
}

export async function unlockWithPasskey(vault, credentialId, prf) {
  const p = vault.passkeys.find((x) => x.id === b64(credentialId));
  if (!p) throw new VaultError("auth");
  return unwrap(vault, p.wrapped, await passkeyKey(prf), "passkey");
}

export const changePassword = async (vault, master, password) => ({ ...vault, password: await wrapPassword(master, password) });

export async function replaceRecovery(vault, master) {
  const { recovery, recoveryText } = await wrapRecovery(master);
  return { vault: { ...vault, recovery }, recoveryText };
}

export const removePasskey = (vault, credentialId) => ({ ...vault, passkeys: vault.passkeys.filter((p) => p.id !== b64(credentialId)) });

export async function addPasskey(vault, master, { credentialId, prf, name }) {
  const entry = { id: b64(credentialId), name, created: new Date().toISOString(), wrapped: b64(await wrapMaster(master, await passkeyKey(prf), "passkey")) };
  return { ...vault, passkeys: [...removePasskey(vault, credentialId).passkeys, entry] };
}

/** For an exposed password: a new master key, with the older ones kept inside it until every file has been re-encrypted. */
export async function startReset(vault, master, password) {
  master = master.slice();
  const olds = [master, ...await previousMasters(vault, master)];
  const fresh = await createVault({ password }), key = await previousKey(fresh.master);
  const previous = await Promise.all(olds.map(async (m) => ({ keyId: await keyId(m), wrapped: b64(await wrapMaster(m, key, "previous")) })));
  return { ...fresh, vault: { ...fresh.vault, vaultId: vault.vaultId, revision: nextRevision(vault), previous } };
}

export async function previousMasters(vault, master) {
  const key = await previousKey(master);
  return Promise.all(vault.previous.map((p) => unwrapMaster(unb64(p.wrapped), key, "previous")));
}

export const finishReset = (vault) => ({ ...vault, revision: nextRevision(vault), previous: [] });

export const writeVault = (vault) => new TextEncoder().encode(JSON.stringify(vault, null, 2));

export function readVault(bytes) {
  const need = (ok) => { if (!ok) throw new VaultError("format"); };
  const size = (s, n) => { need(typeof s === "string"); let b; try { b = unb64(s); } catch { need(false); } need(n ? b.length === n : b.length > 0); };
  const WRAPPED = 4 + 12 + 32 + 16;
  let v;
  try { v = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { need(false); }
  need(v && v.format === 1 && /^[0-9a-f]{32}$/.test(v.vaultId) && /^[0-9a-f]{8}$/.test(v.keyId) && Number.isSafeInteger(v.revision) && v.revision > 0);
  need(v.password && v.recovery && Array.isArray(v.passkeys) && Array.isArray(v.previous));
  need(Number.isInteger(v.password.iterations) && v.password.iterations >= ITERATIONS && v.password.iterations <= 10000000);
  size(v.password.salt, 16); size(v.password.wrapped, WRAPPED); size(v.recovery.wrapped, WRAPPED);
  for (const p of v.passkeys) { need(p && typeof p.name === "string"); size(p.id); size(p.wrapped, WRAPPED); }
  for (const p of v.previous) { need(p && /^[0-9a-f]{8}$/.test(p.keyId)); size(p.wrapped, WRAPPED); }
  return v;
}
