/**
 * B-17: opening a 5k-order backup took ~7 s on the A13. Without a JIT (Hermes), AES-GCM over the 240 KB file and
 * inflating the 3.4 MB data.json in JS took ~0.55 s each even on a PC (node --jitless), several times that on the
 * phone. The native module (modules/tallyshop-crypto) does both in platform code (Android javax.crypto + zip.Inflater,
 * iOS CryptoKit + Compression) when this build has it AND it proves itself once per app run: it must decrypt a JS-made
 * vector, refuse a tampered one, and inflate a JS-deflated text byte for byte. Otherwise the JS code (always right) runs.
 * Same pattern as kdf.ts (B-101).
 */
import { gcm } from '@noble/ciphers/aes.js';
import { sha256 as jsSha256 } from '@noble/hashes/sha2.js';
import { deflateSync, inflateSync, strToU8 } from 'fflate';

import { TallyshopCrypto } from '../../modules/tallyshop-crypto';
import { lastPath, nowMs } from './trace';

export interface NativeBulkCrypto {
  /** AES-256-GCM open: `data` = ciphertext ‖ 16-byte tag. Rejects on a bad tag. */
  aesGcmDecrypt(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  /** Raw DEFLATE (RFC 1951, as in zip) → exactly `size` bytes. */
  inflateRaw(data: Uint8Array, size: number): Promise<Uint8Array>;
  /** Making a backup (builds after the restore speed-up only — optional): seal = ciphertext ‖ tag. */
  aesGcmEncrypt?(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  deflateRaw?(data: Uint8Array, level: number): Promise<Uint8Array>;
  /** zip CRC-32, unsigned. */
  crc32?(data: Uint8Array): Promise<number>;
  sha256?(data: Uint8Array): Promise<Uint8Array>;
}

export interface BulkCrypto {
  decrypt(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  inflate(data: Uint8Array, size: number): Promise<Uint8Array>;
  encrypt(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  deflate(data: Uint8Array, level: number): Promise<Uint8Array>;
  crc32(data: Uint8Array): Promise<number>;
  sha256(data: Uint8Array): Promise<Uint8Array>;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

/** zip CRC-32 in JS (fallback / reference). */
export function crc32Js(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export const jsBulkCrypto: BulkCrypto = {
  decrypt: async (key, nonce, aad, data) => {
    lastPath.aes = 'js';
    return gcm(key, nonce, aad).decrypt(data);
  },
  inflate: async (data, size) => {
    const out = inflateSync(data, { out: new Uint8Array(size) });
    if (out.length !== size) throw new Error('inflate size');
    return out;
  },
  encrypt: async (key, nonce, aad, data) => gcm(key, nonce, aad).encrypt(data),
  deflate: async (data, level) => deflateSync(data, { level: Math.max(0, Math.min(9, level)) as 6 }),
  crc32: async (data) => crc32Js(data),
  sha256: async (data) => jsSha256(data),
};

const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Fixed self-check inputs (any values work: the expected outputs come from the JS code itself). */
function vectors() {
  const key = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) & 255);
  const nonce = Uint8Array.from({ length: 12 }, (_, i) => (i * 11 + 5) & 255);
  const aad = strToU8('TLYBAK self-check header');
  const plain = strToU8(`{"orders":[${Array.from({ length: 40 }, (_, i) => `{"id":${i},"name":"Linen tote ü ${i % 7}"}`).join(',')}]}`);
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

/** The write half (aesGcmEncrypt / deflateRaw / crc32 / sha256) against the JS code; missing in older builds. */
async function nativeWriteMatches(native: NativeBulkCrypto): Promise<boolean> {
  try {
    const { aesGcmEncrypt, deflateRaw, crc32, sha256 } = native;
    if (!aesGcmEncrypt || !deflateRaw || !crc32 || !sha256) return false;
    const v = vectors();
    const sealed = await aesGcmEncrypt.call(native, v.key, v.nonce, v.aad, v.plain);
    if (!(sealed instanceof Uint8Array) || !equal(sealed, v.sealed)) return false;
    const deflated = await deflateRaw.call(native, v.plain, 6);
    if (!(deflated instanceof Uint8Array) || !equal(inflateSync(deflated), v.plain)) return false;
    if ((await crc32.call(native, v.plain)) !== crc32Js(v.plain)) return false;
    const h = await sha256.call(native, v.plain);
    return h instanceof Uint8Array && equal(h, jsSha256(v.plain));
  } catch {
    return false;
  }
}

/**
 * Native once it passed the self-check (first use), else JS. A native decrypt that rejects is a wrong key / damaged
 * file — that answer stands (JS would say the same); an inflate failure falls back to JS for that entry.
 */
export function makeBulkCrypto(
  native: NativeBulkCrypto | null | undefined,
): BulkCrypto & { usesNative: () => Promise<boolean>; writesNative: () => Promise<boolean> } {
  let checked: Promise<boolean> | null = null;
  const usesNative = () =>
    (checked ??= native
      ? (async () => {
          const t = nowMs();
          const ok = await nativeMatches(native);
          lastPath.bulkCheckMs = nowMs() - t;
          lastPath.bulkNativeOk = ok;
          return ok;
        })()
      : Promise.resolve(false));
  let writeChecked: Promise<boolean> | null = null;
  const writesNative = () =>
    (writeChecked ??= native
      ? (async () => {
          const t = nowMs();
          const ok = await nativeWriteMatches(native);
          lastPath.writeCheckMs = nowMs() - t;
          lastPath.writeNativeOk = ok;
          return ok;
        })()
      : Promise.resolve(false));
  /** Native write op once checked, else JS (a native call that throws falls back to JS for that call). */
  const write = async <T>(nativeCall: (n: NativeBulkCrypto) => Promise<T>, js: () => Promise<T>): Promise<T> => {
    if (native && (await writesNative())) {
      try {
        const r = await nativeCall(native);
        lastPath.write = 'native';
        return r;
      } catch {
        lastPath.write = 'native-failed-js';
        return js();
      }
    }
    lastPath.write = 'js';
    return js();
  };
  return {
    usesNative,
    writesNative,
    encrypt: (key, nonce, aad, data) => write((n) => n.aesGcmEncrypt!(key, nonce, aad, data), () => jsBulkCrypto.encrypt(key, nonce, aad, data)),
    deflate: (data, level) => write((n) => n.deflateRaw!(data, level), () => jsBulkCrypto.deflate(data, level)),
    crc32: (data) => write((n) => n.crc32!(data), () => jsBulkCrypto.crc32(data)),
    sha256: (data) => write((n) => n.sha256!(data), () => jsBulkCrypto.sha256(data)),
    async decrypt(key, nonce, aad, data) {
      if (native && (await usesNative())) {
        lastPath.aes = 'native';
        return native.aesGcmDecrypt(key, nonce, aad, data);
      }
      lastPath.aes = 'js';
      return jsBulkCrypto.decrypt(key, nonce, aad, data);
    },
    async inflate(data, size) {
      if (native && (await usesNative())) {
        try {
          const out = await native.inflateRaw(data, size);
          if (out.length === size) {
            lastPath.inflate = 'native';
            return out;
          }
        } catch {
          // fall through to JS
        }
        lastPath.inflate = 'native-failed-js';
      } else lastPath.inflate = 'js';
      return jsBulkCrypto.inflate(data, size);
    },
  };
}

type ActiveBulkCrypto = BulkCrypto & { usesNative?: () => Promise<boolean>; writesNative?: () => Promise<boolean> };

let current: ActiveBulkCrypto | null = null;

/** The phone's module functions (read half required; the write half only in builds after the backup speed-up). */
function nativeFromModule(): NativeBulkCrypto | null {
  const tc = TallyshopCrypto;
  if (!tc?.aesGcmDecrypt || !tc.inflateRaw) return null;
  return {
    aesGcmDecrypt: tc.aesGcmDecrypt.bind(tc),
    inflateRaw: tc.inflateRaw.bind(tc),
    aesGcmEncrypt: tc.aesGcmEncrypt?.bind(tc),
    deflateRaw: tc.deflateRaw?.bind(tc),
    crc32: tc.crc32?.bind(tc),
    sha256: tc.sha256?.bind(tc),
  };
}

/** Made on first use from the native module (Jest / web / old builds → JS), nothing at app start (cold start). */
export const bulkCrypto = (): ActiveBulkCrypto => (current ??= makeBulkCrypto(nativeFromModule()));

/** Tests: a given implementation. */
export function installBulkCrypto(impl: BulkCrypto): void {
  current = impl;
}

export function resetBulkCrypto(): void {
  current = jsBulkCrypto;
}
