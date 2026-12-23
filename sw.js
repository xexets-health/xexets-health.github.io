// Keeps one complete copy of the app itself on the device, so it opens without a connection.
// Records never pass through here, and neither does anything sent to Microsoft.
// VERSION and FILES are written by scripts/stamp.mjs.
const VERSION = "records-4d10a0a96c6f";
const FILES = {
  "./": "sha256-uTwq8p8l6L4oPRb5YY6UIaI5Qp4hB8d+CqV/NSaCUWo=",
  "app.css": "sha256-oNTgnCARDo07+GDSlWXRxxpmHSMEBUHPQt6gpT+9EgE=",
  "config.js": "sha256-GM6y6Vqy4lkwJmRilYK5wCjcFp2OSpajrOcrULLjGEY=",
  "icons/icon-180.png": "sha256-wb3yBHw2xcMU2qcyqT5Q/LwMAHKwY17+TjYIngeARq8=",
  "icons/icon-192.png": "sha256-pdFDNrcrU2wQne0nsdJ6nzYoNavYIRGtzCkN444GHXY=",
  "icons/icon-512.png": "sha256-D3j3y5ueuiczp63UT4Y5X6r3tlTa/rv1V7MRcKCH44Y=",
  "js/app.js": "sha256-ePnQLJ9v+c+WQTV1a8E/6hp+DgkVtXjLBgFJKiAg7+U=",
  "js/catalogue.js": "sha256-ahMeguKyspXH7qQy5z9b1mpPRs76hv5PoK/3Ln2P1TU=",
  "js/chart.js": "sha256-XMQlzi+OGixHHjPKGG9zfurqsWjsUu7k4zLS3mrNjTI=",
  "js/crypto.js": "sha256-WRbDJtDbl4KjKO5V1eUFdZsFF2chIuGA9T9LXRCLTpI=",
  "js/entries.js": "sha256-PUOeLs2ARbkJ1dJ/tZFcq4MP44Rv3J7pJjOu1LjqOMc=",
  "js/export.js": "sha256-hsFCrn7z/OMqkOffk+lGX8L18S03JrVXunSVdkq5lmA=",
  "js/files.js": "sha256-LbVvKlpPncAnHNMETgO7j+KEm7onHKMxvOmikwywWHg=",
  "js/keeper.js": "sha256-4eORC0fy6nTaKMg0/DCaSePXbdRbd/z9YMr8ElK295U=",
  "js/local.js": "sha256-FBzyDdiTfPtNC9+oxUW9EeYOVjv8/6j/L9wkwhv65Q0=",
  "js/mac.js": "sha256-QNkrCxtDIync41/VgABVnmKGpto700FI9gGhy8dHl6Y=",
  "js/ocr-worker.js": "sha256-TV/wdNmW/TgI1bdVZ1mnTzaknnVxJ4/0pu3wed7LHs8=",
  "js/onedrive.js": "sha256-IZY2P3cYQ2ADWHWu/SmjkZ/5aYym1e3hwgG+YQBDBwo=",
  "js/pages.js": "sha256-Gx4wQbvAfI1uEBsc0BQQTvI7Rz5Pr5CGPiAMP9d5NG8=",
  "js/passkey.js": "sha256-KewEPY1ygBZkeDW0MMrRHmSZ/VgUQIiX+VUfJf5HD2I=",
  "js/reading.js": "sha256-BMQnKF16wy2g9n3tqACV3usicfJO9DKc6N63sxbAVgY=",
  "js/records.js": "sha256-JK7xVrvQ6Q+tnjvyDLVMQK75aWCNZp1VbwtseWOCZTw=",
  "js/screens/draft.js": "sha256-xPZ4Jnav7b5Zq8mIzxdCEY3HoNpr1lgjbmjyEwKZiNs=",
  "js/screens/edit.js": "sha256-3PLLE2NYoLm/Te47NvZYvOtgam/5CdwY/DcID4jPWuY=",
  "js/screens/entry.js": "sha256-IC1G3Wl6yWtZCHh0ryX1crZMkUIYvTIccbNfwdWbp0w=",
  "js/screens/export.js": "sha256-+VWdsoO9WAuNG/litUXPMmS5AoD46DYNmzCjJq4AZ/I=",
  "js/screens/frame.js": "sha256-zgm2SZvBMCNHjUpII5r0YwXYbKY2aWdJQItguYjJ1cY=",
  "js/screens/health.js": "sha256-kOtZmFZDDOzdviO9HBwv4T/FodeT6z5PiAkQ24+SDv0=",
  "js/screens/original.js": "sha256-xpXW/i6bgmvVZc5001gYyx6HrjQpxjcGoL+D8fVAN+A=",
  "js/screens/overview.js": "sha256-9jd72lz3vBw34r3N5KEr62Id6RWlpiujTzE/mK/f71A=",
  "js/screens/read.js": "sha256-FRYt+b00SvatTE8hq5CxWy1noxf5r7c/ww+KMWboI00=",
  "js/screens/review.js": "sha256-mSNinwcN2qsAyOkg+Wo3rAU21L/3IdNu9p3UTHKoac4=",
  "js/screens/rows.js": "sha256-uHK2s7yoyzzMPOCb4/QybmpRLo+qFwLXZLXuOf6lgws=",
  "js/screens/tags.js": "sha256-DpXW/D8Usk0+iXwOZ/tUxIYqNWzvhjgKMOk/ziT3+5c=",
  "js/screens/tests.js": "sha256-gN/UfCAVQStmqHW9EPXzV+3GlQDwJNUAuqpz1Mp4Rus=",
  "js/screens/texts.js": "sha256-lBWIuXy7p6cZXhbv8r6/R30RLHARuatulcD5mvRyGL4=",
  "js/screens/timeline.js": "sha256-CaZj95pbopn8+nTyrOuzBM8rVQtvOqaoWsU2o8KE57k=",
  "js/secrets.js": "sha256-WSPdq1PoytRMR8yZ4XPyh0jPYRlXqUA+V+F7Ej/ze0w=",
  "js/session.js": "sha256-PvTXX3aEKRv5PrvbANnNT2TrSvOGBDcFtlQxP78XXVE=",
  "js/suggest.js": "sha256-SLoVV233SFwDX4GK1zLBE6WeRw9gJ+rKfG5nVl652i4=",
  "js/ui.js": "sha256-uqqUOV82tTRhLhPQ/ueQYI4PyDN5yMBuwyHxblBAlZ8=",
  "js/values.js": "sha256-BPimJLl98rnyeI0snogDteAXkceBx6Np/5xGkjE6sCE=",
  "js/vault.js": "sha256-6bGvAhOG+9vGZFbFwAWF5g9mwUuh9wZMA3DQxVfPWAE=",
  "js/viewer.js": "sha256-5vrJYdsRg/AXOu6rTyU2Vc8tY4Yy9GRAC6wcVge2buE=",
  "js/views.js": "sha256-9Q/QoBtT1GAtuAagF80oaS9VZMHOjFRTr8A6Lk7Djik=",
  "js/waiting.js": "sha256-sAffLjIEDwTB5lRfkcFkhg1rQ2Sb+RrW68XW0vRSL2Y=",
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
