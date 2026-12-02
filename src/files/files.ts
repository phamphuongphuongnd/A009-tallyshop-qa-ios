/**
 * Listing photos (S-08 "Photo": pick / take / remove; "ảnh nén ≤ 512 px lưu trong app"). Platform work goes through a
 * small `FileAdapter` (./native.ts on the phone, a fake in Jest), so the rules here are tested.
 */
import { assertAppPath, FILE_ROOTS, listingPhotoPath } from './paths';

/** Platform operations, on paths relative to the document directory (picker / cache URIs only as sources). */
export interface FileAdapter {
  /** Moves a cache URI (our own temporary file) to `dest` (parent folders created, existing file replaced). */
  move(sourceUri: string, dest: string): Promise<void>;
  /** Downscales to fit `maxSize` × `maxSize` and re-encodes as JPEG; returns a temporary file. */
  compressImage(sourceUri: string, opts: { maxSize: number; quality: number }): Promise<{ uri: string; width: number; height: number }>;
  deleteFile(path: string): void;
  deleteDir(path: string): void;
  exists(path: string): boolean;
  /** file:// URI of a stored path (for <Image>). */
  uri(path: string): string;
}

/** Photos are stored at most 512 px on the long side (S-08), JPEG 80 %. */
export const PHOTO_MAX_SIZE = 512;
export const PHOTO_QUALITY = 0.8;

export interface SavedPhoto {
  /** Relative path for `listings.photo_path`. */
  path: string;
  width: number;
  height: number;
}

export function makeFiles(a: FileAdapter) {
  /** Compresses a picker / camera image and stores it as `listings/{id}.jpg` (replaces the old one). */
  async function saveListingPhoto(listingId: number, sourceUri: string): Promise<SavedPhoto> {
    const img = await a.compressImage(sourceUri, { maxSize: PHOTO_MAX_SIZE, quality: PHOTO_QUALITY });
    const path = assertAppPath(listingPhotoPath(listingId));
    await a.move(img.uri, path);
    return { path, width: img.width, height: img.height };
  }

  return {
    saveListingPhoto,
    /** Deletes one stored file (missing is fine). */
    deleteFile: (path: string) => a.deleteFile(assertAppPath(path)),
    /** S-27 "Delete all data": every app folder. */
    deleteAll: () => FILE_ROOTS.forEach((r) => a.deleteDir(r)),
    exists: (path: string) => a.exists(assertAppPath(path)),
    /**
     * URI for <Image>. The same path is reused when a photo is replaced: pass `version` (e.g. the save time) so the
     * image cache doesn't keep the old picture.
     */
    uri: (path: string, version?: string | number) => {
      const u = a.uri(assertAppPath(path));
      return version === undefined ? u : `${u}?v=${encodeURIComponent(String(version))}`;
    },
    /** For the database repositories (`deleteShop(db, fileStore, id)`): same path checks. */
    fileStore: {
      deleteFile(path: string) {
        a.deleteFile(assertAppPath(path));
      },
      deleteDir(path: string) {
        a.deleteDir(assertAppPath(path));
      },
    },
  };
}

export type AppFiles = ReturnType<typeof makeFiles>;
