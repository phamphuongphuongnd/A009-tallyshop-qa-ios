/**
 * Runs the one-time native self-checks (KDF, open, write: ~0.1 s on the emulator) while the app is idle after start,
 * so the first "Open backup" / "Back up now" / PIN unlock doesn't wait for them (B-17). Safe to call more than once.
 * Light on purpose: SystemGates imports it on the startup path.
 */
import { TallyshopCrypto } from '../../modules/tallyshop-crypto';
import { bulkCrypto } from './bulkCrypto';
import { activePbkdf2 } from './kdf';
import { lastPath } from './trace';

export function prewarmBackupCrypto(): void {
  const kdf = activePbkdf2();
  void kdf.usesNative?.().then(async (ok) => {
    const tc = TallyshopCrypto;
    if (ok && tc?.pbkdf2Info) lastPath.kdfImpl = (await tc.pbkdf2Info().catch(() => null))?.replace(/ /g, ',') ?? null;
  });
  const bulk = bulkCrypto();
  void bulk.usesNative?.();
  void bulk.writesNative?.();
}
