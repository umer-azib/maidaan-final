import { supabaseAdmin } from '../lib/supabase.js';

const BUCKET = 'profile-photos';

/**
 * Deletes a person's earlier profile photos after a new one, or none, was saved.
 * It looks only in their own folder and keeps the current photo and any file another profile shows.
 * Test accounts are skipped by the caller, because their pictures are permanent.
 */
export async function removeOldProfilePhotos(userId: string, currentUrl: string, db = supabaseAdmin): Promise<void> {
  const files = db.storage.from(BUCKET);
  const { data, error } = await files.list(userId, { limit: 1000 });
  if (error) throw new Error(error.message);
  const old = (data ?? [])
    .filter((file) => file.id) // Folders have no id.
    .map((file) => ({ path: `${userId}/${file.name}`, url: files.getPublicUrl(`${userId}/${file.name}`).data.publicUrl }))
    .filter(({ url }) => url !== currentUrl);
  if (!old.length) return;
  const used = await db.from('player_profiles').select('avatar_url').in('avatar_url', old.map(({ url }) => url));
  if (used.error) throw new Error(used.error.message);
  const shown = new Set((used.data ?? []).map((row) => row.avatar_url));
  const paths = old.filter(({ url }) => !shown.has(url)).map(({ path }) => path);
  if (!paths.length) return;
  const removed = await files.remove(paths);
  if (removed.error) throw new Error(removed.error.message);
}
