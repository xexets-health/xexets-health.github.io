// Temporary test page. Invented data only; shows no keys, tokens or IDs.
import { randomBytes, secretKey, wrapMaster, unwrapMaster, seal, open, VaultError } from "./crypto.js";
import { createPasskey, getPrf, PasskeyError } from "./passkey.js";

const $ = (id) => document.getElementById(id);
const STORE = "check.passkey", MESSAGE = "invented test message";
const b64 = (b) => btoa(String.fromCharCode(...b));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const wrappingKey = (prf) => secretKey(prf, new Uint8Array(0), "hr/v1/passkey");

const home = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
$("where").textContent = home ? "Running from the Home Screen or Dock." : "Running in a browser tab.";

const buttons = () => document.querySelectorAll("button");
export async function run(output, work) {
  buttons().forEach((b) => (b.disabled = true));
  try { output.textContent = await work(); }
  catch (e) { output.textContent = e instanceof PasskeyError || e instanceof VaultError ? e.message : `Something went wrong (${e?.name || "error"}).`; }
  finally { buttons().forEach((b) => (b.disabled = false)); }
}

$("setup").onclick = () => run($("passkey"), async () => {
  const { credentialId, prf } = await createPasskey();
  const master = randomBytes(32);
  localStorage.setItem(STORE, JSON.stringify({
    id: b64(credentialId),
    wrapped: b64(await wrapMaster(master, await wrappingKey(prf), "passkey")),
    message: b64(await seal(master, "check", "message", new TextEncoder().encode(MESSAGE))),
  }));
  return "Set up. Now reload the page and choose Unlock.";
});

$("unlock").onclick = () => run($("passkey"), async () => {
  const saved = JSON.parse(localStorage.getItem(STORE) || "null");
  if (!saved) return "Nothing set up here yet. Choose Set up first.";
  const master = await unwrapMaster(unb64(saved.wrapped), await wrappingKey(await getPrf(unb64(saved.id))), "passkey");
  const text = new TextDecoder().decode(await open(master, "check", "message", unb64(saved.message)));
  return text === MESSAGE ? "Unlocked: key matches" : "Unlocked, but the message is wrong";
});

$("forget").onclick = () => run($("passkey"), async () => { localStorage.removeItem(STORE); return "Test data forgotten. The passkey itself stays in Passwords until you delete it."; });
