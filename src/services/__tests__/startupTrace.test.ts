/* B-20 startup trace (temporary): one line per milestone, each name once, summary with every milestone. */
import { logStartupSummary, markStartup, resetStartupTrace, setStartupSink, STARTUP_TRACE } from '../startupTrace';

describe('startup trace', () => {
  it('logs each milestone once, in order, then a summary', () => {
    const lines: string[] = [];
    setStartupSink((l) => lines.push(l));
    resetStartupTrace();
    markStartup('layout');
    markStartup('commit');
    markStartup('layout');
    logStartupSummary();
    setStartupSink(null);
    expect(STARTUP_TRACE).toBe(true);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^\[tallyshop-perf\] startup layout t=\d+ dt=\d+ epoch=\d{13}$/);
    expect(lines[1]).toMatch(/^\[tallyshop-perf\] startup commit /);
    expect(lines[2]).toMatch(/^\[tallyshop-perf\] startup summary layout=\d+ commit=\d+/);
  });
});
