import fs from 'fs';
import path from 'path';

/**
 * `Platform.OS` / `Platform.select` are getters: called while rendering, `get Platform` cost ~22 ms self time in the
 * Hermes profile of S-07 on the A13. The UI kit reads the platform once, in `platform.ts` (IS_IOS / IS_ANDROID).
 */
const UI = path.resolve(__dirname, '..');
const files = fs.readdirSync(UI).filter((f) => /\.tsx?$/.test(f) && f !== 'platform.ts');

it('no Platform.OS / Platform.select / Platform.Version outside src/ui/platform.ts', () => {
  const offenders = files.filter((f) => /Platform\.(OS|select|Version)\b/.test(fs.readFileSync(path.join(UI, f), 'utf8')));
  expect(offenders).toEqual([]);
});
