/**
 * Where the app keeps its files, as paths RELATIVE to the document directory (the database stores these; an iOS
 * reinstall / restore moves the container, so absolute URIs would break):
 * - `listings/{listingId}.jpg` — the listing photo (S-08), deleted with the listing / its shop / "Delete all data".
 * Pure helpers (no Expo import) so they are unit-tested.
 */

export const LISTING_PHOTO_ROOT = 'listings';
export const FILE_ROOTS = [LISTING_PHOTO_ROOT] as const;

export const listingPhotoPath = (listingId: number) => `${LISTING_PHOTO_ROOT}/${Math.trunc(listingId)}.jpg`;

/**
 * A safe relative path under one of FILE_ROOTS: no absolute path, no "..", no backslash, no empty segment.
 * Throws otherwise — a bad path must never delete or overwrite something else.
 */
export function assertAppPath(path: string): string {
  const parts = path.split('/');
  if (
    !path ||
    path.startsWith('/') ||
    path.includes('\\') ||
    path.includes(':') ||
    parts.some((p) => p === '' || p === '.' || p === '..') ||
    !(FILE_ROOTS as readonly string[]).includes(parts[0])
  ) {
    throw new Error('Invalid app file path');
  }
  return path;
}
