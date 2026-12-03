/**
 * Cold start guards (2026-12-03): splash hides once, and no app code pulls the heavy package indexes back onto the
 * startup path (the lucide entry is rewritten per icon by babel/lucidePerIcon.js; the Inter index registers 18 fonts).
 */
import fs from 'fs';
import path from 'path';
import * as SplashScreen from 'expo-splash-screen';

import { hideSplash, resetSplashForTests } from '../splash';

jest.mock('expo-splash-screen', () => ({ hideAsync: jest.fn(() => Promise.resolve()), preventAutoHideAsync: jest.fn() }));

const ROOT = path.join(__dirname, '../../..');

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sourceFiles(rel);
    return /\.(ts|tsx)$/.test(e.name) ? [rel] : [];
  });
}

describe('splash', () => {
  it('hides once, however often the first frame reports', () => {
    resetSplashForTests();
    hideSplash();
    hideSplash();
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  });
});

describe('startup imports', () => {
  const files = [...sourceFiles('app'), ...sourceFiles('src')];

  it('never imports the @expo-google-fonts/inter index (one file per weight instead)', () => {
    const bad = files.filter((f) => /from '@expo-google-fonts\/inter'/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
    expect(bad).toEqual([]);
  });

  it('babel config keeps the per-icon lucide rewrite and the production console strip', () => {
    const babel = fs.readFileSync(path.join(ROOT, 'babel.config.js'), 'utf8');
    expect(babel).toContain('./babel/lucidePerIcon');
    expect(babel).toContain('./babel/stripConsole');
  });

  it('metro keeps inline requires and the project-local cache', () => {
    const metro = fs.readFileSync(path.join(ROOT, 'metro.config.js'), 'utf8');
    expect(metro).toContain('inlineRequires: true');
    expect(metro).toContain('.metro-cache');
  });
});
