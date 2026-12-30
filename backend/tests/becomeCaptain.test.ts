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

const captainProfile = { teamName: 'Sneaky XI', sports: ['cricket'], skillLevel: 'beginner', primaryLocation: 'Lahore' };
const hubProfile = { hubName: 'Sneaky Arena', location: 'Gulberg', courtCount: 1, contactNumber: '03001234567', cityId: 'lahore', areaId: 'gulberg', sports: ['padel'] };

test('a captain role an admin removed stays removed on every route until an admin restores it', async () => {
  const user = '00000000-0000-0000-0000-00000000c002';
  await call(user, 'POST', '/api/profile/init', { name: 'Omar Ali' });
  await SupabaseRepo.upsertPlayerProfile({ userId: user, preferredSports: ['cricket'], skillLevel: 'beginner', primaryLocation: 'Lahore' } as any);
  assert.equal((await call(user, 'POST', '/api/profile/become-captain')).status, 200);
  const team = (await SupabaseRepo.getCaptainTeam(user))!.name;
  SupabaseRepo.revokeMemoryRole(user, 'TEAM_CAPTAIN');
  for (const [method, path, body] of [
    ['POST', '/api/profile/become-captain'], ['POST', '/api/profile/init', { name: 'Omar Ali', role: 'TEAM_CAPTAIN' }],
    ['PUT', '/api/profile/captain', captainProfile], ['POST', '/api/matches', match], ['GET', '/api/captain/team'],
    ['PATCH', '/api/captain/team', { name: 'Sneaky XI' }], ['GET', '/api/captain/matches'],
  ] as const) {
    const refused = await call(user, method, path, body);
    assert.equal(refused.status, 403, path);
    if (path.startsWith('/api/profile')) assert.match(refused.body.error, /captain access was removed/);
  }
  assert.deepEqual(await SupabaseRepo.getUserRoles(user), ['PLAYER']);
  assert.equal((await SupabaseRepo.getCaptainTeam(user))!.name, team);
  await assert.rejects(SupabaseRepo.addRole(user, 'TEAM_CAPTAIN'), /was removed/);
});

test('a venue owner role an admin removed stays removed on every route', async () => {
  const user = '00000000-0000-0000-0000-00000000c003';
  await call(user, 'POST', '/api/profile/init', { name: 'Hina Malik' });
  assert.equal((await call(user, 'PUT', '/api/profile/hub', hubProfile)).status, 200);
  assert.ok((await SupabaseRepo.getUserRoles(user)).includes('HUB_OWNER'));
  SupabaseRepo.revokeMemoryRole(user, 'HUB_OWNER');
  for (const [method, path, body] of [
    ['POST', '/api/profile/init', { name: 'Hina Malik', role: 'HUB_OWNER' }], ['PUT', '/api/profile/hub', { ...hubProfile, hubName: 'New name' }],
    ['GET', '/api/hub/venues'], ['POST', '/api/hub/venues', {}], ['PUT', '/api/hub/venue', {}],
  ] as const) assert.equal((await call(user, method, path, body)).status, 403, path);
  assert.deepEqual(await SupabaseRepo.getUserRoles(user), ['PLAYER']);
  assert.equal((await SupabaseRepo.getHubOwnerProfile(user))!.hub_name, 'Sneaky Arena');
});

test('nobody can choose admin', async () => {
  const user = '00000000-0000-0000-0000-00000000c004';
  assert.equal((await call(user, 'POST', '/api/profile/init', { name: 'Ali Raza', role: 'ADMIN' })).status, 403);
  for (const role of ['admin', 'Admin', ' ADMIN']) assert.equal((await call(user, 'POST', '/api/profile/init', { name: 'Ali Raza', role })).status, 400);
  await call(user, 'POST', '/api/profile/init', { name: 'Ali Raza' });
  for (const [path, body] of [['/api/profile/player', { role: 'ADMIN' }], ['/api/profile/captain', { ...captainProfile, roles: ['ADMIN'] }], ['/api/profile/hub', { ...hubProfile, role: 'ADMIN' }]] as const)
    assert.equal((await call(user, 'PUT', path, body)).status, 403, path);
  assert.deepEqual(await SupabaseRepo.getUserRoles(user), ['PLAYER']);
  assert.equal((await call(user, 'GET', '/api/admin/accounts')).status, 403);
});

test('a captain never receives a member\'s email address', async () => {
  const added = await call(player, 'POST', '/api/captain/team/members', { userId: '00000000-0000-0000-0000-00000000c004' });
  assert.equal(added.status, 201, JSON.stringify(added.body));
  const roster = await call(player, 'GET', '/api/captain/team/members');
  assert.ok(roster.body.members.some((m: any) => m.userName === 'Ali Raza'));
  for (const body of [added.body, roster.body]) assert.doesNotMatch(JSON.stringify(body), /@|email/i);
});
