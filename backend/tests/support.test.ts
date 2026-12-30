/** Contact support, My queries and the admin's inbox, on the real SQL rules. */
process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { supabaseAdmin } from '../src/lib/supabase.js';
import { migratedDb } from './helpers/migratedDb.js';
import { addAccount, startSqlApp } from './helpers/sqlApp.js';
import { notificationRoute } from '../../mobile/utils/notificationRoute.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [player, captain, owner, admin, busy] = [9701, 9702, 9703, 9704, 9705].map(id);
let db: PGlite, api: Awaited<ReturnType<typeof startSqlApp>>;
const files = new Map<string, Buffer>();
const query = (change = {}) => ({ type: 'PROBLEM', subject: 'Slot picker', message: 'The slot picker did not open.', ...change });
const inbox = async (path = '') => (await api.call(admin, 'GET', `/api/admin/support${path}`)).body.queries;
const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from('picture')]).toString('base64');

before(async () => {
  db = await migratedDb();
  await addAccount(db, player, 'Sana', ['PLAYER']);
  await addAccount(db, captain, 'Bilal', ['TEAM_CAPTAIN', 'PLAYER']);
  await addAccount(db, owner, 'Hina', ['HUB_OWNER']);
  await addAccount(db, admin, 'Admin', ['ADMIN']);
  await addAccount(db, busy, 'Omar', ['PLAYER']);
  (supabaseAdmin.storage as any).from = (bucket: string) => {
    assert.equal(bucket, 'support-screenshots');
    return {
      upload: async (path: string, data: Buffer) => (files.set(path, data), { error: null }),
      remove: async (paths: string[]) => (paths.forEach((path) => files.delete(path)), { error: null }),
      createSignedUrl: async (path: string, seconds: number) => ({ data: { signedUrl: `https://files.example/${path}?for=${seconds}` } }),
    };
  };
  api = await startSqlApp(db);
});
after(() => api.stop());

let first = '';
test('a query travels from sending to the reply', async () => {
  const sent = await api.call(player, 'POST', '/api/support', query({ screenshot: PNG }));
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  first = sent.body.id;
  assert.equal(files.size, 1);
  const [listed] = (await api.call(player, 'GET', '/api/support')).body.queries;
  assert.deepEqual([listed.id, listed.status, listed.replyCount, listed.hasScreenshot, listed.senderName], [first, 'NEW', 0, true, null]);
  const box = (await api.call(admin, 'GET', '/api/notifications/inbox')).body;
  assert.deepEqual(box.recent.map((n: any) => [n.type, n.supportQueryId, n.message]), [['SUPPORT_QUERY', first, 'Sana: Slot picker']]);

  assert.equal((await api.call(admin, 'PATCH', `/api/admin/support/${first}`, { reply: 'Please update the app.' })).status, 200);
  const seen = (await api.call(player, 'GET', `/api/support/${first}`)).body.query;
  assert.deepEqual([seen.status, seen.replies.map((r: any) => r.body), seen.isMine], ['IN_PROGRESS', ['Please update the app.'], true]);
  assert.match(seen.screenshotUrl, /for=600$/);
  assert.equal(seen.screenshotPath, undefined);
  const notice = (await api.call(player, 'GET', '/api/notifications/inbox')).body.recent[0];
  assert.deepEqual([notice.type, notice.supportQueryId, notificationRoute(notice)], ['SUPPORT_REPLY', first, `/support/${first}`]);
  assert.equal((await api.call(admin, 'PATCH', `/api/admin/support/${first}`, { status: 'RESOLVED' })).status, 200);
  assert.equal((await api.call(player, 'GET', '/api/support')).body.queries[0].status, 'RESOLVED');
});

