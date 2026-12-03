/* B-35: deferred startup work runs after the first numbers (or the fallback), never before. */
import { isStartupDone, resetAfterStartupForTests, runAfterStartup, startupDone, STARTUP_FALLBACK_MS } from '../afterStartup';
import { markStartup, resetStartupTrace } from '../startupTrace';

describe('runAfterStartup', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetAfterStartupForTests();
    resetStartupTrace();
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('waits for the numbers, then runs with its delay', () => {
    const a = jest.fn();
    const b = jest.fn();
    runAfterStartup(a);
    runAfterStartup(b, 3000);
    jest.advanceTimersByTime(STARTUP_FALLBACK_MS - 1000);
    expect(a).not.toHaveBeenCalled();
    markStartup('numbers');
    expect(isStartupDone()).toBe(true);
    jest.advanceTimersByTime(0);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
    jest.advanceTimersByTime(3000);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('runs at once (+ delay) once the start is over; cancel works before it runs', () => {
    startupDone();
    const a = jest.fn();
    const cancel = runAfterStartup(a, 100);
    cancel();
    jest.advanceTimersByTime(200);
    expect(a).not.toHaveBeenCalled();
    const b = jest.fn();
    runAfterStartup(b);
    jest.advanceTimersByTime(0);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('a cancelled waiting task never runs', () => {
    const a = jest.fn();
    const cancel = runAfterStartup(a);
    cancel();
    startupDone();
    jest.advanceTimersByTime(10);
    expect(a).not.toHaveBeenCalled();
  });
});
