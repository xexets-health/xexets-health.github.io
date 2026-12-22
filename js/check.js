// Temporary test page. Invented data only; shows no keys, tokens or IDs.
import { randomBytes, secretKey, wrapMaster, unwrapMaster, seal, open, VaultError } from "./crypto.js";
import { createPasskey, getPrf, PasskeyError } from "./passkey.js";
import { OneDrive, ConflictError, DriveError, createSignIn } from "./onedrive.js";
import { CONFIG } from "../config.js";

const $ = (id) => document.getElementById(id);
const STORE = "check.passkey", MESSAGE = "invented test message";
const b64 = (b) => btoa(String.fromCharCode(...b));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const wrappingKey = (prf) => secretKey(prf, new Uint8Array(0), "hr/v1/passkey");

const home = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
$("where").textContent = home ? "Running from the Home Screen or Dock." : "Running in a browser tab.";

const buttons = () => document.querySelectorAll("button");
async function run(output, work) {
  buttons().forEach((b) => (b.disabled = true));
  try { output.textContent = await work(); }
  catch (e) { output.textContent = e instanceof PasskeyError || e instanceof VaultError || e instanceof DriveError ? e.message : `Something went wrong (${e?.name || "error"}).`; }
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

// ------------------------------------------------------------------ OneDrive
const blocked = new Set();
addEventListener("securitypolicyviolation", (e) => {
  let what = e.blockedURI;
  try { what = new URL(what).host || what; } catch { /* "inline" and similar aren't addresses */ }
  let from = "";
  try { from = new URL(e.sourceFile).protocol + "//" + new URL(e.sourceFile).host; } catch { /* unknown */ }
  blocked.add(`${what} (${e.effectiveDirective}${from ? ", from " + from : ""})`);
  $("blocked").textContent = "Blocked by the page's policy: " + [...blocked].join(", ");
});

const signIn = CONFIG.clientId ? createSignIn(CONFIG) : null;
let signedIn = false;
await run($("driveState"), async () => {
  if (!signIn) return "Not connected yet: the Microsoft client ID is missing.";
  signedIn = await signIn.init();
  return signedIn ? "Signed in." : "Not signed in.";
});

$("signin").onclick = () => run($("driveState"), async () => {
  if (!signIn) return "Not connected yet: the Microsoft client ID is missing.";
  await signIn.signIn();
  return "Opening Microsoft sign-in…";
});

const same = async (a, b) => {
  const [x, y] = await Promise.all([a, b].map(async (d) => new Uint8Array(await crypto.subtle.digest("SHA-256", d))));
  return x.every((v, i) => v === y[i]);
};
function bigInvented(n) {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 65536) crypto.getRandomValues(out.subarray(i, Math.min(i + 65536, n)));
  return out;
}

$("drive").onclick = () => run($("driveState"), async () => {
  if (!signedIn) return "Sign in first.";
  const od = new OneDrive({ getToken: signIn.getToken }), list = $("results"), state = $("driveState");
  const tag = Date.now().toString(36), files = { small: `check-${tag}-small.bin`, session: `check-${tag}-session.bin`, put: `check-${tag}-put.bin` };
  const big = bigInvented(30_000_000);
  let bad = 0;
  list.replaceChildren();
  const step = async (name, work) => {
    state.textContent = name + "…";
    const li = document.createElement("li");
    let ok = false, why = "";
    try { ok = await work(); } catch (e) { why = ` (${e.name}${e.status ? " " + e.status : ""})`; }
    if (!ok) bad++;
    li.className = ok ? "ok" : "bad"; li.textContent = name + ": " + (ok ? "pass" : "FAIL" + why);
    list.append(li);
  };
  let first;
  await step("Save and reopen an encrypted file", async () => {
    const master = randomBytes(32), text = new TextEncoder().encode(MESSAGE);
    first = await od.write(files.small, await seal(master, "check", "small", text));
    return same(text, await open(master, "check", "small", (await od.read(files.small)).bytes));
  });
  await step("Notice a change made elsewhere", async () => {
    if (!first) return false;
    await od.write(files.small, randomBytes(64), first);
    try { await od.write(files.small, randomBytes(64), first); return false; } catch (e) { return e instanceof ConflictError; }
  });
  await step("Send 30 MB in pieces", async () => {
    await od.uploadLarge(files.session, big, (n) => { state.textContent = `Sending in pieces: ${Math.round(n / big.length * 100)}%`; });
    return same(big, (await od.read(files.session)).bytes);
  });
  await step("Send 30 MB in one go", async () => {
    await od.write(files.put, big);
    return same(big, (await od.read(files.put)).bytes);
  });
  await step("Can't see the rest of OneDrive", async () => {
    // Microsoft answers with an empty list rather than refusing, so check what is visible.
    const get = async (path) => {
      const r = await fetch("https://graph.microsoft.com/v1.0/me/drive" + path, { headers: { Authorization: `Bearer ${await signIn.getToken()}` } });
      return { status: r.status, body: await r.json() };
    };
    const own = await get("/special/approot?$select=id"), root = await get("/root/children?$select=id");
    if (own.status !== 200) return false;
    return [401, 403].includes(root.status) || (root.status === 200 && root.body.value.every((x) => x.id === own.body.id));
  });
  await step("Remove the test files", async () => {
    for (const f of Object.values(files)) await od.remove(f);
    return (await od.read(files.small)) === null;
  });
  return bad ? `Finished: ${bad} failed.` : "Finished: all passed.";
});
