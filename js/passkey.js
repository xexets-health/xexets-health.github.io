// Face ID / Touch ID: a passkey whose PRF output is a secret only this passkey can produce.
import { randomBytes } from "./crypto.js";

const NAME = "Health Records";
const prf = { eval: { first: new TextEncoder().encode("health-records/prf/v1") } };

const MESSAGES = {
  cancelled: "Cancelled. You can try again.",
  "no-prf": "This device's passkeys can't unlock the records. Use your password.",
  unavailable: "Face ID / Touch ID isn't available here. Use your password.",
};
export class PasskeyError extends Error {
  constructor(code) { super(MESSAGES[code]); this.name = "PasskeyError"; this.code = code; }
}

async function ask(credentials, method, publicKey) {
  if (!credentials?.[method]) throw new PasskeyError("unavailable");
  let c;
  // Browsers report both "cancelled" and "timed out" as NotAllowedError.
  try { c = await credentials[method]({ publicKey }); }
  catch (e) { throw new PasskeyError(e?.name === "NotAllowedError" || e?.name === "AbortError" ? "cancelled" : "unavailable"); }
  if (!c) throw new PasskeyError("unavailable");
  const first = c.getClientExtensionResults()?.prf?.results?.first;
  const secret = first ? new Uint8Array(first) : null;
  return { credentialId: new Uint8Array(c.rawId), prf: secret?.length === 32 ? secret : null };
}

/** prf is null when the passkey was made but the second prompt was cancelled: finish with getPrf(), don't create another. */
export async function createPasskey(credentials = globalThis.navigator?.credentials) {
  const made = await ask(credentials, "create", {
    rp: { name: NAME, id: globalThis.location?.hostname },
    user: { id: randomBytes(16), name: NAME, displayName: NAME },
    challenge: randomBytes(32),
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", requireResidentKey: true, userVerification: "required" },
    extensions: { prf },
  });
  // Some browsers only give the secret when the passkey is used, not when it is made.
  if (made.prf) return made;
  try { return { ...made, prf: await getPrf(made.credentialId, credentials) }; }
  catch (e) { if (e.code === "cancelled") return made; throw e; }
}

export async function getPrf(credentialId, credentials = globalThis.navigator?.credentials) {
  const used = await ask(credentials, "get", {
    rpId: globalThis.location?.hostname,
    challenge: randomBytes(32),
    allowCredentials: [{ type: "public-key", id: credentialId }],
    userVerification: "required",
    extensions: { prf },
  });
  if (!used.prf) throw new PasskeyError("no-prf");
  return used.prf;
}