test('only the sender and an admin can see a query or its screenshot', async () => {
  for (const user of [captain, owner]) {
    assert.equal((await api.call(user, 'GET', `/api/support/${first}`)).status, 404);
    assert.deepEqual((await api.call(user, 'GET', '/api/support')).body.queries, []);
    assert.equal((await api.call(user, 'GET', '/api/admin/support')).status, 403);
    assert.equal((await api.call(user, 'PATCH', `/api/admin/support/${first}`, { status: 'NEW' })).status, 403);
  }
  assert.equal((await api.call(null, 'GET', `/api/support/${first}`)).status, 401);
  assert.equal((await api.call(admin, 'GET', `/api/support/${first}`)).body.query.isMine, false);
  // The database checks the admin role again.
  const run = async (sql: string, args: unknown[]) => Object.values((await db.query<any>(sql, args)).rows[0])[0] as any;
  assert.equal((await run(`select answer_support_query($1,$2,'NEW',null)`, [captain, first])).code, 'FORBIDDEN');
  assert.deepEqual(await run(`select list_support_queries($1,true,null,null,null)`, [captain]), []);
  assert.equal(await run(`select public from storage.buckets where id='support-screenshots'`, []), false);
  for (const table of ['support_queries', 'support_replies'])
    for (const role of ['anon', 'authenticated']) assert.equal(await run(`select has_table_privilege($1,$2,'select')`, [role, table]), false);
});

test('the admin filters by type, role and status', async () => {
  await api.call(captain, 'POST', '/api/support', query({ type: 'SUGGESTION', subject: 'Team photos' }));
  await api.call(owner, 'POST', '/api/support', query({ type: 'BOOKING_VENUE', subject: 'Closed day' }));
  const subjects = async (path: string) => (await inbox(path)).map((q: any) => q.subject).sort();
  assert.deepEqual(await subjects(''), ['Closed day', 'Slot picker', 'Team photos']);
  assert.deepEqual(await subjects('?type=SUGGESTION'), ['Team photos']);
  assert.deepEqual(await subjects('?role=HUB_OWNER'), ['Closed day']);
  assert.deepEqual(await subjects('?role=PLAYER'), ['Slot picker', 'Team photos'], 'a captain is a player too');
  assert.deepEqual(await subjects('?status=NEW'), ['Closed day', 'Team photos']);
  assert.deepEqual(await subjects('?status=RESOLVED&role=PLAYER'), ['Slot picker']);
  assert.equal((await api.call(admin, 'GET', '/api/admin/support?status=x')).status, 400);
});

test('repeats and too many queries are refused, and bad input is explained', async () => {
  assert.equal((await api.call(busy, 'POST', '/api/support', query())).status, 201);
  const kept = files.size;
  const again = await api.call(busy, 'POST', '/api/support', query({ subject: ' slot PICKER ', screenshot: PNG }));
  assert.deepEqual([again.status, again.body.code], [409, 'SUPPORT_DUPLICATE']);
  assert.equal(files.size, kept, 'a refused query leaves no file behind');
  const together = await Promise.all(['Two', 'Three', 'Four', 'Five'].map((word) => api.call(busy, 'POST', '/api/support', query({ subject: `Query ${word}` }))));
  assert.deepEqual(together.map(({ status }) => status).sort(), [201, 201, 429, 429]);
  assert.equal((await api.call(admin, 'POST', '/api/support', query())).status, 403);
  for (const bad of [query({ type: 'OTHER' }), query({ subject: 'a' }), query({ message: 'short' }), query({ message: 'x'.repeat(2001) }), query({ subject: 'Bad file', screenshot: Buffer.from('<svg>').toString('base64') })])
    assert.equal((await api.call(owner, 'POST', '/api/support', bad)).status, 400, JSON.stringify(bad).slice(0, 80));
  assert.equal((await api.call(admin, 'PATCH', `/api/admin/support/${first}`, {})).status, 400);
  assert.equal((await api.call(admin, 'PATCH', `/api/admin/support/${id(1)}`, { status: 'NEW' })).status, 404);
});
