// What the Mac app adds: its own Microsoft sign-in, Touch ID, and documents in Quick Look. In a browser, mac is null.
import { DriveError } from "./onedrive.js";
import { PasskeyError } from "./passkey.js";
import { b64, unb64 } from "./vault.js";
import { ReadError } from "./reading.js";

/** call: sends one message to the Swift side and resolves with its answer. It refuses with a short code as the message. */
export function connect(call, { fetch = (...a) => globalThis.fetch(...a), reload = () => location.reload() } = {}) {
  const why = (e) => String(e?.message ?? e), handlers = new Map();
  let account = null, changed = false, turn = 0, info = {}, looking = false;
  const signIn = {
    get accountId() { return account?.id || null; },
    get username() { return account?.name || ""; },
    get accountChanged() { return changed; },
    failed: false,
    async init(remembered = null) { account = await call({ do: "account" }); changed = !!(account && remembered && account.id !== remembered); return !!account; },
    /** The page starts again afterwards, as after signing in on the web: it may be another account. */
    async signIn() { try { await call({ do: "signIn" }); } catch (e) { throw new DriveError(why(e) === "offline" ? "Couldn't reach Microsoft sign-in. Check your connection." : "Signing in didn't finish. Try again.", { code: why(e) }); } reload(); },
    async signOut() { await call({ do: "forget" }); reload(); },
    async getToken({ force = false } = {}) {
      if (!account) throw new DriveError("Please sign in to Microsoft.", { code: "signin" });
      let r;
      try { r = await call({ do: "token", force }); }
      catch (e) { throw why(e) === "signin" ? new DriveError("Please sign in to Microsoft again.", { code: "signin" }) : new DriveError("Couldn't reach Microsoft sign-in. Check your connection.", { code: "offline" }); }
      if (r.account !== account.id) throw new DriveError("Please sign in to Microsoft again.", { code: "signin" });
      return r.token;
    },
  };
  const touch = async (m) => { try { return await call(m); } catch (e) { throw new PasskeyError(why(e) === "cancelled" ? "cancelled" : "unavailable"); } };
  return {
    signIn,
    /** A secret kept by the Mac's security chip stands in for a passkey's. */
    passkeys: {
      create: async () => { const r = await touch({ do: "touchCreate" }); return { credentialId: unb64(r.id), prf: unb64(r.secret) }; },
      get: async (id) => unb64(await touch({ do: "touchGet", id: b64(id) })),
    },
    async start() { info = await call({ do: "info" }) || {}; },
    get canTouch() { return !!info.touch; },
    get version() { return info.version || ""; },
    /** bytes are used up. Each carries the number of locks before it, so one that arrives after a lock isn't shown. */
    async showDocument(bytes, { name, kind }) {
      const at = turn; looking = true; let r = null;   // before it opens: it takes the focus from the page
      try { r = await fetch("/mac/document", { method: "POST", headers: { "X-Name": encodeURIComponent(name), "X-Kind": kind, "X-Turn": String(at) }, body: bytes }); }
      finally { bytes.fill(0); if (!r?.ok || at !== turn) looking = false; }
      if (!r.ok) throw new Error(`“${name}” can't be shown. It may be damaged.`);
    },
    /** Large scans that stay in a folder: the path of what was picked, or "" if nothing was. */
    chooseFolder: async (path = "") => (await call({ do: "chooseFolder", path })) || "",
    async openFolder(path) { try { await call({ do: "openFolder", path }); } catch (e) { throw new Error(why(e) === "missing" ? "This folder isn't there. It may have been moved or renamed, its disk may not be connected, or this app may not be allowed to see it." : "Finder couldn't open this folder."); } },
    /** Quick Look is open, so the page isn't in front, but the app is still in use. */
    get looking() { return looking; },
    closeDocument() { looking = false; call({ do: "close", turn: ++turn }).catch(() => {}); },
    /** Apple's text recognition. open() uses up the bytes; pages count from 1 and come in the format of reading.js. */
    scanner: {
      async open(bytes, kind) {
        let r;
        try { r = await fetch("/mac/scan", { method: "POST", headers: { "X-Kind": kind }, body: bytes }); } catch { r = null; } finally { bytes.fill(0); }
        if (!r?.ok) throw new ReadError("This document can't be opened. It may be damaged.", r?.status !== 422);
        const { id, count } = await r.json();
        return { count, close: () => call({ do: "scanClose", id }).catch(() => {}),
          page: async (n) => { try { return JSON.parse(await call({ do: "scanPage", id, n })); } catch { throw new ReadError("This page couldn't be scanned this time.", true); } } };
      },
    },
    /** The sign-in for importing from OneNote: read-only, apart from the other one, and forgotten when the app quits. */
    notes: {
      ready: async () => !!await call({ do: "notesReady" }).catch(() => false),
      async signIn() { try { await call({ do: "notesSignIn" }); } catch (e) { throw new Error(why(e) === "offline" ? "Couldn't reach Microsoft sign-in. Check your connection." : "Signing in didn't finish. Try again."); } },
      forget: () => call({ do: "notesForget" }).catch(() => {}),
    },
    /** Keeps the Mac from slowing the app down while it is behind other windows. */
    scanning: (on) => { call({ do: "scanning", on }).catch(() => {}); },
    print: () => call({ do: "print" }).catch(() => {}),
    on: (name, f) => handlers.set(name, f),
    /** Called by the Swift side for menus, sleep and quitting. */
    event: async (name) => { if (name === "closed") looking = false; await handlers.get(name)?.(); },
  };
}

const handler = globalThis.webkit?.messageHandlers?.mac;
export const mac = handler ? connect((m) => handler.postMessage(m)) : null;
if (mac) globalThis.macEvent = mac.event;
