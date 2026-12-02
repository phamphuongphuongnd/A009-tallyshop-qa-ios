import { makeFiles, PHOTO_MAX_SIZE, type FileAdapter } from '../files';
import { assertAppPath, listingPhotoPath } from '../paths';

function fakeAdapter() {
  const stored = new Map<string, string>(); // path → source
  const calls: string[] = [];
  const a: FileAdapter = {
    async move(src, dest) {
      calls.push(`move ${dest}`);
      stored.set(dest, src);
    },
    async compressImage(uri, opts) {
      calls.push(`compress ${opts.maxSize} ${opts.quality}`);
      return { uri: `${uri}#small`, width: 512, height: 384 };
    },
    deleteFile(p) {
      stored.delete(p);
    },
    deleteDir(p) {
      for (const k of [...stored.keys()]) if (k === p || k.startsWith(`${p}/`)) stored.delete(k);
    },
    exists: (p) => stored.has(p),
    uri: (p) => `file:///docs/${p}`,
  };
  return { a, stored, calls };
}

describe('listing photos', () => {
  it('compressed to ≤ 512 px JPEG and stored as listings/{id}.jpg (replacing the old one)', async () => {
    const { a, stored, calls } = fakeAdapter();
    const f = makeFiles(a);
    const saved = await f.saveListingPhoto(12, 'content://picker/IMG_0001.HEIC');
    expect(saved).toEqual({ path: 'listings/12.jpg', width: 512, height: 384 });
    expect(calls).toEqual([`compress ${PHOTO_MAX_SIZE} 0.8`, 'move listings/12.jpg']);
    expect(PHOTO_MAX_SIZE).toBe(512);
    await f.saveListingPhoto(12, 'file:///cache/camera.jpg');
    expect([...stored.keys()]).toEqual(['listings/12.jpg']);
    expect(stored.get('listings/12.jpg')).toBe('file:///cache/camera.jpg#small');
  });

  it('uri with a version busts the image cache after a replace', () => {
    const f = makeFiles(fakeAdapter().a);
    expect(f.uri('listings/3.jpg')).toBe('file:///docs/listings/3.jpg');
    expect(f.uri('listings/3.jpg', '2026-12-02T10:00')).toBe('file:///docs/listings/3.jpg?v=2026-12-02T10%3A00');
  });

  it('deletes one photo, or all of them; the repositories’ fileStore checks paths too', async () => {
    const { a, stored } = fakeAdapter();
    const f = makeFiles(a);
    await f.saveListingPhoto(1, 'x');
    await f.saveListingPhoto(2, 'y');
    f.fileStore.deleteFile('listings/1.jpg');
    expect(f.exists('listings/1.jpg')).toBe(false);
    expect(f.exists('listings/2.jpg')).toBe(true);
    f.deleteAll();
    expect(stored.size).toBe(0);
    expect(() => f.fileStore.deleteDir('../databases')).toThrow('Invalid app file path');
    expect(() => f.deleteFile('/data/user/0/app/files/listings/1.jpg')).toThrow();
  });
});

describe('paths', () => {
  it('only relative paths under the app folders pass', () => {
    expect(listingPhotoPath(7)).toBe('listings/7.jpg');
    expect(assertAppPath('listings/7.jpg')).toBe('listings/7.jpg');
    for (const bad of ['', '/listings/7.jpg', 'listings/../tallyshop.db', 'listings//7.jpg', 'SQLite/tallyshop.db', 'listings\\7.jpg', 'file:///x', 'listings/./7.jpg']) {
      expect(() => assertAppPath(bad)).toThrow();
    }
  });
});
