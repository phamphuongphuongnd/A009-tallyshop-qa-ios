import { requireOptionalNativeModule } from 'expo';

export interface TallyshopProfilerNative {
  /** Seconds to profile this cold start (flag file in the external files dir), 0 = no flag. Deletes the flag. */
  takeStartupFlag(): number;
  /** "ok" | "already" | "error: …" */
  start(): string;
  /** Absolute path of the dumped Hermes trace, or "error: …". */
  stop(label: string): string;
  isRunning(): boolean;
}

/** Android only; null on iOS, in Jest and in a build made before this module existed. */
export const TallyshopProfiler = requireOptionalNativeModule<TallyshopProfilerNative>('TallyshopProfiler');
