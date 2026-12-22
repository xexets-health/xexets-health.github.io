// Keeps one complete copy of the app itself on the device, so it opens without a connection.
// Records never pass through here, and neither does anything sent to Microsoft.
// VERSION and FILES are written by scripts/stamp.mjs.
const VERSION = "records-d9998700fd50";
const FILES = {
  "./": "sha256-wE/+pONRyRpiEjzF/r7ZDxRtSXOVz5K5QhfEY7gb+44=",
  "app.css": "sha256-eWmjvQp8Kap98Oa5IoByBXoAYo2Pvjcx6mm2l0n3lQg=",
  "config.js": "sha256-GM6y6Vqy4lkwJmRilYK5wCjcFp2OSpajrOcrULLjGEY=",
  "icons/icon-180.png": "sha256-wb3yBHw2xcMU2qcyqT5Q/LwMAHKwY17+TjYIngeARq8=",
  "icons/icon-192.png": "sha256-pdFDNrcrU2wQne0nsdJ6nzYoNavYIRGtzCkN444GHXY=",
  "icons/icon-512.png": "sha256-D3j3y5ueuiczp63UT4Y5X6r3tlTa/rv1V7MRcKCH44Y=",
  "js/app.js": "sha256-dVgXb+FDytTAd54iHqL17ZDSkSZRIAZFE5MpaKvyc0M=",
  "js/catalogue.js": "sha256-14fAJuOzd1xT+GDqtnjS/qy+SoKnHGJFh5jtqglAs6E=",
  "js/crypto.js": "sha256-WRbDJtDbl4KjKO5V1eUFdZsFF2chIuGA9T9LXRCLTpI=",
  "js/entries.js": "sha256-4eev/+77XvZI6BuhQNadvPRuXi3FR7uOBIz7ADRUuYM=",
  "js/files.js": "sha256-Pv7OCbqLRT0aUztQYRt2FDUEOi9CLE/W+VBBW0B7f60=",
  "js/keeper.js": "sha256-uDHjRuGGZhyTbk8DJu3b4WFSgWq0Gluu6YNS/zAJedY=",
  "js/local.js": "sha256-FBzyDdiTfPtNC9+oxUW9EeYOVjv8/6j/L9wkwhv65Q0=",
  "js/notes.js": "sha256-iDmFn+mx6nBvsJmGuJ3bN0jOG+/pJP5Pq/IWnWuMuvA=",
  "js/onedrive.js": "sha256-IZY2P3cYQ2ADWHWu/SmjkZ/5aYym1e3hwgG+YQBDBwo=",
  "js/passkey.js": "sha256-KewEPY1ygBZkeDW0MMrRHmSZ/VgUQIiX+VUfJf5HD2I=",
  "js/records.js": "sha256-NsQ7SxCPo1hH6hi5Sy2nX4hJ8C+bOuREkOW75Silumk=",
  "js/secrets.js": "sha256-1qX72x/QRqgd3G/NSSHH6u1p8b1tOqhVbF59gN4Y0zE=",
  "js/session.js": "sha256-PvTXX3aEKRv5PrvbANnNT2TrSvOGBDcFtlQxP78XXVE=",
  "js/ui.js": "sha256-0rhv/Sqwh3U5U8VlmrUOh2ppcWAvp0HiEYDDwmr9Gh8=",
  "js/values.js": "sha256-ILlpAAb7pKreI2yF13Iox6VMTwOMzMzaEh8oZ1Pu8RU=",
  "js/vault.js": "sha256-XGwKdoCBp3vvJ5qN8b2KNQ90/jV7amVctXN8HH2YcRc=",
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
