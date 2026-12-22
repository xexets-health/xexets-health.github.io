// OneDrive, limited to this app's own folder (Files.ReadWrite.AppFolder).
const GRAPH = "https://graph.microsoft.com/v1.0/me/drive/special/approot";
export const SCOPES = ["Files.ReadWrite.AppFolder"];
export const PIECE = 3276800;            // upload piece size; OneDrive needs a multiple of 320 KiB
const RETRIES = 5;
/** Where files are transferred. Must match connect-src in index.html. */
export const TRANSFER_HOST = "my.microsoftpersonalcontent.com";

export class ConflictError extends Error {
  constructor() { super("This was changed on another device."); this.name = "ConflictError"; }
}
export class DriveError extends Error {
  /** code: "offline" | "unconfirmed" (a save may or may not have worked) | "signin" | "address", or undefined */
  constructor(message, { status, code } = {}) { super(message); this.name = "DriveError"; this.status = status; this.code = code; }
}

const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const busy = (r) => r.status === 429 || r.status >= 500;

export class OneDrive {
  constructor({ getToken, fetch = globalThis.fetch, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), limits = { quick: 60000, transfer: 180000 } }) {
    this.getToken = getToken;
    this.fetch = (...a) => fetch(...a);   // browsers need fetch called without another `this`
    this.wait = wait;
    this.limits = limits;
  }

  url(path, rest = "") {
    const parts = path.split("/");
    if (parts.some((p) => !p || p === "." || p === "..")) throw new DriveError("Invalid path");
    return `${GRAPH}:/${parts.map(encodeURIComponent).join("/")}${rest}`;
  }

  async request(url, opts = {}) {
    const { host } = new URL(url);
    if (host !== "graph.microsoft.com" && host !== TRANSFER_HOST) throw new DriveError(`OneDrive is using an address this app doesn't allow yet: ${host}`, { code: "address" });
    const slow = opts.method === "PUT" || host === TRANSFER_HOST;
    try { return await this.fetch(url, { ...opts, signal: AbortSignal.timeout(slow ? this.limits.transfer : this.limits.quick) }); }
    catch { throw new DriveError("Couldn't reach OneDrive. Check your connection.", { code: "offline" }); }
  }

  async send(url, opts = {}) {
    for (const force of [false, true]) {
      const token = await this.getToken({ force });   // first, so a sign-in problem never looks like a half-finished save
      const r = await this.request(url, { ...opts, headers: { ...opts.headers, Authorization: `Bearer ${token}` } });
      if (r.status !== 401) return r;
    }
    throw new DriveError("Please sign in to Microsoft again.", { code: "signin" });
  }

  /** For requests that are safe to repeat. Saves have their own rules, below. */
  async graph(url, opts) {
    for (let attempt = 0; ; attempt++) {
      const r = await this.send(url, opts);
      if (!busy(r) || attempt === RETRIES) return r;
      await this.pause(r, attempt);
    }
  }

  pause(r, attempt) {
    const asked = Number(r?.headers.get("Retry-After"));
    return this.wait(Math.min(60000, asked > 0 ? asked * 1000 : 1000 * 2 ** attempt));
  }

  async read(path) {
    for (let attempt = 0; ; attempt++) {
      const meta = await this.graph(this.url(path));
      if (meta.status === 404) return null;
      if (!meta.ok) throw new DriveError("Couldn't read from OneDrive", { status: meta.status });
      const item = await meta.json();
      try { return { bytes: await this.download(item), etag: item.eTag }; }
      catch (e) {
        if (e.code === "address" || attempt === 2) throw e;
        await this.pause(null, attempt);
      }
    }
  }

  async download(item) {
    // The link is already authorised. Sending the token too would make the browser refuse it.
    const r = await this.request(item["@microsoft.graph.downloadUrl"], { cache: "no-store" });
    if (!r.ok) throw new DriveError("Couldn't download from OneDrive", { status: r.status });
    let bytes;
    try { bytes = new Uint8Array(await r.arrayBuffer()); }
    catch { throw new DriveError("The connection dropped while downloading.", { code: "offline" }); }
    if (Number.isInteger(item.size) && item.size !== bytes.length) throw new DriveError("The file from OneDrive wasn't complete. Please try again.");
    return bytes;
  }

  /**
   * Saves a file and returns its new version. etag is the version being replaced; null means it must not exist yet.
   * A lost reply doesn't mean a lost save, so whenever the outcome is unclear, look at what is stored before
   * sending again or reporting a conflict.
   */
  async write(path, bytes, etag = null) {
    const url = this.url(path, ":/content" + (etag ? "" : "?@microsoft.graph.conflictBehavior=fail"));
    const headers = { "Content-Type": "application/octet-stream", ...(etag ? { "If-Match": etag } : {}) };
    let last;
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
      let r = null;
      try { r = await this.send(url, { method: "PUT", body: bytes, headers }); }
      catch (e) { if (e.code !== "offline") throw e; }
      if (r?.ok) {
        const version = await r.json().then((j) => j.eTag, () => null);
        if (version) return version;
      } else if (r?.status === 409 || r?.status === 412) throw new ConflictError();
      else if (r?.status === 429) { last = r; await this.pause(r, attempt); continue; }   // not accepted, nothing to check
      // On an app's first use OneDrive can answer 404 and still have saved the file.
      else if (r && !busy(r) && !(r.status === 404 && !etag)) throw new DriveError("Couldn't save to OneDrive", { status: r.status });

      last = r;
      await this.pause(r, attempt);
      const there = await this.stored(path);
      if (there && equal(there.bytes, bytes)) return there.etag;
      if (there ? there.etag !== etag : etag) throw new ConflictError();   // someone else's version, or deleted
    }
    throw new DriveError("Couldn't save to OneDrive", { status: last?.status, code: last ? undefined : "offline" });
  }

  /** What is there now, after a save with an unclear outcome. */
  async stored(path) {
    try { return await this.read(path); }
    catch (e) {
      if (e.code === "signin" || e.code === "address") throw e;
      throw new DriveError("Couldn't confirm the save. Check your connection, then try again.", { code: "unconfirmed" });
    }
  }

  /** Sends a new file in pieces, resuming after interruptions. Never replaces a file: use write() for that. */
  async uploadLarge(path, bytes, onProgress = () => {}) {
    if (!bytes.length) throw new DriveError("This file is empty.");
    const r = await this.graph(this.url(path, ":/createUploadSession"), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "fail" } }),
    });
    if (r.status === 409) throw new ConflictError();
    if (!r.ok) throw new DriveError("Couldn't start the upload", { status: r.status });
    const { uploadUrl } = await r.json();
    let at = 0, failures = 0;
    while (at < bytes.length) {
      const end = Math.min(at + PIECE, bytes.length);
      let sent = null, version = null;
      try {
        sent = await this.request(uploadUrl, { method: "PUT", body: bytes.slice(at, end), headers: { "Content-Range": `bytes ${at}-${end - 1}/${bytes.length}` } });
        if (sent.status === 200 || sent.status === 201) version = (await sent.json()).eTag;
      } catch (e) { if (e.code === "address") throw e; /* otherwise no usable reply: ask what arrived, below */ }
      if (version) { onProgress(bytes.length); return version; }
      if (sent?.status === 202 && end < bytes.length) { at = end; failures = 0; onProgress(at); continue; }
      if (sent && sent.status < 500 && ![200, 201, 202, 404, 409, 412, 416, 429].includes(sent.status)) throw new DriveError("The upload was refused", { status: sent.status });
      if (++failures > RETRIES) break;
      await this.pause(sent, failures - 1);
      const next = await this.resumeAt(uploadUrl, at);
      if (next === null) break;   // the session has gone, which also happens once it is complete
      if (next > at) failures = 0;
      at = next;
    }
    const there = await this.stored(path);
    if (there && equal(there.bytes, bytes)) { onProgress(bytes.length); return there.etag; }
    if (there) throw new ConflictError();
    throw new DriveError("The upload didn't finish. Please try again.");
  }

  async resumeAt(uploadUrl, at) {
    try {
      const r = await this.request(uploadUrl);
      if (r.status === 404) return null;
      const next = r.ok ? parseInt((await r.json()).nextExpectedRanges?.[0], 10) : NaN;
      return Number.isNaN(next) ? at : next;
    } catch { return at; }
  }

  /** Files directly inside a folder: [{ name, size, changed }]. A folder that doesn't exist is empty. */
  async list(folder) {
    const out = [];
    let url = this.url(folder, ":/children?$top=200&$select=name,size,lastModifiedDateTime,file");
    while (url) {
      if (!url.startsWith("https://graph.microsoft.com/")) throw new DriveError("Unexpected address from OneDrive");
      const r = await this.graph(url);
      if (r.status === 404) return [];
      if (!r.ok) throw new DriveError("Couldn't list files in OneDrive", { status: r.status });
      const page = await r.json();
      for (const f of page.value) if (f.file) out.push({ name: f.name, size: f.size, changed: f.lastModifiedDateTime });
      url = page["@odata.nextLink"];
    }
    return out;
  }

  async remove(path) {
    const r = await this.graph(this.url(path), { method: "DELETE" });
    if (!r.ok && r.status !== 404) throw new DriveError("Couldn't delete from OneDrive", { status: r.status });
  }
}

