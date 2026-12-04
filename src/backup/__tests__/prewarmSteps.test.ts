/* Cold start (1A): the backup crypto self-checks are 3 separate steps, each doing only its own part. */
import { prewarmBackupCrypto, prewarmBackupCryptoSteps } from '../prewarm';

const mockUsesNativeKdf = jest.fn(() => Promise.resolve(false));
const mockUsesNativeBulk = jest.fn(() => Promise.resolve(false));
const mockWritesNativeBulk = jest.fn(() => Promise.resolve(false));

jest.mock('../kdf', () => ({ activePbkdf2: () => ({ usesNative: mockUsesNativeKdf }) }));
jest.mock('../bulkCrypto', () => ({
  bulkCrypto: () => ({ usesNative: mockUsesNativeBulk, writesNative: mockWritesNativeBulk }),
}));

describe('prewarm steps', () => {
  beforeEach(() => jest.clearAllMocks());

  it('are three: KDF, bulk read half, bulk write half — nothing runs when they are only listed', () => {
    const steps = prewarmBackupCryptoSteps();
    expect(steps).toHaveLength(3);
    expect(mockUsesNativeKdf).not.toHaveBeenCalled();
    expect(mockUsesNativeBulk).not.toHaveBeenCalled();
    expect(mockWritesNativeBulk).not.toHaveBeenCalled();
  });

  it('each step only does its own check', () => {
    const [kdf, bulkRead, bulkWrite] = prewarmBackupCryptoSteps();
    kdf();
    expect(mockUsesNativeKdf).toHaveBeenCalledTimes(1);
    expect(mockUsesNativeBulk).not.toHaveBeenCalled();
    bulkRead();
    expect(mockUsesNativeBulk).toHaveBeenCalledTimes(1);
    expect(mockWritesNativeBulk).not.toHaveBeenCalled();
    bulkWrite();
    expect(mockWritesNativeBulk).toHaveBeenCalledTimes(1);
  });

  it('prewarmBackupCrypto() still runs all of them', () => {
    prewarmBackupCrypto();
    expect(mockUsesNativeKdf).toHaveBeenCalledTimes(1);
    expect(mockUsesNativeBulk).toHaveBeenCalledTimes(1);
    expect(mockWritesNativeBulk).toHaveBeenCalledTimes(1);
  });
});
