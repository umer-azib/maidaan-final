import assert from 'node:assert/strict';
import test from 'node:test';
import { removeOldProfilePhotos } from '../src/services/profilePhotos.js';

const url = (path: string) => `https://test.supabase.co/storage/v1/object/public/profile-photos/${path}`;
function store(names: string[], shown: string[] = [], problem?: string) {
  const removed: string[] = [], listed: string[] = [];
  const db: any = {
    storage: { from: (bucket: string) => {
      assert.equal(bucket, 'profile-photos');
      return {
        list: async (folder: string) => (listed.push(folder), { data: names.map((name) => ({ id: name === 'folder' ? null : name, name })), error: null }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: url(path) } }),
        remove: async (paths: string[]) => (removed.push(...paths), { error: null }),
      };
    } },
    from: () => ({ select: () => ({ in: async (_: string, urls: string[]) => problem ? { data: null, error: { message: problem } } : { data: urls.filter((u) => shown.includes(u)).map((avatar_url) => ({ avatar_url })), error: null } }) }),
  };
  return { db, removed, listed };
}

test('replacing or removing a photo deletes only the old files in the person\'s own folder', async () => {
  const replaced = store(['old.png', 'unsaved.png', 'new.png', 'folder']);
  await removeOldProfilePhotos('me', url('me/new.png'), replaced.db);
  assert.deepEqual([replaced.listed, replaced.removed], [['me'], ['me/old.png', 'me/unsaved.png']]);
  const cleared = store(['old.png']);
  await removeOldProfilePhotos('me', '', cleared.db);
  assert.deepEqual(cleared.removed, ['me/old.png']);
});

test('a picture that another profile shows is kept, and nothing is deleted when that is unknown', async () => {
  const shared = store(['old.png', 'shared.png'], [url('me/shared.png')]);
  await removeOldProfilePhotos('me', '', shared.db);
  assert.deepEqual(shared.removed, ['me/old.png']);
  const unknown = store(['old.png'], [], 'offline');
  await assert.rejects(removeOldProfilePhotos('me', '', unknown.db), /offline/);
  assert.deepEqual(unknown.removed, []);
});
