/**
 * 1D: app icon / adaptive icon / splash in app.json come from design/tallyshop/logo and match the tokens
 * (splash = `bg` light / dark, adaptive background = `shop-moss`), and tablets may rotate (withTabletRotation).
 */
import fs from 'fs';
import path from 'path';

import { palettes } from '../tokens';

const ROOT = path.join(__dirname, '../../..');
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo;
const same = (a: string, b: string) => fs.readFileSync(path.join(ROOT, a)).equals(fs.readFileSync(path.join(ROOT, b)));

describe('icons and splash', () => {
  it('uses the mockup logo files', () => {
    expect(app.icon).toBe('./assets/icon.png');
    expect(same('assets/icon.png', 'design/tallyshop/logo/app-icon.png')).toBe(true);
    expect(app.android.adaptiveIcon.foregroundImage).toBe('./assets/adaptive-icon.png');
    expect(same('assets/adaptive-icon.png', 'design/tallyshop/logo/adaptive-icon-foreground.png')).toBe(true);
    expect(same('assets/splash-icon.png', 'design/tallyshop/logo/splash-icon.png')).toBe(true);
  });

  it('colours match the tokens', () => {
    expect(app.android.adaptiveIcon.backgroundColor.toLowerCase()).toBe(palettes.light.shopMoss);
    const splash = app.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'expo-splash-screen')[1];
    expect(splash.image).toBe('./assets/splash-icon.png');
    expect(splash.backgroundColor.toLowerCase()).toBe(palettes.light.bg);
    expect(splash.dark.backgroundColor.toLowerCase()).toBe(palettes.dark.bg);
  });

  it('phones stay portrait, tablets rotate', () => {
    expect(app.orientation).toBe('portrait');
    expect(app.plugins).toContain('./plugins/withTabletRotation');
  });
});
