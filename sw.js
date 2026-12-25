// Keeps one complete copy of the app itself on the device, so it opens without a connection.
// Records never pass through here, and neither does anything sent to Microsoft.
// VERSION and FILES are written by scripts/stamp.mjs.
const VERSION = "records-a53e6fdb21fc";
const FILES = {
  "./": "sha256-uTwq8p8l6L4oPRb5YY6UIaI5Qp4hB8d+CqV/NSaCUWo=",
  "app.css": "sha256-CaeUoo4dwXLTpN/xUta6086PWyAArq+QV1LtSM36kbk=",
  "config.js": "sha256-GM6y6Vqy4lkwJmRilYK5wCjcFp2OSpajrOcrULLjGEY=",
  "icons/icon-180.png": "sha256-wb3yBHw2xcMU2qcyqT5Q/LwMAHKwY17+TjYIngeARq8=",
  "icons/icon-192.png": "sha256-pdFDNrcrU2wQne0nsdJ6nzYoNavYIRGtzCkN444GHXY=",
  "icons/icon-512.png": "sha256-D3j3y5ueuiczp63UT4Y5X6r3tlTa/rv1V7MRcKCH44Y=",
  "js/after-lock.js": "sha256-ONu4gHC3DV0Cigkke0eHhTHCTyLFIprN2e8B7GnOXUE=",
  "js/app.js": "sha256-PQdV3wPc7Ayia72Ls89RUAVYwwuPRu/UWExd8dlKMAE=",
  "js/catalogue.js": "sha256-dWslU/1rR9g4wDK7fx1oJABoVYysFdiiWV/Aki6bOEc=",
  "js/chart.js": "sha256-XMQlzi+OGixHHjPKGG9zfurqsWjsUu7k4zLS3mrNjTI=",
  "js/crypto.js": "sha256-WRbDJtDbl4KjKO5V1eUFdZsFF2chIuGA9T9LXRCLTpI=",
  "js/entries.js": "sha256-6BTyGnQtpMLzejIV1oVg76bW/7NjeCkZWRHAWdurZAY=",
  "js/export.js": "sha256-DGXwK1MdobFpdk2vCfPCEQzXH2zx864OEBckD7RxiN0=",
  "js/files.js": "sha256-9tOe0TFTin8PE25PZ/ZdSkRaIHpYY+i8wjwwpLTElew=",
  "js/importing.js": "sha256-gtQG8XBMDFWzhbpplIsUNyjdxCzUMR9d+0MDjEAtJJU=",
  "js/keeper.js": "sha256-3+s99qCPeakEy5ni6j6n+3CPh/rHwzXd8kw3cD97+nE=",
  "js/kept.js": "sha256-konGCBbm3uqCBHhqBJPsucj0rCSp03Roy1/kzxKVDcs=",
  "js/local.js": "sha256-JKsU5m7olJp7ZqbIQ81AFd7GqiAECsMeiRz68WaiDQI=",
  "js/mac.js": "sha256-53yKLeKjT4pSeX4QGS/IVZ6sm1IudtoY1ybvlpjWzD4=",
  "js/mytests.js": "sha256-yHSFNi0uvpGqD5kcm8dLJjEgHOrwnL+TZKQ0Q6l+OQ0=",
  "js/onedrive.js": "sha256-IZY2P3cYQ2ADWHWu/SmjkZ/5aYym1e3hwgG+YQBDBwo=",
  "js/onenote.js": "sha256-Neb6eGGi1Nw9EwG7EshD4w5gdqMk2Kc0LO2oTFLBQUk=",
  "js/pages.js": "sha256-Gx4wQbvAfI1uEBsc0BQQTvI7Rz5Pr5CGPiAMP9d5NG8=",
  "js/passkey.js": "sha256-KewEPY1ygBZkeDW0MMrRHmSZ/VgUQIiX+VUfJf5HD2I=",
  "js/pasted.js": "sha256-odXjz8lra6DN9lthQ5Lzw42N4NRtYqsT/dhE56neAQ8=",
  "js/reading.js": "sha256-nAVX2pYM+a04UGcNZ/RAIXdyM2puumx04tbAisa92/I=",
  "js/records.js": "sha256-JK7xVrvQ6Q+tnjvyDLVMQK75aWCNZp1VbwtseWOCZTw=",
  "js/scanning.js": "sha256-YpOYov3/yLHsIfULzR7T5B2P8ys3azrSNIaYLpxE/dU=",
  "js/screens/draft.js": "sha256-xPZ4Jnav7b5Zq8mIzxdCEY3HoNpr1lgjbmjyEwKZiNs=",
  "js/screens/edit.js": "sha256-oHytYjpdt/GcJHBxYJZX8amQenBtB1Snwe610FoIVq0=",
  "js/screens/entry.js": "sha256-dDN1H9B77Vj9dWBvMnW5W4bpKvfAJPQuscD/X5u/alU=",
  "js/screens/export.js": "sha256-+VWdsoO9WAuNG/litUXPMmS5AoD46DYNmzCjJq4AZ/I=",
  "js/screens/eyes.js": "sha256-MRa+WL3kqvCokhQJa2/FOLFqqBXmlX2xDd+dH5Z4Mcs=",
  "js/screens/frame.js": "sha256-miMA1RvAeEpByhjRO9rAjayyzGn9yX8xAySofMCt9N4=",
  "js/screens/health.js": "sha256-gpgXIm/PxlnyDRn45e0HjJPEuOX5LOMOA0H/rhTjiH4=",
  "js/screens/import.js": "sha256-4AYuVuIzkcPZ0/xF8sBNr8FJm16oJ+ySiK5ZCVL924c=",
  "js/screens/mytests.js": "sha256-Z2tthOnYusJWJdN0Rka97zCQoKuVxwk7caGi5MeteC8=",
  "js/screens/original.js": "sha256-xpXW/i6bgmvVZc5001gYyx6HrjQpxjcGoL+D8fVAN+A=",
  "js/screens/overview.js": "sha256-/aR9si+FJ8BDipdIQ1cCOkzZbylHO8qh0LiTuhASjsI=",
  "js/screens/paste.js": "sha256-e/HrWgavEJ+Awsse2MpS64WlLAiZnS1OeNJEso/V9ck=",
  "js/screens/read.js": "sha256-eWZEjodnCxBdtDJQM83wlU3l5vewF9lZK+p2hjf2V7A=",
  "js/screens/review.js": "sha256-mSNinwcN2qsAyOkg+Wo3rAU21L/3IdNu9p3UTHKoac4=",
  "js/screens/rows.js": "sha256-NwFlprsshPXuTYiwur6xDa/HVqxx+o1vXbxg2M+Vacc=",
  "js/screens/tags.js": "sha256-91uy/jCYwflZ7Q1Hx2vnBfTLZaNb5QeeCfLzjYTV+I0=",
  "js/screens/tests.js": "sha256-BbDVUfpRVOzUnS9BjlF2jLAurBz3mMF5vFpeAb67ov8=",
  "js/screens/texts.js": "sha256-dJDHqG1ptrkI/xtdGXcFris+gVW1TAzfj/9Me4hwoGA=",
  "js/screens/tidy.js": "sha256-nlxA4N9T/zsnHoqaDGAW09Y7+PYPWqWfB75aqIs5mh0=",
  "js/screens/timeline.js": "sha256-FEAGR7rzcdMDkSwcu5nHe2TsFNbNPmycvp4ExYdXkBc=",
  "js/screens/types.js": "sha256-uq6ouJucT1lWTm9Y5jPQ9tlaU5ZehmvZxvPsdhX7ym8=",
  "js/secrets.js": "sha256-WSPdq1PoytRMR8yZ4XPyh0jPYRlXqUA+V+F7Ej/ze0w=",
  "js/session.js": "sha256-PvTXX3aEKRv5PrvbANnNT2TrSvOGBDcFtlQxP78XXVE=",
  "js/suggest.js": "sha256-/Wz3+KfdXbepR5Le3Fp47XN6ZJsim/fNeGJK07pbdtA=",
  "js/tidy.js": "sha256-Uv21h4N2TpmLw7P4PuDHHTw/ChvgZze5ngjVrJgzazo=",
  "js/ui.js": "sha256-JXAuRJ5MZ08f5Sr/c/85eH4kJ5RA6r64v0IUavqLjT8=",
  "js/values.js": "sha256-8ACHXezwSf0W2dVu2BL+kNjgsTXpWnE0Or/GRD4uKdc=",
  "js/vault.js": "sha256-6bGvAhOG+9vGZFbFwAWF5g9mwUuh9wZMA3DQxVfPWAE=",
  "js/viewer.js": "sha256-m3TQecGARYZEqQWICcl2rQpOz8z7VRWsQic64o/gwFI=",
  "js/views.js": "sha256-4R3/n+c2qUXosOgiN0QeiYtbOQg6AhzABUnl1NDehH4=",
  "js/waiting.js": "sha256-sAffLjIEDwTB5lRfkcFkhg1rQ2Sb+RrW68XW0vRSL2Y=",
  "js/words.js": "sha256-u2BJLQKvAvKOYBRqmqLdd2CQv/J7M+qMDfKGECBMOHU=",
  "js/zip.js": "sha256-4Pqrdm5wfOOs/sm0VA5gkTtznxkj2DJE544UX970Ka0=",
  "manifest.webmanifest": "sha256-ChIe/WuorQTOtISmT28m2ZqbzFgxWmaNBWT2eQjowyU=",
  "vendor/jbig2_nowasm_fallback.js": "sha256-cBUCIzlkh+HM/vfqxh/HgAdK1/zJ6EO3AqijvCMQdJQ=",
  "vendor/msal-browser-3.27.0.min.js": "sha256-KvQimIigNFFBry6FiGLUNeLmRGpcZWKON5+MBzn/hkE=",
  "vendor/openjpeg_nowasm_fallback.js": "sha256-KFXxWQ5/16u78gTNE6XAnTDJL+LJMT+3K2Sqdj/otPM=",
  "vendor/pdf-6.5.438.min.mjs": "sha256-UirSyDvIoAEOfwzGDQiSt3yNK/LJcC3BIogxHZQnD0I=",
  "vendor/pdf.worker-6.5.438.min.mjs": "sha256-tMg1Pe0NiNLiAJV0op604MP/fpQuzfUe9fcVZqlmfzE="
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
