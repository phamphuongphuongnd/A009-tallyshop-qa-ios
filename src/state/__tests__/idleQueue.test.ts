import { AppState } from 'react-native';

import { GAP_MS, HOLD_FALLBACK_MS, QUIET_MS, cancelIdleTasks, releaseIdleQueue, idleQueueState, notifyInteraction, replaceIdleTasks, resetIdleQueue } from '../idleQueue';

// The module subscribes to AppState once at import; grab its listener to simulate background / foreground.
const appStateListener = (AppState.addEventListener as jest.Mock).mock.calls.find((c) => c[0] === 'change')?.[1] as (s: string) => void;

describe('idle queue (perf round 3b)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetIdleQueue();
  });
  afterEach(() => jest.useRealTimers());

  it('runs by priority, then queue order, one task per macrotask after the delay', () => {
    const ran: string[] = [];
    replaceIdleTasks('a', [{ priority: 2, run: () => ran.push('a1') }, { priority: 1, run: () => ran.push('a2') }], 100);
    replaceIdleTasks('b', [{ priority: 1, run: () => ran.push('b1') }], 100);
    jest.advanceTimersByTime(99);
    expect(ran).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(ran).toEqual(['a2']);
    jest.advanceTimersByTime(GAP_MS);
    expect(ran).toEqual(['a2', 'b1']);
    jest.advanceTimersByTime(GAP_MS);
    expect(ran).toEqual(['a2', 'b1', 'a1']);
    expect(idleQueueState().length).toBe(0);
  });

  it('a touch pauses it; it resumes after QUIET_MS without touches', () => {
    const ran: number[] = [];
    replaceIdleTasks('a', [1, 2, 3].map((n) => ({ priority: 1, run: () => ran.push(n) })), 0);
    jest.advanceTimersByTime(0);
    expect(ran).toEqual([1]);
    notifyInteraction();
    jest.advanceTimersByTime(QUIET_MS - 10);
    notifyInteraction(); // still scrolling
    jest.advanceTimersByTime(QUIET_MS - 10);
    expect(ran).toEqual([1]);
    jest.advanceTimersByTime(20);
    expect(ran).toEqual([1, 2]);
    jest.advanceTimersByTime(GAP_MS);
    expect(ran).toEqual([1, 2, 3]);
  });

  it('re-queueing an owner drops its old tasks; cancel drops them all', () => {
    const ran: string[] = [];
    replaceIdleTasks('views', [{ priority: 1, run: () => ran.push('old') }], 50);
    replaceIdleTasks('views', [{ priority: 1, run: () => ran.push('new') }], 50);
    replaceIdleTasks('other', [{ priority: 1, run: () => ran.push('other') }], 50);
    cancelIdleTasks('other');
    jest.advanceTimersByTime(500);
    expect(ran).toEqual(['new']);
  });

  it('never runs in the background; resumes QUIET_MS after coming back', () => {
    expect(appStateListener).toBeDefined();
    const ran: number[] = [];
    replaceIdleTasks('a', [{ priority: 1, run: () => ran.push(1) }], 10);
    appStateListener('background');
    jest.advanceTimersByTime(5000);
    expect(ran).toEqual([]);
    appStateListener('active');
    jest.advanceTimersByTime(QUIET_MS - 1);
    expect(ran).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(ran).toEqual([1]);
  });
});

describe('B-35: held until the first numbers are on screen', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('nothing runs before releaseIdleQueue(); then the queue runs as usual', () => {
    resetIdleQueue({ held: true });
    const ran: number[] = [];
    replaceIdleTasks('a', [{ priority: 1, run: () => ran.push(1) }], 0);
    jest.advanceTimersByTime(HOLD_FALLBACK_MS - 1);
    expect(ran).toEqual([]);
    releaseIdleQueue();
    jest.advanceTimersByTime(GAP_MS);
    expect(ran).toEqual([1]);
  });

  it('starts anyway HOLD_FALLBACK_MS after the first task (an app start on another screen)', () => {
    resetIdleQueue({ held: true });
    const ran: number[] = [];
    replaceIdleTasks('a', [{ priority: 1, run: () => ran.push(1) }], 0);
    jest.advanceTimersByTime(HOLD_FALLBACK_MS + GAP_MS);
    expect(ran).toEqual([1]);
  });
});
