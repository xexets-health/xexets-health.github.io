// Keeps one complete copy of the app itself on the device, so it opens without a connection.
// Records never pass through here, and neither does anything sent to Microsoft.
// VERSION and FILES are written by scripts/stamp.mjs.
const VERSION = "records-ab06e0f22ec2";
const FILES = {
  "./": "sha256-uTwq8p8l6L4oPRb5YY6UIaI5Qp4hB8d+CqV/NSaCUWo=",
  "app.css": "sha256-u8eH+JnqKOOWKccMeopbXoctyJLSCVqNYoVk9CfDwbI=",
  "config.js": "sha256-GM6y6Vqy4lkwJmRilYK5wCjcFp2OSpajrOcrULLjGEY=",
  "icons/icon-180.png": "sha256-wb3yBHw2xcMU2qcyqT5Q/LwMAHKwY17+TjYIngeARq8=",
  "icons/icon-192.png": "sha256-pdFDNrcrU2wQne0nsdJ6nzYoNavYIRGtzCkN444GHXY=",
  "icons/icon-512.png": "sha256-D3j3y5ueuiczp63UT4Y5X6r3tlTa/rv1V7MRcKCH44Y=",
  "js/after-lock.js": "sha256-ONu4gHC3DV0Cigkke0eHhTHCTyLFIprN2e8B7GnOXUE=",
  "js/app.js": "sha256-SDtZ3DjrAhjmBbdQajrgHGeCTuQ+Ljcvkdl5FLUriuA=",
  "js/catalogue.js": "sha256-CWlC3RIxEN6BYvMHXliD5wDkZTc1a+6hzS8U2p32siw=",
  "js/chart.js": "sha256-XMQlzi+OGixHHjPKGG9zfurqsWjsUu7k4zLS3mrNjTI=",
  "js/crypto.js": "sha256-WRbDJtDbl4KjKO5V1eUFdZsFF2chIuGA9T9LXRCLTpI=",
  "js/entries.js": "sha256-IxsDH0uXbbJEC6gePd3u1pMdMn0AdAAe3WyuY2uRdH4=",
  "js/export.js": "sha256-tq4NJVB4YhEZ4sfi0bP0ScQt+VUUN/v12s3zqp0NImI=",
  "js/files.js": "sha256-9tOe0TFTin8PE25PZ/ZdSkRaIHpYY+i8wjwwpLTElew=",
  "js/importing.js": "sha256-gtQG8XBMDFWzhbpplIsUNyjdxCzUMR9d+0MDjEAtJJU=",
  "js/keeper.js": "sha256-AUNSkrTLHHAbLhGh8+SBcjWJw477/sFGvAtYh3VUyds=",
  "js/kept.js": "sha256-azVWARaneEumd5lDQ4bEpvADJ0J1UabIc+OfwKRsjvE=",
  "js/local.js": "sha256-JKsU5m7olJp7ZqbIQ81AFd7GqiAECsMeiRz68WaiDQI=",
  "js/mac.js": "sha256-+KfEnLbpFAQ9kug8t0Qk++xqaHEwvg8T9+Oe8QrGP0I=",
  "js/mytests.js": "sha256-yHSFNi0uvpGqD5kcm8dLJjEgHOrwnL+TZKQ0Q6l+OQ0=",
  "js/ocr-worker.js": "sha256-TV/wdNmW/TgI1bdVZ1mnTzaknnVxJ4/0pu3wed7LHs8=",
  "js/onedrive.js": "sha256-IZY2P3cYQ2ADWHWu/SmjkZ/5aYym1e3hwgG+YQBDBwo=",
  "js/onenote.js": "sha256-Neb6eGGi1Nw9EwG7EshD4w5gdqMk2Kc0LO2oTFLBQUk=",
  "js/pages.js": "sha256-Gx4wQbvAfI1uEBsc0BQQTvI7Rz5Pr5CGPiAMP9d5NG8=",
  "js/passkey.js": "sha256-KewEPY1ygBZkeDW0MMrRHmSZ/VgUQIiX+VUfJf5HD2I=",
  "js/reading.js": "sha256-Rdyu9rENFee9T0AcGcjUfro/0mKrxE8troOT5VdhGro=",
  "js/records.js": "sha256-JK7xVrvQ6Q+tnjvyDLVMQK75aWCNZp1VbwtseWOCZTw=",
  "js/scanning.js": "sha256-YpOYov3/yLHsIfULzR7T5B2P8ys3azrSNIaYLpxE/dU=",
  "js/screens/draft.js": "sha256-xPZ4Jnav7b5Zq8mIzxdCEY3HoNpr1lgjbmjyEwKZiNs=",
  "js/screens/edit.js": "sha256-t2yDFwrGSl9TTY/AoiiXQhJTf6L9LFxpXkOTp6puTi8=",
  "js/screens/entry.js": "sha256-+iRWGkS78iJmytOBORMr/LQyvXqZJmF2Mvhn3EyZs4Y=",
  "js/screens/export.js": "sha256-+VWdsoO9WAuNG/litUXPMmS5AoD46DYNmzCjJq4AZ/I=",
  "js/screens/eyes.js": "sha256-AEzk/KHoBpuhvyBMrzEk/s0Pzk+igT24wInPrKeWjrI=",
  "js/screens/frame.js": "sha256-3RCHmuwKJCpVsPc8SZfDIsJL7O1mhq8mRxwg2PpwAbI=",
  "js/screens/health.js": "sha256-kOtZmFZDDOzdviO9HBwv4T/FodeT6z5PiAkQ24+SDv0=",
  "js/screens/import.js": "sha256-4AYuVuIzkcPZ0/xF8sBNr8FJm16oJ+ySiK5ZCVL924c=",
  "js/screens/mytests.js": "sha256-Z2tthOnYusJWJdN0Rka97zCQoKuVxwk7caGi5MeteC8=",
  "js/screens/original.js": "sha256-xpXW/i6bgmvVZc5001gYyx6HrjQpxjcGoL+D8fVAN+A=",
  "js/screens/overview.js": "sha256-oSPRaCyuChEMjnR4QOVcW/aowgkdEz3juHhqUr30PYY=",
  "js/screens/read.js": "sha256-lmtlwbl+G0LDJroLApf9aUeuRDtqECj44+IwYBmtQWg=",
  "js/screens/review.js": "sha256-mSNinwcN2qsAyOkg+Wo3rAU21L/3IdNu9p3UTHKoac4=",
  "js/screens/rows.js": "sha256-J6ILJAJsCJul1leoNius+q7jqdoyuka1apWlnmh1fls=",
  "js/screens/tags.js": "sha256-DpXW/D8Usk0+iXwOZ/tUxIYqNWzvhjgKMOk/ziT3+5c=",
  "js/screens/tests.js": "sha256-odJfKpBoEs50CAcmUv/pCw/P3QaB7/PwpbLuIqLlL9A=",
  "js/screens/texts.js": "sha256-a87v3hVLuDTfW5Ym6E826syPdiFCYj11o4d6GEDjAko=",
  "js/screens/tidy.js": "sha256-wivBiApmrKNCS4k7SFnDU1/xlY56bxwbV7DriHB2Z/k=",
  "js/screens/timeline.js": "sha256-pDm9B2aKcq7Rc7tkxxri9UDYi2n9swLmffbStQcZnzE=",
  "js/secrets.js": "sha256-WSPdq1PoytRMR8yZ4XPyh0jPYRlXqUA+V+F7Ej/ze0w=",
  "js/session.js": "sha256-PvTXX3aEKRv5PrvbANnNT2TrSvOGBDcFtlQxP78XXVE=",
  "js/suggest.js": "sha256-73F4PQ36Q784ZgglxLPSH8Qvlv4x7iT03Dun7JLc/UI=",
  "js/tidy.js": "sha256-u7U8FZTIHBwls4UrxNbzsPdi7MKcmxkIHg6FCvLEvrk=",
  "js/ui.js": "sha256-f8Fd48nSvsFQlcTdBF9bzguBFnBdd8UGYpnb7TfS7Zk=",
  "js/values.js": "sha256-mhhCRNZxoGmUUPDyc9KuL77ZkVt8JZhjyZmkTy9ch7Y=",
  "js/vault.js": "sha256-6bGvAhOG+9vGZFbFwAWF5g9mwUuh9wZMA3DQxVfPWAE=",
  "js/viewer.js": "sha256-m3TQecGARYZEqQWICcl2rQpOz8z7VRWsQic64o/gwFI=",
  "js/views.js": "sha256-JdWQsk36+L83R8oxy1iDQ6ruL++tr03UHoR1T8hXae8=",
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
