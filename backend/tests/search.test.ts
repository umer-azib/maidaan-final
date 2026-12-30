import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import app from '../src/app.js';
import { SupabaseRepo } from '../src/models/supabaseRepo.js';
import { matchesSearch } from '../src/utils/search.js';

process.env.NODE_ENV = 'test';
const captain = '00000000-0000-0000-0000-00000000d001';
const server = http.createServer(app);
let base = '';

async function titles(query: string): Promise<string[]> {
  const res = await fetch(`${base}/api/matches?${query}`, { headers: { Authorization: `Bearer test_token:${captain}:c@example.com` } });
  assert.equal(res.status, 200, query);
  return (await res.json()).matches.map((m: { title: string }) => m.title);
}
test.before(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  await SupabaseRepo.createProfile({ id: captain, name: 'Bilal Ahmed', email: 'c@example.com', role: 'TEAM_CAPTAIN' } as any);
  await SupabaseRepo.upsertCaptainProfile({ userId: captain, teamName: 'Ravi Riders', sports: ['cricket'], skillLevel: 'intermediate', primaryLocation: 'Lahore' });
  const add = (title: string, more: object) =>
    SupabaseRepo.createMatch({ captainId: captain, sport: 'cricket', title, date: '2099-03-05', startTime: '18:00', venueName: 'Smash Point', area: 'DHA Phase 4', skillLevel: 'beginner', totalCapacity: 10, openSlots: 1, ...more } as any);
  await add('Tape ball night', {});
  await add('Morning doubles', { sport: 'padel', date: '2099-03-06', venueName: 'Pure Padel', area: 'Gulberg III', skillLevel: 'advanced', totalCapacity: 6, openSlots: 4 });
});
test.after(() => server.close());

test('one search box finds sport, title, team, captain, venue and area', async () => {
  for (const [q, expected] of Object.entries({
    padel: ['Morning doubles'], 'TAPE ball': ['Tape ball night'], riders: ['Tape ball night', 'Morning doubles'], 'bilal ahmed': ['Tape ball night', 'Morning doubles'],
    'smash point': ['Tape ball night'], 'dha phase-4': ['Tape ball night'], 'gulberg padel': ['Morning doubles'], 'gulberg cricket': [], '   ': ['Tape ball night', 'Morning doubles'],
  })) assert.deepEqual(await titles('q=' + encodeURIComponent(q)), expected, q);
});

test('filters for day, level, area and open spots work alone and together', async () => {
  assert.deepEqual(await titles('date=2099-03-06'), ['Morning doubles']);
  assert.deepEqual(await titles('skillLevel=beginner'), ['Tape ball night']);
  assert.deepEqual(await titles('area=gulberg'), ['Morning doubles']);
  assert.deepEqual(await titles('openSlots=2'), ['Morning doubles']);
  assert.deepEqual(await titles('q=riders&openSlots=1&date=2099-03-05&sport=cricket'), ['Tape ball night']);
  assert.deepEqual(await titles('openSlots=5'), []);
});

test('bad filters are refused with a clear message', async () => {
  for (const query of ['date=tomorrow', 'openSlots=many', 'openSlots=-1', 'q=' + 'x'.repeat(101)])
    assert.equal((await fetch(`${base}/api/matches?${query}`, { headers: { Authorization: `Bearer test_token:${captain}:c@example.com` } })).status, 400, query);
});

test('words may be in any order, in any language', () => {
  assert.equal(matchesSearch(['Pure Padel', 'Gulberg III'], 'gulberg pure'), true);
  assert.equal(matchesSearch(['لاہور کرکٹ', null], 'کرکٹ'), true);
  assert.equal(matchesSearch(['Pure Padel'], 'pure cricket'), false);
});
