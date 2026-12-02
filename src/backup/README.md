# src/backup — S-23 Backup & restore (2E, as A008)

- `format.ts` — envelope: header (magic "TLYBAK", version, PBKDF2-SHA256 cost, salt, nonce, key check, header checksum) +
  AES-256-GCM. Errors: `not_backup` · `newer_version` · `wrong_password` · `corrupt` · `no_password` · `no_space` · `folder_gone`.
  Wrong password and not-a-backup both show "Wrong password or not a Tallyshop backup.".
- `kdf.ts` — PBKDF2: native `modules/tallyshop-crypto` once it reproduces fixed vectors, else `@noble/hashes` (Jest).
  `BACKUP_KDF.iterations` (310 000) is written into each file — time it on the A13 release build before changing.
- `pack.ts` — zip: `manifest.json` (schema = drizzle migrations count, SHA-256 per file) + `data.json` (1C `dumpAll`) +
  `files/listings/*.jpg`. Unpack checks everything before any write.
- `service.ts` — `buildBackup`, `recordBackup`, `openBackup` (decrypt + verify, nothing changes), `restoreBackup` (photos to
  `restore-staging/`, rows in one transaction via 1C `replaceAllData`, then swap). Phone-only settings (`deviceStore.ts`: lock,
  folder, onboarding, last backup, `device.*` incl. the derived backup key) never go into a file and survive a restore.
- `auto.ts` — weekly backup into the picked folder (keeps the newest 3), 30-day reminder state, error texts.
- `actions.ts` — S-23 buttons (`makeBackupActions(env)`); `index.ts` binds them to the phone + `useBackupStatus`,
  `useBackupReminder`; `text.ts` — "Last backup: Nov 30, 2026 · 2.1 MB", restore confirm, progress.
- `native.ts` — expo-file-system / SAF / picker / sharing / expo-crypto. `backgroundTask.ts` — `TaskManager.defineTask`, must be
  imported from the app's `index.ts` above `expo-router/entry`; call `registerBackupTask()` at start and when Weekly is turned on.
