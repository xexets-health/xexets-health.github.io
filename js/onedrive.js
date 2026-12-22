// OneDrive, limited to this app's own folder (Files.ReadWrite.AppFolder).
const GRAPH = "https://graph.microsoft.com/v1.0/me/drive/special/approot";
export const SCOPES = ["Files.ReadWrite.AppFolder"];
export const PIECE = 3276800;            // upload piece size; OneDrive needs a multiple of 320 KiB
const RETRIES = 5;

export class ConflictError extends Error {
  constructor() { super("This was changed on another device."); this.name = "ConflictError"; }
}
export class DriveError extends Error {
  constructor(message, status) { super(message); this.name = "DriveError"; this.status = status; }
}

const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const busy = (r) => r.status === 429 || r.status >= 500;

export class OneDrive {
  constructor({ getToken, fetch = globalThis.fetch, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
    this.getToken = getToken;
    this.fetch = (...a) => fetch(...a);   // browsers need fetch called without another `this`
    this.wait = wait;
  }

  url(path, rest = "") {
    const parts = path.split("/");
    if (parts.some((p) => !p || p === "." || p === "..")) throw new DriveError("Invalid path");
    return `${GRAPH}:/${parts.map(encodeURIComponent).join("/")}${rest}`;
  }

  async graph(url, opts = {}) {
    for (let attempt = 0; ; attempt++) {
      const r = await this.fetch(url, { ...opts, headers: { ...opts.headers, Authorization: `Bearer ${await this.getToken()}` } });
      if (!busy(r) || attempt === RETRIES) return r;
      await this.pause(r, attempt);
    }
  }

  pause(r, attempt) {
    const asked = Number(r?.headers.get("Retry-After"));
    return this.wait(asked > 0 ? asked * 1000 : 1000 * 2 ** attempt);
  }

  async read(path) {
    const meta = await this.graph(this.url(path));
    if (meta.status === 404) return null;
    if (!meta.ok) throw new DriveError("Couldn't read from OneDrive", meta.status);
    const item = await meta.json();
    // The link is already authorised. Sending the token too would make the browser refuse it.
    const r = await this.fetch(item["@microsoft.graph.downloadUrl"], { cache: "no-store" });
    if (!r.ok) throw new DriveError("Couldn't download from OneDrive", r.status);
    return { bytes: new Uint8Array(await r.arrayBuffer()), etag: item.eTag };
  }

  /** etag null means the file must not exist yet. */
  async write(path, bytes, etag = null, retry = true) {
    const r = await this.graph(this.url(path, ":/content" + (etag ? "" : "?@microsoft.graph.conflictBehavior=fail")), {
      method: "PUT", body: bytes,
      headers: { "Content-Type": "application/octet-stream", ...(etag ? { "If-Match": etag } : {}) },
    });
    if (r.status === 412 || r.status === 409) throw new ConflictError();
    if (r.status === 404 && !etag && retry) {
      // On an app's first use OneDrive can answer "not found" and still have saved the file. Look before sending again.
      await this.pause(r, 0);
      const there = await this.read(path);
      if (!there) return this.write(path, bytes, null, false);
      if (!equal(there.bytes, bytes)) throw new ConflictError();
      return there.etag;
    }
    if (!r.ok) throw new DriveError("Couldn't save to OneDrive", r.status);
    return (await r.json()).eTag;
  }

  async uploadLarge(path, bytes, onProgress = () => {}) {
    const r = await this.graph(this.url(path, ":/createUploadSession"), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "replace" } }),
    });
    if (!r.ok) throw new DriveError("Couldn't start the upload", r.status);
    const { uploadUrl } = await r.json();
    let at = 0, failures = 0;
    while (at < bytes.length) {
      const end = Math.min(at + PIECE, bytes.length);
      let sent = null;
      try {
        sent = await this.fetch(uploadUrl, { method: "PUT", body: bytes.slice(at, end), headers: { "Content-Range": `bytes ${at}-${end - 1}/${bytes.length}` } });
      } catch { /* connection dropped: ask what arrived, below */ }
      if (sent?.status === 200 || sent?.status === 201) {
        const { eTag } = await sent.json();
        if (!eTag) break;
        onProgress(bytes.length);
        return eTag;
      }
      if (sent?.status === 202 && end < bytes.length) { at = end; onProgress(at); continue; }
      if (sent && !busy(sent) && sent.status !== 416) throw new DriveError("The upload was refused", sent.status);
      if (++failures > RETRIES) break;
      await this.pause(sent, failures - 1);
      at = await this.resumeAt(uploadUrl, at);
    }
    throw new DriveError("The upload didn't finish. Please try again.");
  }

  async resumeAt(uploadUrl, at) {
    try {
      const r = await this.fetch(uploadUrl);
      const next = r.ok ? parseInt((await r.json()).nextExpectedRanges?.[0], 10) : NaN;
      return Number.isNaN(next) ? at : next;
    } catch { return at; }
  }

  async remove(path) {
    const r = await this.graph(this.url(path), { method: "DELETE" });
    if (!r.ok && r.status !== 404) throw new DriveError("Couldn't delete from OneDrive", r.status);
  }
}

/** Microsoft sign-in by redirect, for personal accounts. Needs vendor/msal-browser loaded first. */
export function createSignIn({ clientId, redirectUri = location.origin + location.pathname }) {
  const app = new globalThis.msal.PublicClientApplication({
    auth: { clientId, authority: "https://login.microsoftonline.com/consumers", redirectUri },
    cache: { cacheLocation: "localStorage" },
  });
  let account = null;
  return {
    async init() {
      await app.initialize();
      account = (await app.handleRedirectPromise())?.account || app.getAllAccounts()[0] || null;
      return !!account;
    },
    signIn: () => app.loginRedirect({ scopes: SCOPES, prompt: "select_account" }),
    signOut: () => app.logoutRedirect({ account }),
    async getToken() {
      try { return (await app.acquireTokenSilent({ scopes: SCOPES, account })).accessToken; }
      catch (e) {
        if (!navigator.onLine || !(e instanceof globalThis.msal.InteractionRequiredAuthError)) throw new DriveError("Couldn't reach Microsoft sign-in");
        await app.acquireTokenRedirect({ scopes: SCOPES, account });
        throw new DriveError("Redirecting to Microsoft sign-in");
      }
    },
  };
}
