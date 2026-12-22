// Keeps one complete copy of the app itself on the device, so it opens without a connection.
// Records never pass through here, and neither does anything sent to Microsoft.
// VERSION and FILES are written by scripts/stamp.mjs.
const VERSION = "records-a39788d97616";
const FILES = {
  "./": "sha256-uTwq8p8l6L4oPRb5YY6UIaI5Qp4hB8d+CqV/NSaCUWo=",
  "app.css": "sha256-+0diqDGG35j62FHtTlM92KqBqMz4Hqs4wZlZLB0ZypI=",
  "config.js": "sha256-GM6y6Vqy4lkwJmRilYK5wCjcFp2OSpajrOcrULLjGEY=",
  "icons/icon-180.png": "sha256-wb3yBHw2xcMU2qcyqT5Q/LwMAHKwY17+TjYIngeARq8=",
  "icons/icon-192.png": "sha256-pdFDNrcrU2wQne0nsdJ6nzYoNavYIRGtzCkN444GHXY=",
  "icons/icon-512.png": "sha256-D3j3y5ueuiczp63UT4Y5X6r3tlTa/rv1V7MRcKCH44Y=",
  "js/app.js": "sha256-27g0GXaP63/i/hh5b2s7BHmSbs8quK1ZhufctR5nN5g=",
  "js/catalogue.js": "sha256-JzId/Fy4/I/zrj6W//YsNf1nkNykCjb0xhXVPBdHVx8=",
  "js/chart.js": "sha256-XMQlzi+OGixHHjPKGG9zfurqsWjsUu7k4zLS3mrNjTI=",
  "js/crypto.js": "sha256-WRbDJtDbl4KjKO5V1eUFdZsFF2chIuGA9T9LXRCLTpI=",
  "js/entries.js": "sha256-J8JrpAgnShOL44JNo9XvLhe+dyJOuuws2UopfmYXkAk=",
  "js/files.js": "sha256-TQDdMONsop6MN7KkYcKEc7ZDWjzsBko/O2dLDGdX5ME=",
  "js/keeper.js": "sha256-ClPz7NtN0xKXBaaDMHQV5VB3tYoMepEIyqT+Aueqsmo=",
  "js/local.js": "sha256-FBzyDdiTfPtNC9+oxUW9EeYOVjv8/6j/L9wkwhv65Q0=",
  "js/onedrive.js": "sha256-IZY2P3cYQ2ADWHWu/SmjkZ/5aYym1e3hwgG+YQBDBwo=",
  "js/pages.js": "sha256-13JJEfYHUWWSoWdwRYSmSEIttzS8JlcOFPTgEqPywnI=",
  "js/passkey.js": "sha256-KewEPY1ygBZkeDW0MMrRHmSZ/VgUQIiX+VUfJf5HD2I=",
  "js/records.js": "sha256-wc0ZGJFHwpHo8p0i2DVrD00vAKf0JHU9PsouWKmkDOw=",
  "js/screens/draft.js": "sha256-xPZ4Jnav7b5Zq8mIzxdCEY3HoNpr1lgjbmjyEwKZiNs=",
  "js/screens/edit.js": "sha256-mutuwOyXWi/uR4kCo05QMboM/Y8FztRj2Kj41RJt080=",
  "js/screens/entry.js": "sha256-3xq8YelNfVv5O6b4dvC9JmX7t/cwWQTjCqakIJjKesQ=",
  "js/screens/frame.js": "sha256-biA51GtgqX1q6ytwlsUX8DwA0F2ZuQq7WTYtgk5L4pg=",
  "js/screens/health.js": "sha256-kOtZmFZDDOzdviO9HBwv4T/FodeT6z5PiAkQ24+SDv0=",
  "js/screens/overview.js": "sha256-+viThcjnN46S5+jFV/D4hdZedVa88lS2PK8Zc2MiKXs=",
  "js/screens/rows.js": "sha256-Msys4/mTgroYLT2vUVhKdpw2h4+MJwpfmXRG1b8iDII=",
  "js/screens/tags.js": "sha256-DpXW/D8Usk0+iXwOZ/tUxIYqNWzvhjgKMOk/ziT3+5c=",
  "js/screens/tests.js": "sha256-gN/UfCAVQStmqHW9EPXzV+3GlQDwJNUAuqpz1Mp4Rus=",
  "js/screens/timeline.js": "sha256-5GQvkGhoN1bJFyi892GAGL02SSE4fGAX+lzmdcOJNhs=",
  "js/secrets.js": "sha256-WSPdq1PoytRMR8yZ4XPyh0jPYRlXqUA+V+F7Ej/ze0w=",
  "js/session.js": "sha256-PvTXX3aEKRv5PrvbANnNT2TrSvOGBDcFtlQxP78XXVE=",
  "js/ui.js": "sha256-uqqUOV82tTRhLhPQ/ueQYI4PyDN5yMBuwyHxblBAlZ8=",
  "js/values.js": "sha256-BPimJLl98rnyeI0snogDteAXkceBx6Np/5xGkjE6sCE=",
  "js/vault.js": "sha256-XGwKdoCBp3vvJ5qN8b2KNQ90/jV7amVctXN8HH2YcRc=",
  "js/viewer.js": "sha256-5vrJYdsRg/AXOu6rTyU2Vc8tY4Yy9GRAC6wcVge2buE=",
  "js/views.js": "sha256-3Mfv/SNT5lYEI0vKFXcWqj+bBt6c9+Oyjr7x5ZygGb0=",
  "js/words.js": "sha256-u2BJLQKvAvKOYBRqmqLdd2CQv/J7M+qMDfKGECBMOHU=",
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
