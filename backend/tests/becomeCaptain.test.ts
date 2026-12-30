import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import app from '../src/app.js';
import { SupabaseRepo } from '../src/models/supabaseRepo.js';

process.env.NODE_ENV = 'test';

const server = http.createServer(app);
let base = '';
async function call(user: string, method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer test_token:${user}:${user}@example.com`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}
const match = {
  sport: 'padel', title: 'Evening padel', date: '2099-01-01', startTime: '19:00', venueName: 'Test court', area: 'Gulberg',
  skillLevel: 'intermediate', totalCapacity: 4, openSlots: 2,
};
const player = '00000000-0000-0000-0000-00000000c001';

test.before(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  await call(player, 'POST', '/api/profile/init', { name: 'Sara Khan' });
});
test.after(() => server.close());

test('a player needs a finished profile, and cannot create a match without the role', async () => {
  assert.equal((await call(player, 'POST', '/api/profile/become-captain')).status, 409);
  assert.equal((await call(player, 'POST', '/api/matches', match)).status, 403);
  assert.deepEqual(await SupabaseRepo.getUserRoles(player), ['PLAYER']);
});

test('becoming a captain adds the role, a team and one notification, and keeps the player role', async () => {
  await SupabaseRepo.upsertPlayerProfile({ userId: player, preferredSports: ['padel'], skillLevel: 'advanced', primaryLocation: 'Gulberg' } as any);
  const first = await call(player, 'POST', '/api/profile/become-captain');
  assert.equal(first.status, 200);
  assert.deepEqual([...first.body.roles].sort(), ['PLAYER', 'TEAM_CAPTAIN']);
  assert.deepEqual([first.body.captainProfile.teamName, first.body.captainProfile.sports, first.body.captainProfile.skillLevel], ["Sara's Team", ['padel'], 'advanced']);
  assert.ok(first.body.teamId);
  const again = await call(player, 'POST', '/api/profile/become-captain');
  assert.deepEqual([again.status, again.body.teamId], [200, first.body.teamId]);
  const notes = (await SupabaseRepo.getUserNotifications(player)).filter((n) => n.type === 'CAPTAIN_ACCESS');
  assert.equal(notes.length, 1);
  const created = await call(player, 'POST', '/api/matches', { ...match, teamId: first.body.teamId });
  assert.equal(created.status, 201, JSON.stringify(created.body));
});

test('asking again never renames a team the captain edited', async () => {
  await call(player, 'PUT', '/api/profile/captain', { teamName: 'Gulberg Smashers', sports: ['padel'], skillLevel: 'advanced', primaryLocation: 'Gulberg' });
  assert.equal((await call(player, 'POST', '/api/profile/become-captain')).body.captainProfile.teamName, 'Gulberg Smashers');
});

test('a captain role an admin removed stays removed', async (t) => {
  const user = '00000000-0000-0000-0000-00000000c002';
  await call(user, 'POST', '/api/profile/init', { name: 'Omar Ali' });
  await SupabaseRepo.upsertPlayerProfile({ userId: user, preferredSports: ['cricket'], skillLevel: 'beginner', primaryLocation: 'Lahore' } as any);
  t.mock.method(SupabaseRepo, 'isRoleRevoked', async () => true);
  assert.equal((await call(user, 'POST', '/api/profile/become-captain')).status, 403);
  assert.equal((await call(user, 'PUT', '/api/profile/captain', { teamName: 'Sneaky XI', sports: ['cricket'] })).status, 403);
  assert.deepEqual(await SupabaseRepo.getUserRoles(user), ['PLAYER']);
});
