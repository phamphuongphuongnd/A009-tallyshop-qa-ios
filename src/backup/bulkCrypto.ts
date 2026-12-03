/**
 * B-17: opening a 5k-order backup took ~7 s on the A13. Without a JIT (Hermes), AES-GCM over the 240 KB file and
 * inflating the 3.4 MB data.json in JS took ~0.55 s each even on a PC (node --jitless), several times that on the
 * phone. The native module (modules/tallyshop-crypto) does both in platform code (Android javax.crypto + zip.Inflater,
 * iOS CryptoKit + Compression) when this build has it AND it proves itself once per app run: it must decrypt a JS-made
 * vector, refuse a tampered one, and inflate a JS-deflated text byte for byte. Otherwise the JS code (always right) runs.
 * Same pattern as kdf.ts (B-101).
 */
import { gcm } from '@noble/ciphers/aes.js';
import { deflateSync, inflateSync, strToU8 } from 'fflate';

export interface NativeBulkCrypto {
  /** AES-256-GCM open: `data` = ciphertext ‖ 16-byte tag. Rejects on a bad tag. */
  aesGcmDecrypt(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  /** Raw DEFLATE (RFC 1951, as in zip) → exactly `size` bytes. */
  inflateRaw(data: Uint8Array, size: number): Promise<Uint8Array>;
}

export interface BulkCrypto {
  decrypt(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  inflate(data: Uint8Array, size: number): Promise<Uint8Array>;
}

export const jsBulkCrypto: BulkCrypto = {
  decrypt: async (key, nonce, aad, data) => gcm(key, nonce, aad).decrypt(data),
  inflate: async (data, size) => {
    const out = inflateSync(data, { out: new Uint8Array(size) });
    if (out.length !== size) throw new Error('inflate size');
    return out;
  },
};

const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Fixed self-check inputs (any values work: the expected outputs come from the JS code itself). */
function vectors() {
  const key = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) & 255);
  const nonce = Uint8Array.from({ length: 12 }, (_, i) => (i * 11 + 5) & 255);
  const aad = strToU8('TLYBAK self-check header');
  const plain = strToU8(`{"orders":[${Array.from({ length: 200 }, (_, i) => `{"id":${i},"name":"Linen tote ü ${i % 7}"}`).join(',')}]}`);
  const sealed = gcm(key, nonce, aad).encrypt(plain);
  const tampered = sealed.slice();
  tampered[5] ^= 1;
  return { key, nonce, aad, plain, sealed, tampered, deflated: deflateSync(plain, { level: 6 }) };
}

async function nativeMatches(native: NativeBulkCrypto): Promise<boolean> {
  try {
    if (typeof native.aesGcmDecrypt !== 'function' || typeof native.inflateRaw !== 'function') return false;
    const v = vectors();
    const opened = await native.aesGcmDecrypt(v.key, v.nonce, v.aad, v.sealed);
    if (!(opened instanceof Uint8Array) || !equal(opened, v.plain)) return false;
    let refused = false;
    try {
      await native.aesGcmDecrypt(v.key, v.nonce, v.aad, v.tampered);
    } catch {
      refused = true;
    }
    if (!refused) return false;
    const inflated = await native.inflateRaw(v.deflated, v.plain.length);
    return inflated instanceof Uint8Array && equal(inflated, v.plain);
  } catch {
    return false;
  }
}

/**
 * Native once it passed the self-check (first use), else JS. A native decrypt that rejects is a wrong key / damaged
 * file — that answer stands (JS would say the same); an inflate failure falls back to JS for that entry.
 */
export function makeBulkCrypto(native: NativeBulkCrypto | null | undefined): BulkCrypto & { usesNative: () => Promise<boolean> } {
  let checked: Promise<boolean> | null = null;
  const usesNative = () => (checked ??= native ? nativeMatches(native) : Promise.resolve(false));
  return {
    usesNative,
    async decrypt(key, nonce, aad, data) {
      if (native && (await usesNative())) return native.aesGcmDecrypt(key, nonce, aad, data);
      return jsBulkCrypto.decrypt(key, nonce, aad, data);
    },
    async inflate(data, size) {
      if (native && (await usesNative())) {
        try {
          const out = await native.inflateRaw(data, size);
          if (out.length === size) return out;
        } catch {
          // fall through to JS
        }
      }
      return jsBulkCrypto.inflate(data, size);
    },
  };
}

let current: BulkCrypto = jsBulkCrypto;

/** The phone binds the native module at start (./index.ts); Jest keeps JS. */
export function installBulkCrypto(impl: BulkCrypto): void {
  current = impl;
}

export function resetBulkCrypto(): void {
  current = jsBulkCrypto;
}

export const bulkCrypto = (): BulkCrypto => current;
