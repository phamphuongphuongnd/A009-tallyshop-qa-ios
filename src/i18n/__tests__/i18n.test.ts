import fs from 'fs';
import path from 'path';

import i18n, { t } from '..';
import { namespaces, resources } from '../resources';

describe('i18n (English)', () => {
  it('is ready synchronously with every namespace', () => {
    expect(i18n.isInitialized).toBe(true);
    expect(i18n.language).toBe('en');
    for (const ns of namespaces) expect(i18n.hasResourceBundle('en', ns)).toBe(true);
    expect(Object.keys(resources.en).sort()).toEqual([...namespaces].sort());
  });

  it('has one JSON file per namespace and nothing else', () => {
    const files = fs.readdirSync(path.join(__dirname, '../en')).map((f) => f.replace(/\.json$/, ''));
    expect(files.sort()).toEqual([...namespaces].sort());
  });

  it('reads the default namespace and prefixed keys', () => {
    expect(t('tabs.overview')).toBe('Overview');
    expect(t('common:actions.save')).toBe('Save');
    expect(t('orders:s14b.title')).toBe('Import preview');
    expect(t('profit:s15.title')).toBe('Ads');
  });

  it('never uses "Etsy" in the app name (APP.md: Etsy trademark rules)', () => {
    expect(t('appName')).not.toMatch(/etsy/i);
    expect(t('notAffiliated')).toBe('Not affiliated with Etsy, Inc.');
  });
});
