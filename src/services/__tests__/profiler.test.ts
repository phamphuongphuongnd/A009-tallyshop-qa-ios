/* B-20 profiler tool: flag file at launch, deep-link start / stop, auto dump, log lines. */
import { handleProfileLink, PROFILER_TOOL, startProfiler, startProfilerIfFlagged, stopProfiler } from '../profiler';
import { setStartupSink } from '../startupTrace';

jest.mock('../../../modules/tallyshop-profiler', () => ({
  TallyshopProfiler: {
    takeStartupFlag: jest.fn(() => 0),
    start: jest.fn(() => 'ok'),
    stop: jest.fn((label: string) => `/sdcard/Android/data/com.mandaglobalvn.tallyshop/files/profiles/${label}-1.json`),
    isRunning: jest.fn(() => false),
  },
}));


type MockFn = jest.Mock<unknown, unknown[]>;
const mockNative = jest.requireMock('../../../modules/tallyshop-profiler').TallyshopProfiler as Record<
  'takeStartupFlag' | 'start' | 'stop' | 'isRunning',
  MockFn
>;

describe('profiler tool', () => {
  const lines: string[] = [];
  beforeEach(() => {
    jest.useFakeTimers();
    lines.length = 0;
    setStartupSink((l) => lines.push(l));
    Object.values(mockNative).forEach((f) => f.mockClear());
  });
  afterEach(() => {
    setStartupSink(null);
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('is on until B-20 is done', () => {
    expect(PROFILER_TOOL).toBe(true);
  });

  it('does nothing at launch without the flag file', () => {
    mockNative.takeStartupFlag.mockReturnValueOnce(0);
    startProfilerIfFlagged();
    expect(mockNative.start).not.toHaveBeenCalled();
  });

  it('flagged cold start: starts at launch and dumps after the flag seconds', () => {
    mockNative.takeStartupFlag.mockReturnValueOnce(12);
    startProfilerIfFlagged();
    expect(mockNative.start).toHaveBeenCalledTimes(1);
    expect(lines[0]).toMatch(/^\[tallyshop-perf\] profile start label=startup seconds=12 status=ok epoch=\d+$/);
    jest.advanceTimersByTime(11999);
    expect(mockNative.stop).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(mockNative.stop).toHaveBeenCalledWith('startup');
    expect(lines[1]).toContain('profile dump label=startup file=/sdcard/Android/data/com.mandaglobalvn.tallyshop/files/profiles/startup-1.json');
  });

  it('deep links: ?start=<label> then ?stop=<label>; a manual stop cancels the timer', () => {
    expect(handleProfileLink({ start: 'listings', seconds: '30' })).toBe('ok');
    expect(mockNative.start).toHaveBeenCalledTimes(1);
    expect(handleProfileLink({ stop: 'listings' })).toContain('/profiles/listings-1.json');
    jest.advanceTimersByTime(60000);
    expect(mockNative.stop).toHaveBeenCalledTimes(1);
  });

  it('bare ?start / ?stop use the label "manual"; nothing else is an error', () => {
    handleProfileLink({ start: '' });
    expect(lines[0]).toContain('label=manual');
    stopProfiler('');
    expect(handleProfileLink({})).toMatch(/^error/);
    expect(startProfiler('x', 0)).toBe('ok');
  });
});
