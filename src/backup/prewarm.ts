/**
 * Runs the one-time native self-checks (KDF, open, write: ~0.1 s on the emulator) while the app is idle after start,
 * so the first "Open backup" / "Back up now" / PIN unlock doesn't wait for them (B-17). Safe to call more than once.
 * Light on purpose: SystemGates imports it on the startup path.
 */
import { TallyshopCrypto } from '../../modules/tallyshop-crypto';
import { bulkCrypto } from './bulkCrypto';
import { activePbkdf2 } from './kdf';
import { lastPath } from './trace';

/**
 * The self-checks as separate steps (B-35 / cold start, 1A): loading the JS AES-GCM / deflate that the checks compare the
 * native code against costs ~140 ms on the A13 by itself (noble's AES tables are built when the module loads), and the
 * checks ~100 ms more — as ONE task that is a visible stall. SystemGates runs the steps one by one on the idle queue
 * (paused on touch), long after the first numbers. Order: KDF, bulk read half, bulk write half.
 */
export function prewarmBackupCryptoSteps(): (() => void)[] {
  return [
    () => {
      const kdf = activePbkdf2();
      void kdf.usesNative?.().then(async (ok) => {
        const tc = TallyshopCrypto;
        if (ok && tc?.pbkdf2Info) lastPath.kdfImpl = (await tc.pbkdf2Info().catch(() => null))?.replace(/ /g, ',') ?? null;
      });
    },
    () => void bulkCrypto().usesNative?.(),
    () => void bulkCrypto().writesNative?.(),
  ];
}

export function prewarmBackupCrypto(): void {
  for (const step of prewarmBackupCryptoSteps()) step();
}
