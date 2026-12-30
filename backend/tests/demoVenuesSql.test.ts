process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addUser, applyMigrations, migratedDb, migrationFiles } from './helpers/migratedDb.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MIGRATION = '20261230000008_demo_venues_and_court_names.sql';
const AREA = 'Sample data for testing';
const seeded = 'Sample data for testing. The courts, slots, prices and opening hours shown here are made up and do not come from this venue, which is not a Maidaan partner. Sample opening hours: 7:00 AM to 11:00 PM, every day. Name and map position: © OpenStreetMap contributors (way/618635251).';

test('seeded courts get natural names once, and everything an owner edited stays', async () => {
  const files = migrationFiles(), cut = files.indexOf(MIGRATION);
  const db = await migratedDb(files.slice(0, cut));
  const venue = async (n: number, description: string, courts: [string, string, string][]) => {
    await addUser(db, id(n), `Owner ${n}`, ['HUB_OWNER']);
    await db.query('insert into hub_owner_profiles(user_id,hub_name,location,court_count,description) values($1,$2,$3,1,$4)', [id(n), `Venue ${n}`, 'Lahore', description]);
    for (const [name, sport, area] of courts) await db.query('insert into hub_courts(hub_owner_id,name,sport,area_name) values($1,$2,$3,$4)', [id(n), name, sport, area]);
  };
  await venue(1, seeded, [['Sample court 1', 'padel', AREA], ['Sample court 2', 'padel', AREA], ['Sample court 3', 'cricket', AREA], ['Sample court 4', 'football', AREA], ['Sample court 5', 'badminton', AREA]]);
  await venue(2, 'My own words', [['Centre court', 'padel', AREA], ['Sample court 2', 'padel', 'Roof'], ['Cricket Net 1', 'cricket', ''], ['Sample court 3', 'cricket', AREA]]);
  await venue(3, 'A real venue', [['Sample court 1', 'padel', 'Hall']]);
  const read = async (n: number) => ({
    ...(await db.query<any>('select is_demo, description from hub_owner_profiles where user_id=$1', [id(n)])).rows[0],
    courts: (await db.query<any>('select name, area_name from hub_courts where hub_owner_id=$1 order by name', [id(n)])).rows.map((c) => `${c.name}|${c.area_name}`),
  });

  await applyMigrations(db, files.slice(cut));
  const first = { is_demo: true, description: 'Name and map position: © OpenStreetMap contributors (way/618635251).', courts: ['Badminton Court 1|', 'Cricket Net 1|', 'Football Turf 1|', 'Padel Court A|', 'Padel Court B|'] };
  assert.deepEqual(await read(1), first);
  assert.deepEqual(await read(2), { is_demo: true, description: 'My own words', courts: ['Centre court|', 'Cricket Net 1|', 'Padel Court A|Roof', 'Sample court 3|'] }, 'edited names, areas and descriptions stay, and no name is used twice');
  assert.deepEqual(await read(3), { is_demo: false, description: 'A real venue', courts: ['Sample court 1|Hall'] }, 'other venues are never touched');
  await applyMigrations(db, [MIGRATION]);
  assert.deepEqual(await read(1), first, 'running it again changes nothing');
  await db.close();
});
