// Keeps one complete copy of the app itself on the device, so it opens without a connection.
// Records never pass through here, and neither does anything sent to Microsoft.
// VERSION and FILES are written by scripts/stamp.mjs.
const VERSION = "records-6f5569ec4664";
const FILES = {
  "./": "sha256-uTwq8p8l6L4oPRb5YY6UIaI5Qp4hB8d+CqV/NSaCUWo=",
  "app.css": "sha256-OXUdDEyQw+nsaDqzfIhdidyv3+e5IAgEsx9sI3B2Imc=",
  "config.js": "sha256-GM6y6Vqy4lkwJmRilYK5wCjcFp2OSpajrOcrULLjGEY=",
  "icons/icon-180.png": "sha256-wb3yBHw2xcMU2qcyqT5Q/LwMAHKwY17+TjYIngeARq8=",
  "icons/icon-192.png": "sha256-pdFDNrcrU2wQne0nsdJ6nzYoNavYIRGtzCkN444GHXY=",
  "icons/icon-512.png": "sha256-D3j3y5ueuiczp63UT4Y5X6r3tlTa/rv1V7MRcKCH44Y=",
  "js/app.js": "sha256-lA/r7EYUwJRjbHSBLr+16hGIoTWsZ1JLlS5pwxZdGoE=",
  "js/catalogue.js": "sha256-ahMeguKyspXH7qQy5z9b1mpPRs76hv5PoK/3Ln2P1TU=",
  "js/chart.js": "sha256-XMQlzi+OGixHHjPKGG9zfurqsWjsUu7k4zLS3mrNjTI=",
  "js/crypto.js": "sha256-WRbDJtDbl4KjKO5V1eUFdZsFF2chIuGA9T9LXRCLTpI=",
  "js/entries.js": "sha256-XiQsYUpYkStcneNMfpdsvRE4XT+utEVCK3vBFNVVK1M=",
  "js/export.js": "sha256-2b+KO09BWFdWwRZhvDA1P+wNBz8QtXR00q/9hYqoBpw=",
  "js/files.js": "sha256-LbVvKlpPncAnHNMETgO7j+KEm7onHKMxvOmikwywWHg=",
  "js/keeper.js": "sha256-axMuUV/xwxQXGl8z95ymUBgs+wak5CUd/Wkkp3UM61M=",
  "js/local.js": "sha256-FBzyDdiTfPtNC9+oxUW9EeYOVjv8/6j/L9wkwhv65Q0=",
  "js/ocr-worker.js": "sha256-rI6ma9862Gsy9f7pa7a0/KwrrT1W+LWCtgouDu2frSU=",
  "js/onedrive.js": "sha256-IZY2P3cYQ2ADWHWu/SmjkZ/5aYym1e3hwgG+YQBDBwo=",
  "js/pages.js": "sha256-13JJEfYHUWWSoWdwRYSmSEIttzS8JlcOFPTgEqPywnI=",
  "js/passkey.js": "sha256-KewEPY1ygBZkeDW0MMrRHmSZ/VgUQIiX+VUfJf5HD2I=",
  "js/reading.js": "sha256-49WNp0wKI6gKU/qnRWzceitOElhcYG4LQ3KNaLeuMkc=",
  "js/records.js": "sha256-QD5F9wj1ufZ6qGR4kRZ3NWCyAEKfTym2Jh0REzNb3xE=",
  "js/screens/draft.js": "sha256-xPZ4Jnav7b5Zq8mIzxdCEY3HoNpr1lgjbmjyEwKZiNs=",
  "js/screens/edit.js": "sha256-Ub/InmmqD0Sjm0gMj34EE6HhYqlzJhE/eQc5mG+at1M=",
  "js/screens/entry.js": "sha256-ISHuvm6NsxX0sg7WU7gkZR7ktaZv0B+F1WF5h35HGO0=",
  "js/screens/export.js": "sha256-jE1KX85WmpbPFp58x6x5CO9UvMJfL1SyUaQ76UZcO8M=",
  "js/screens/frame.js": "sha256-rAA3tLi7R2e2UTHoWusUV1BQWVkhl6WWYjTCvZN/wCQ=",
  "js/screens/health.js": "sha256-kOtZmFZDDOzdviO9HBwv4T/FodeT6z5PiAkQ24+SDv0=",
  "js/screens/original.js": "sha256-ddgezK50nlVlDklrsNlK/iBnRBZaV5wr6EtSyZZxva8=",
  "js/screens/overview.js": "sha256-+viThcjnN46S5+jFV/D4hdZedVa88lS2PK8Zc2MiKXs=",
  "js/screens/review.js": "sha256-XcDBiDXIGi2AnXmOAENuEFv1U6WIl4aexwlBDITKlrY=",
  "js/screens/rows.js": "sha256-Msys4/mTgroYLT2vUVhKdpw2h4+MJwpfmXRG1b8iDII=",
  "js/screens/tags.js": "sha256-DpXW/D8Usk0+iXwOZ/tUxIYqNWzvhjgKMOk/ziT3+5c=",
  "js/screens/tests.js": "sha256-gN/UfCAVQStmqHW9EPXzV+3GlQDwJNUAuqpz1Mp4Rus=",
  "js/screens/timeline.js": "sha256-5GQvkGhoN1bJFyi892GAGL02SSE4fGAX+lzmdcOJNhs=",
  "js/secrets.js": "sha256-WSPdq1PoytRMR8yZ4XPyh0jPYRlXqUA+V+F7Ej/ze0w=",
  "js/session.js": "sha256-PvTXX3aEKRv5PrvbANnNT2TrSvOGBDcFtlQxP78XXVE=",
  "js/suggest.js": "sha256-H1H+r6TK+HZjVtxF+lNyVIfBl6GszQWLD1DxoNa5I7k=",
  "js/ui.js": "sha256-L0NFigevNwIYpxq+m6E4uEhpqowD2B6kVivzLRAi7fk=",
  "js/values.js": "sha256-BPimJLl98rnyeI0snogDteAXkceBx6Np/5xGkjE6sCE=",
  "js/vault.js": "sha256-XGwKdoCBp3vvJ5qN8b2KNQ90/jV7amVctXN8HH2YcRc=",
  "js/viewer.js": "sha256-5vrJYdsRg/AXOu6rTyU2Vc8tY4Yy9GRAC6wcVge2buE=",
  "js/views.js": "sha256-G4MCXrkifnj64Fl6ugYEYy7xB7pN3fTyvUGE1p8Eoy4=",
  "js/waiting.js": "sha256-VQ2J7i2yKDxpX/39HjDPOyi1fWpwS8nv/m/dQ5MlVt0=",
  "js/words.js": "sha256-u2BJLQKvAvKOYBRqmqLdd2CQv/J7M+qMDfKGECBMOHU=",
  "js/zip.js": "sha256-4Pqrdm5wfOOs/sm0VA5gkTtznxkj2DJE544UX970Ka0=",
  "manifest.webmanifest": "sha256-ChIe/WuorQTOtISmT28m2ZqbzFgxWmaNBWT2eQjowyU=",
  "vendor/msal-browser-3.27.0.min.js": "sha256-KvQimIigNFFBry6FiGLUNeLmRGpcZWKON5+MBzn/hkE="
};

const address = (path) => new URL(path, self.registration.scope).href;
const KNOWN = new Set(Object.keys(FILES).map(address));

self.addEventListener("install", (e) => e.waitUntil((async () => {
  const cache = await caches.open(VERSION);
  // The hashes make sure every file belongs to this version. If any doesn't, the version already here stays in use.
  await Promise.all(Object.entries(FILES).map(async ([path, integrity]) => {
    const r = await fetch(address(path), { cache: "reload", integrity });
    if (!r.ok) throw new Error(`Couldn't store ${path}`);
    await cache.put(address(path), r);
  }));
  await self.skipWaiting();
})()));

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== VERSION) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener("fetch", (e) => {
  const { url, method } = e.request;
  if (method !== "GET" || !KNOWN.has(url.split("#")[0])) return;
  e.respondWith((async () => (await (await caches.open(VERSION)).match(url.split("#")[0])) || fetch(e.request))());
});
