/**
 * 1A: store-facing config of product.md §11 / APP.md on app.json — name without "Etsy", bundle id, offline,
 * Android Auto Backup off, no storage / media / location / billing permission.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.join(__dirname, '../..');
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo;
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

describe('app.json', () => {
  it('names the app Tallyshop (no "Etsy"), bundle com.mandaglobalvn.tallyshop, scheme tallyshop', () => {
    expect(app.name).toBe('Tallyshop');
    expect(app.name).not.toMatch(/etsy/i);
    expect(app.ios.bundleIdentifier).toBe('com.mandaglobalvn.tallyshop');
    expect(app.android.package).toBe('com.mandaglobalvn.tallyshop');
    expect(app.scheme).toBe('tallyshop');
    expect(app.userInterfaceStyle).toBe('automatic');
    expect(app.experiments).toEqual({ typedRoutes: true, reactCompiler: true });
  });

  it('Android: Auto Backup off (backups are the encrypted file the app writes)', () => {
    expect(app.android.allowBackup).toBe(false);
  });

  it('asks for no storage, media, location, contacts, exact alarm or billing permission', () => {
    const blocked: string[] = app.android.blockedPermissions;
    for (const p of [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.READ_CONTACTS',
      'android.permission.RECORD_AUDIO',
      'android.permission.SCHEDULE_EXACT_ALARM',
      'com.android.vending.BILLING',
    ]) {
      expect(blocked).toContain(p);
    }
  });

  it('wires the release plugins', () => {
    expect(app.plugins).toEqual(expect.arrayContaining(['./plugins/withReleasePermissions', './plugins/withProguardRules']));
  });

  it('has no network, analytics, ads, purchase or crash-report library', () => {
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(deps.filter((d) => /axios|firebase|sentry|analytics|admob|bugsnag|crashlytics|purchases|iap/i.test(d))).toEqual([]);
  });
});
