// Regenerates vectors.json from invented inputs. Run only if the format deliberately changes.
import { writeFileSync } from "node:fs";
import { passwordKey, secretKey, wrapMaster, seal, passkeyKey, recoveryKey, previousKey, keyId } from "../js/crypto.js";
const hex = (b) => Buffer.from(b).toString("hex");
const seq = (n, from) => Uint8Array.from({ length: n }, (_, i) => (from + i) & 255);
const salt = seq(16, 1), secret = seq(32, 40), master = seq(32, 100), key = seq(32, 200);
const text = "perche\u0300 \ufb01ne \u2460", info = "invented/info", bytes = new TextEncoder().encode("Emoglobina 14,2 g/dL (invented)");
const v = {
  password: { text, salt: hex(salt), iterations: 600000, key: hex(await passwordKey(text, salt)) },
  secret: { secret: hex(secret), salt: hex(salt), info, key: hex(await secretKey(secret, salt, info)) },
  passkey: { secret: hex(secret), info: "hr/v1/passkey", key: hex(await passkeyKey(secret)) },
  recovery: { secret: hex(salt), info: "hr/v1/recovery", key: hex(await recoveryKey(salt)) },
  previous: { secret: hex(master), info: "hr/v1/previous", key: hex(await previousKey(master)) },
  wrap: { master: hex(master), key: hex(key), label: "password", data: hex(await wrapMaster(master, key, "password")) },
  seal: { master: hex(master), type: "files", id: "abc-123", keyId: await keyId(master), bytes: hex(bytes), data: hex(await seal(master, "files", "abc-123", bytes)) },
};
writeFileSync(new URL("vectors.json", import.meta.url), JSON.stringify(v, null, 2) + "\n");
