import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import app from '../src/app.js';
import { SupabaseRepo } from '../src/models/supabaseRepo.js';
import { matchesSearch } from '../src/utils/search.js';
import { isInPlace, placeName, serviceLocation } from '../src/config/locations.js';
import { hubDiscoveryNode } from '../src/agents/nodes/hubDiscoveryNode.js';
import { venues } from '../scripts/testData/content.js';
import { realPhone } from '../src/utils/publicContact.js';
import { matchWhen, pakistanDay } from '../src/utils/matchTime.js';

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
  assert.deepEqual(await titles('date=2099-03-05&dateTo=2099-03-06'), ['Tape ball night', 'Morning doubles']);
  assert.deepEqual(await titles('skillLevel=beginner'), ['Tape ball night']);
  assert.deepEqual(await titles('area=gulberg'), ['Morning doubles']);
  assert.deepEqual(await titles('openSlots=2'), ['Morning doubles']);
  assert.deepEqual(await titles('q=riders&openSlots=1&date=2099-03-05&sport=cricket'), ['Tape ball night']);
  assert.deepEqual(await titles('openSlots=5'), []);
});

test('bad filters are refused with a clear message', async () => {
  for (const query of ['date=tomorrow', 'date=2099-03-06&dateTo=2099-03-05', 'openSlots=many', 'openSlots=-1', 'q=' + 'x'.repeat(101)])
    assert.equal((await fetch(`${base}/api/matches?${query}`, { headers: { Authorization: `Bearer test_token:${captain}:c@example.com` } })).status, 400, query);
});

test('words may be in any order, in any language', () => {
  assert.equal(matchesSearch(['Pure Padel', 'Gulberg III'], 'gulberg pure'), true);
  assert.equal(matchesSearch(['لاہور کرکٹ', null], 'کرکٹ'), true);
  assert.equal(matchesSearch(['Pure Padel'], 'pure cricket'), false);
});

test('main areas and sub-areas can be chosen together', async () => {
  const areas = (ids: string) => 'areas=' + encodeURIComponent(ids);
  assert.deepEqual(await titles(areas('dha-phase-4')), ['Tape ball night']);
  assert.deepEqual(await titles(areas('dha')), ['Tape ball night'], 'a main area includes its sub-areas');
  assert.deepEqual(await titles(areas('dha-phase-5')), []);
  assert.deepEqual(await titles(areas('dha-phase-4|gulberg-iii')), ['Tape ball night', 'Morning doubles']);
  assert.deepEqual(await titles('sport=padel&' + areas('dha')), []);
  assert.deepEqual(await titles('areas='), ['Tape ball night', 'Morning doubles']);
  const headers = { Authorization: `Bearer test_token:${captain}:c@example.com` };
  assert.equal((await fetch(`${base}/api/matches?areas=${'a%7C'.repeat(101)}`, { headers })).status, 400);
});

test('made-up phone numbers are never shown', () => {
  assert.equal(realPhone('+920000000012'), null);
  assert.equal(realPhone('+92 0000000 012'), null);
  assert.equal(realPhone(null), null);
  assert.equal(realPhone(' +92 300 1234567 '), '+92 300 1234567');
});

test('the assistant works with Pakistan days and readable times', () => {
  const lateEvening = Date.parse('2026-12-29T19:30:00Z'); // 00:30 on 30 December in Pakistan
  assert.equal(pakistanDay(0, lateEvening), '2026-12-30');
  assert.equal(pakistanDay(1, lateEvening), '2026-12-31');
  assert.equal(matchWhen('2026-12-30', '20:30:00'), 'Wed 30 Dec, 8:30 PM');
  assert.equal(matchWhen('soon', ''), 'soon');
});

test('the assistant finds venues by saved area as well as written address', async () => {
  const shadman = { city_id: 'lahore', area_id: 'shadman', location: 'Racecourse Road, G.O.R., Lahore' };
  for (const place of ['Shadman', 'shadman, Lahore', 'Shadman Colony', 'Racecourse Road', 'Lahore']) assert.equal(isInPlace(shadman, place), true, place);
  for (const place of ['Gulberg', 'Model Town', 'Shad']) assert.equal(isInPlace(shadman, place), false, place);
  const phase = (id: string) => ({ city_id: 'lahore', area_id: id.replace(/-.*/, ''), sub_area_id: id, location: 'Main Road' });
  assert.ok(['dha-phase-1', 'dha-phase-5', 'dha-phase-11-rahbar'].every((id) => isInPlace(phase(id), 'DHA')));
  assert.deepEqual(['dha-phase-4', 'dha-phase-5'].map((id) => isInPlace(phase(id), 'DHA Phase 5')), [false, true]);
  assert.equal(isInPlace(phase('dha-phase-11-rahbar'), 'DHA Phase 1'), false);
  assert.deepEqual(['gulberg-ii', 'gulberg-iii'].map((id) => isInPlace(phase(id), 'Gulberg 3')), [false, true]);
  assert.equal(isInPlace({ city_id: 'lahore', area_id: 'lahore-cantt', location: 'Main Road' }, 'Cantt'), true);
  assert.equal(isInPlace({ location: 'Gulberg III, Lahore' }, 'gulberg'), true);
});

test('every area with a seeded venue finds that venue through the assistant', async (t) => {
  const rows = venues.map((v, i) => ({ user_id: String(i), hub_name: v.name, location: v.address, city_id: 'lahore', area_id: v.areaId, sub_area_id: v.subAreaId, sports: v.courts.map((c) => c.sport), court_count: 1, is_verified: true }));
  t.mock.method(SupabaseRepo, 'getHubs', async (f: any) => rows.filter((row) => !f.area || isInPlace(row, f.area)));
  const names = async (message: string, area?: string) =>
    ((await hubDiscoveryNode({ message, area } as any)).toolResult as any).hubs.map((hub: any) => hub.name);
  for (const venue of venues) {
    const area = placeName(serviceLocation('lahore', venue.areaId, venue.subAreaId));
    assert.ok((await names(`Which venues are in ${area}?`)).includes(venue.name), area);
  }
  assert.deepEqual(await names('Venues in Shadman', 'Shadman'), ['Lawrence Cricket Ground']);
  assert.deepEqual(await names('Venues in DHA', 'DHA'), venues.filter((v) => v.areaId === 'dha').map((v) => v.name));
  assert.deepEqual(await names('Venues in DHA Phase 5', 'DHA'), ['DHA Sports Complex Phase 5']);
});