/** Microsoft sign-in by redirect, for personal accounts. Needs vendor/msal-browser loaded first. */
export function createSignIn({ clientId, redirectUri = location.origin + location.pathname, msal = globalThis.msal }) {
  const app = new msal.PublicClientApplication({
    auth: { clientId, authority: "https://login.microsoftonline.com/consumers", redirectUri },
    cache: { cacheLocation: "localStorage" },
  });
  let account = null, accountChanged = false, failed = false;
  return {
    get accountId() { return account?.homeAccountId || null; },
    get username() { return account?.username || ""; },
    /** True when the person just signed in with a different account from the remembered one. */
    get accountChanged() { return accountChanged; },
    /** True when Microsoft sign-in was cancelled or refused just now. */
    get failed() { return failed; },
    /** remembered: accountId from last time. Returns whether someone is signed in. */
    async init(remembered = null) {
      await app.initialize();
      let back = null;
      try { back = (await app.handleRedirectPromise())?.account; } catch { failed = true; }
      const known = app.getAllAccounts();
      account = back || (remembered ? known.find((a) => a.homeAccountId === remembered) : known[0]) || null;
      accountChanged = !!(back && remembered && back.homeAccountId !== remembered);
      return !!account;
    },
    signIn: () => app.loginRedirect({ scopes: SCOPES, prompt: "select_account" }),
    signOut: () => app.logoutRedirect({ account }),
    /** Never leaves the page: on code "signin", keep any unsaved work first, then call signIn(). */
    async getToken({ force = false } = {}) {
      if (!account) throw new DriveError("Please sign in to Microsoft.", { code: "signin" });
      try {
        // No hidden-frame renewal: the page's policy blocks it, and browsers increasingly do too.
        return (await app.acquireTokenSilent({ scopes: SCOPES, account, forceRefresh: force, cacheLookupPolicy: msal.CacheLookupPolicy.AccessTokenAndRefreshToken })).accessToken;
      } catch (e) {
        if (e instanceof msal.InteractionRequiredAuthError) throw new DriveError("Please sign in to Microsoft again.", { code: "signin" });
        throw new DriveError("Couldn't reach Microsoft sign-in. Check your connection.", { code: "offline" });
      }
    },
  };
}
