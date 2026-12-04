import { shareLocalFile, type SharePorts } from '../shareFile';

const OPTS = { mimeType: 'text/csv', uti: 'public.comma-separated-values-text', dialogTitle: 'Share report' };

function ports(over: Partial<SharePorts> = {}) {
  const calls: string[] = [];
  const p: SharePorts = {
    isIos: true,
    iosShare: async (uri, title) => void calls.push(`ios ${uri} ${title}`),
    available: async () => true,
    expoShare: async (uri, o) => void calls.push(`expo ${uri} ${o.mimeType} ${o.uti}`),
    settle: async (isIos) => void calls.push(`settle ${isIos}`),
    pause: async (ms) => void calls.push(`pause ${ms}`),
    ...over,
  };
  return { p, calls };
}

describe('share sheet (B-111)', () => {
  it('iOS with our share sheet: it is used (not expo-sharing), then a beat before anything else opens', async () => {
    const { p, calls } = ports();
    expect(await shareLocalFile(p, 'file:///x.csv', OPTS)).toBe(true);
    expect(calls).toEqual(['ios file:///x.csv Share report', 'settle true']);
  });

  it('iPad: the popover tapped away — only the native promise settling (a late resolve) lets the caller go on, and it does', async () => {
    let tapAway!: () => void;
    const closed = new Promise<void>((r) => (tapAway = r));
    const { p, calls } = ports({ iosShare: () => closed });
    let done = false;
    const run = shareLocalFile(p, 'file:///x.csv', OPTS).then((r) => ((done = true), r));
    await Promise.resolve();
    expect(done).toBe(false);
    tapAway();
    expect(await run).toBe(true);
    expect(calls).toEqual(['settle true']);
  });

  it('iOS build without the new native function: expo-sharing with the type, then the beat', async () => {
    const { p, calls } = ports({ iosShare: undefined });
    expect(await shareLocalFile(p, 'file:///x.csv', OPTS)).toBe(true);
    expect(calls).toEqual(['expo file:///x.csv text/csv public.comma-separated-values-text', 'settle true']);
  });

  it('Android: expo-sharing, no beat', async () => {
    const { p, calls } = ports({ isIos: false, iosShare: undefined });
    expect(await shareLocalFile(p, 'file:///x.csv', OPTS)).toBe(true);
    expect(calls).toEqual(['expo file:///x.csv text/csv public.comma-separated-values-text', 'settle false']);
  });

  it('a device with no share sheet: false, nothing shown', async () => {
    const { p, calls } = ports({ isIos: false, iosShare: undefined, available: async () => false });
    expect(await shareLocalFile(p, 'file:///x.csv', OPTS)).toBe(false);
    expect(calls).toEqual([]);
  });

  it('B-112: our sheet could never be shown (iPhone) — after the retries, expo-sharing instead of waiting for ever', async () => {
    const { p, calls } = ports({ iosShare: async () => Promise.reject(new Error('ERR_SHARE_NOT_PRESENTED')) });
    expect(await shareLocalFile(p, 'file:///x.csv', OPTS)).toBe(true);
    expect(calls).toEqual(['pause 1200', 'pause 2500', 'expo file:///x.csv text/csv public.comma-separated-values-text', 'settle true']);
  });

  it('B-116: the first present is dropped (web view still leaving) — our sheet is tried again and expo-sharing is not used', async () => {
    let n = 0;
    const { p, calls } = ports({
      iosShare: async (uri, title) => {
        calls.push(`ios ${++n} ${uri} ${title}`);
        if (n === 1) throw new Error('ERR_SHARE_NOT_PRESENTED');
      },
    });
    expect(await shareLocalFile(p, 'file:///x.pdf', OPTS)).toBe(true);
    expect(calls).toEqual(['ios 1 file:///x.pdf Share report', 'pause 1200', 'ios 2 file:///x.pdf Share report', 'settle true']);
  });

  it('an error from expo-sharing reaches the caller', async () => {
    const { p } = ports({ isIos: false, iosShare: undefined, expoShare: async () => Promise.reject(new Error('share failed')) });
    await expect(shareLocalFile(p, 'file:///x.csv', OPTS)).rejects.toThrow('share failed');
  });
});
