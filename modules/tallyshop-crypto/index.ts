import { requireOptionalNativeModule } from 'expo';

export interface TallyshopCryptoNative {
  /**
   * PBKDF2-HMAC-SHA256 off the JS thread. Bytes travel as lowercase hex (password = the UTF-8 bytes JS already
   * normalised, so both platforms hash exactly the same bytes). Resolves the derived key as hex.
   */
  pbkdf2Sha256(passwordHex: string, saltHex: string, iterations: number, keyLength: number): Promise<string>;
  /** B-17 trace (Android): which PBKDF2 this process picked ("use=fast|loop …" with its 8k-round timings). */
  pbkdf2Info?(): Promise<string>;
  /**
   * B-17: AES-256-GCM open (`data` = ciphertext ‖ 16-byte tag; rejects on a bad tag) and raw DEFLATE inflate to exactly
   * `size` bytes, in platform code. Missing in builds made before B-17 — src/backup/bulkCrypto.ts checks and falls back.
   */
  aesGcmDecrypt?(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  inflateRaw?(data: Uint8Array, size: number): Promise<Uint8Array>;
  /** Making a backup: AES-256-GCM seal (ciphertext ‖ tag), raw DEFLATE, zip CRC-32 (unsigned), SHA-256. */
  aesGcmEncrypt?(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  deflateRaw?(data: Uint8Array, level: number): Promise<Uint8Array>;
  crc32?(data: Uint8Array): Promise<number>;
  sha256?(data: Uint8Array): Promise<Uint8Array>;
}

/** null in Jest, on web and in a build made before this module existed — the JS PBKDF2 is used then. */
export const TallyshopCrypto = requireOptionalNativeModule<TallyshopCryptoNative>('TallyshopCrypto');
