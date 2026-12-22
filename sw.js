// Keeps one complete copy of the app itself on the device, so it opens without a connection.
// Records never pass through here, and neither does anything sent to Microsoft.
// VERSION and FILES are written by scripts/stamp.mjs.
const VERSION = "records-3e1e91cdf719";
const FILES = {
  "./": "sha256-uTwq8p8l6L4oPRb5YY6UIaI5Qp4hB8d+CqV/NSaCUWo=",
  "app.css": "sha256-+0diqDGG35j62FHtTlM92KqBqMz4Hqs4wZlZLB0ZypI=",
  "config.js": "sha256-GM6y6Vqy4lkwJmRilYK5wCjcFp2OSpajrOcrULLjGEY=",
  "icons/icon-180.png": "sha256-wb3yBHw2xcMU2qcyqT5Q/LwMAHKwY17+TjYIngeARq8=",
  "icons/icon-192.png": "sha256-pdFDNrcrU2wQne0nsdJ6nzYoNavYIRGtzCkN444GHXY=",
  "icons/icon-512.png": "sha256-D3j3y5ueuiczp63UT4Y5X6r3tlTa/rv1V7MRcKCH44Y=",
  "js/app.js": "sha256-U1UtB7eqTI2U5nBWHaoHnrByznEV2EyGbI7WLJ/UHzA=",
  "js/catalogue.js": "sha256-14fAJuOzd1xT+GDqtnjS/qy+SoKnHGJFh5jtqglAs6E=",
  "js/chart.js": "sha256-XMQlzi+OGixHHjPKGG9zfurqsWjsUu7k4zLS3mrNjTI=",
  "js/crypto.js": "sha256-WRbDJtDbl4KjKO5V1eUFdZsFF2chIuGA9T9LXRCLTpI=",
  "js/entries.js": "sha256-kuNmqrYy4hCBNmWva6xMEZXe2onoAg41cxExKUicS5Y=",
  "js/files.js": "sha256-Pv7OCbqLRT0aUztQYRt2FDUEOi9CLE/W+VBBW0B7f60=",
  "js/keeper.js": "sha256-uDHjRuGGZhyTbk8DJu3b4WFSgWq0Gluu6YNS/zAJedY=",
  "js/local.js": "sha256-FBzyDdiTfPtNC9+oxUW9EeYOVjv8/6j/L9wkwhv65Q0=",
  "js/onedrive.js": "sha256-IZY2P3cYQ2ADWHWu/SmjkZ/5aYym1e3hwgG+YQBDBwo=",
  "js/passkey.js": "sha256-KewEPY1ygBZkeDW0MMrRHmSZ/VgUQIiX+VUfJf5HD2I=",
  "js/records.js": "sha256-NsQ7SxCPo1hH6hi5Sy2nX4hJ8C+bOuREkOW75Silumk=",
  "js/screens/draft.js": "sha256-xPZ4Jnav7b5Zq8mIzxdCEY3HoNpr1lgjbmjyEwKZiNs=",
  "js/screens/edit.js": "sha256-hPuvIU7taTKfYv3dXzDFgTfXlVDE4i+10f80m9xXwN4=",
  "js/screens/entry.js": "sha256-M5F4PQPgozCqG9rUNhvZA1KKbevk86KY/JIgg3RnCa4=",
  "js/screens/frame.js": "sha256-txSVVuy2mkosDz9/i6mIHXFvUl0E8Zqn9YE6HLyo8tk=",
  "js/screens/health.js": "sha256-kOtZmFZDDOzdviO9HBwv4T/FodeT6z5PiAkQ24+SDv0=",
  "js/screens/overview.js": "sha256-YREW58j6fFK75DGJkHB4hZN6eCpd+pn8aair4lM3nps=",
  "js/screens/rows.js": "sha256-kYmGKYE7RMnnUWlzoFFbAJv7gitkLqRTg0Gw0JyFg7s=",
  "js/screens/tags.js": "sha256-DpXW/D8Usk0+iXwOZ/tUxIYqNWzvhjgKMOk/ziT3+5c=",
  "js/screens/tests.js": "sha256-9ycDtrkOuwYvUqwJ7Y1ifS6Rw+RiGAjprcLQO2t832o=",
  "js/screens/timeline.js": "sha256-5GQvkGhoN1bJFyi892GAGL02SSE4fGAX+lzmdcOJNhs=",
  "js/secrets.js": "sha256-WSPdq1PoytRMR8yZ4XPyh0jPYRlXqUA+V+F7Ej/ze0w=",
  "js/session.js": "sha256-PvTXX3aEKRv5PrvbANnNT2TrSvOGBDcFtlQxP78XXVE=",
  "js/ui.js": "sha256-4AsSydn224dMfncOoqmx9J137O1TzJkv8pfUPnrDqaI=",
  "js/values.js": "sha256-ILlpAAb7pKreI2yF13Iox6VMTwOMzMzaEh8oZ1Pu8RU=",
  "js/vault.js": "sha256-XGwKdoCBp3vvJ5qN8b2KNQ90/jV7amVctXN8HH2YcRc=",
  "js/viewer.js": "sha256-6c85m85A4RGzhKAQAyzLtyoQo2D6J1STSWbH23K6If0=",
  "js/views.js": "sha256-czmmAgL0nhNtCi0/+o59YtK+CevJsSU2z37nbFw96ok=",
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
