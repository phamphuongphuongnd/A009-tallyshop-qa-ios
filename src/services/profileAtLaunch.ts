/**
 * TEMPORARY (B-20): imported by index.ts right after the startup trace, before the router and every screen module, so a
 * flagged cold start is sampled from bundle load (docs/PROFILING.md).
 */
import { startProfilerIfFlagged } from './profiler';

startProfilerIfFlagged();
