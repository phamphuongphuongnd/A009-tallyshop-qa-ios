import { IOS_MODAL_SETTLE_MS, settleModals } from '../settle';

describe('B-110 / B-111 settleModals', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('iOS waits the beat between two modals, Android does not', async () => {
    let iosDone = false;
    void settleModals(true).then(() => (iosDone = true));
    await jest.advanceTimersByTimeAsync(IOS_MODAL_SETTLE_MS - 1);
    expect(iosDone).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(iosDone).toBe(true);
    let androidDone = false;
    void settleModals(false).then(() => (androidDone = true));
    await jest.advanceTimersByTimeAsync(0);
    expect(androidDone).toBe(true);
  });
});
