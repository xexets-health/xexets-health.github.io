// Keeps one complete copy of the app itself on the device, so it opens without a connection.
// Records never pass through here, and neither does anything sent to Microsoft.
// VERSION and FILES are written by scripts/stamp.mjs.
const VERSION = "records-bfe5e5478e53";
const FILES = {
  "./": "sha256-wE/+pONRyRpiEjzF/r7ZDxRtSXOVz5K5QhfEY7gb+44=",
  "app.css": "sha256-eWmjvQp8Kap98Oa5IoByBXoAYo2Pvjcx6mm2l0n3lQg=",
  "config.js": "sha256-GM6y6Vqy4lkwJmRilYK5wCjcFp2OSpajrOcrULLjGEY=",
  "icons/icon-180.png": "sha256-wb3yBHw2xcMU2qcyqT5Q/LwMAHKwY17+TjYIngeARq8=",
  "icons/icon-192.png": "sha256-pdFDNrcrU2wQne0nsdJ6nzYoNavYIRGtzCkN444GHXY=",
  "icons/icon-512.png": "sha256-D3j3y5ueuiczp63UT4Y5X6r3tlTa/rv1V7MRcKCH44Y=",
  "js/app.js": "sha256-n5n175PHVEbdInWw6+tQaWEg6k/do+L99b7nEzkeqr0=",
  "js/crypto.js": "sha256-J2PWHmVGrOBXNW67AxkXpjJnoodvwsk9FIObb4hBghA=",
  "js/keeper.js": "sha256-VpiJCer7gPPgeUlbxzwnQHm8wPOv61XILV93FGZxzR8=",
  "js/local.js": "sha256-d2Phaq9T3uFM+MTXwum2cBiPeQXwHrZLngQXDAi2820=",
  "js/notes.js": "sha256-veePppmrZZDqnzBNGTkGxEbohE0EQwuAfiaQYP3JvJM=",
  "js/onedrive.js": "sha256-0I+h1MRj1ddUUvcz1KS0Vjyot40+C94Wcif+HNeiT3E=",
  "js/passkey.js": "sha256-KewEPY1ygBZkeDW0MMrRHmSZ/VgUQIiX+VUfJf5HD2I=",
  "js/records.js": "sha256-fTb3mqDr2MaF9HHOYg599GsdH8G7SrzrBp7L1nN7jO0=",
  "js/secrets.js": "sha256-1qX72x/QRqgd3G/NSSHH6u1p8b1tOqhVbF59gN4Y0zE=",
  "js/session.js": "sha256-s7PMkgpisn9bN2CJmwfXFrhKCCwELpufvh0CIYVmb9Y=",
  "js/ui.js": "sha256-wOMe+6VzBya/UqpUBI51t6SFh9eDOSpoFjp+DKIXSDE=",
  "js/vault.js": "sha256-vmNzazP8+NwBytsvK9y7ICbVFBB6+HPxpEs2vInakRM=",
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
