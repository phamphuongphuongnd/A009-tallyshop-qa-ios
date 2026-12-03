/**
 * Cold start (1A analysis, 2E part): files on the startup path (root gates, lock gate, Overview's backup reminder) must
 * not import the heavy entry points again — each pulled tens of KB of modules into the first frame.
 */
import { readFileSync } from 'fs';
import path from 'path';

const ROOT = path.join(__dirname, '../../../..');
const STARTUP = [
  'src/features/onboarding/screens/SystemGates.tsx',
  'src/features/onboarding/screens/NotificationPrePrompt.tsx',
  'src/features/onboarding/index.ts',
  'src/features/settings/screens/LockGate.tsx',
  'src/lock/index.ts',
  'src/notifications/startup.ts',
  'src/backup/reminder.ts',
  'src/backup/prewarm.ts',
  'src/backup/backgroundTask.ts',
];
/** module → why it must stay off the startup path */
const HEAVY: Record<string, string> = {
  "'@/db'": 'barrel: export * of every repo (~70 KB) — import @/db/client, @/db/useLive, @/db/repos/… directly',
  "'@/backup'": 'backup index (actions, files, notifications) — use @/backup/reminder or @/backup/prewarm',
  "'@/backup/native'": 'document picker, sharing, file system',
  "'@/features/settings'": 'S-22 actions, expo-application, backup files',
  "'@/notifications'": 'reminder settings + re-exports — use @/notifications/startup or @/notifications/text',
};

const importsOf = (file: string) =>
  readFileSync(path.join(ROOT, file), 'utf8')
    .split('\n')
    .filter((l) => /^\s*(import|export)\b.*\bfrom\s+'/.test(l));

describe('startup path imports stay light', () => {
  for (const file of STARTUP) {
    it(file, () => {
      const bad = importsOf(file).flatMap((l) => Object.keys(HEAVY).filter((m) => l.includes(`from ${m}`)).map((m) => `${l.trim()}  ← ${HEAVY[m]}`));
      // backgroundTask runs the weekly backup itself (inside the task, not at load): the backup index is allowed there.
      const allowed = file.endsWith('backgroundTask.ts') ? bad.filter((b) => !b.includes("from './index'")) : bad;
      expect(allowed).toEqual([]);
    });
  }

  it('Overview imports the reminder hook, not the backup index', () => {
    expect(importsOf('src/features/overview/useOverview.ts').some((l) => l.includes("from '@/backup/reminder'"))).toBe(true);
  });

  it('the backup index builds nothing when it loads (actions and crypto are made on first use)', () => {
    const src = readFileSync(path.join(ROOT, 'src/backup/index.ts'), 'utf8');
    expect(src).not.toMatch(/^export const backupActions\s*=/m);
    expect(src).not.toMatch(/^install(Pbkdf2|BulkCrypto)\(/m);
  });
});
