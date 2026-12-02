/**
 * App files (src/files): `files.saveListingPhoto(listingId, pickerUri)` → `{ path }` for `listings.photo_path`;
 * `files.uri(path, version)` to show it; `fileStore` for the repositories' deletes (`deleteShop(db, fileStore, id)`).
 * Paths are relative to the document directory (see ./paths.ts).
 */
import { makeFiles } from './files';
import { expoFileAdapter } from './native';

export const files = makeFiles(expoFileAdapter);
export const fileStore = files.fileStore;
export { makeFiles, PHOTO_MAX_SIZE, PHOTO_QUALITY, type AppFiles, type FileAdapter, type SavedPhoto } from './files';
export * from './paths';
