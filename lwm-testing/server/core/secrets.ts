import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const KEY_BYTES = 32;

/** Loads the key from SECRETS_KEY (base64, 32 bytes) or from a private file in the data folder, made once. */
function loadKey(dataDir: string, fromEnvironment: string | undefined): Buffer {
  if (fromEnvironment) {
    const key = Buffer.from(fromEnvironment, "base64");
    if (key.length !== KEY_BYTES) {
      throw new Error("SECRETS_KEY must be 32 bytes, base64 encoded.");
    }
    return key;
  }
  const file = join(dataDir, "secrets.key");
  if (existsSync(file)) {
    return Buffer.from(readFileSync(file, "utf8").trim(), "base64");
  }
  mkdirSync(dirname(file), { recursive: true });
  const key = randomBytes(KEY_BYTES);
  writeFileSync(file, key.toString("base64"), { mode: 0o600 });
  chmodSync(file, 0o600);
  return key;
}

/** Encrypts the values kept at rest (a module's login password). AES-256-GCM: `iv.tag.data`, base64. */
export class Secrets {
  private readonly key: Buffer;

  constructor(dataDir: string, fromEnvironment: string | undefined) {
    this.key = loadKey(dataDir, fromEnvironment);
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64")).join(".");
  }

  decrypt(stored: string): string {
    const [iv, tag, data] = stored.split(".").map((part) => Buffer.from(part, "base64"));
    const decipher = createDecipheriv("aes-256-gcm", this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  }
}
