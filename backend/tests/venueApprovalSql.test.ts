process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { addUser, applyMigrations, migratedDb, migrationFiles } from './helpers/migratedDb.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [owner, other, admin, player, live, waiting, draft] = [1, 2, 3, 4, 20, 21, 22].map(id);
let db: PGlite;
const one = async (sql: string, args: unknown[] = []) => Object.values((await db.query<any>(sql, args)).rows[0])[0] as any;
const setup = (venue: string) => one('select get_venue_setup($1) r', [venue]);
const missing = async (venue: string) => (await setup(venue)).missing.map((m: any) => m.message);
const submit = (venue: string, who = owner) => one('select submit_venue($1,$2) r', [who, venue]);
const sheet = (venue: string) => one('select get_venue_review($1) r', [venue]);
const pending = (venue: string) => one(`select id from hub_verification_requests where hub_owner_id=$1 and status='PENDING'`, [venue]);
const review = async (venue: string, decision: object | null, courts: object[], who = admin, version?: string) =>
  one('select review_venue($1,$2,$3,$4,$5) r', [await pending(venue), who, version ?? (await sheet(venue)).version, decision && JSON.stringify(decision), JSON.stringify(courts)]);
const court = async (venue: string, name: string, sport: string, price: number | null = 900, photos: string[] = ['p.jpg']) =>
  one('insert into hub_courts(hub_owner_id,name,sport,slot_price,photo_urls) values($1,$2,$3,$4,$5) returning id', [venue, name, sport, price, photos]);
const status = async (table: 'hub_owner_profiles' | 'hub_courts', key: string) => one(`select approval_status from ${table} where ${table === 'hub_courts' ? 'id' : 'user_id'}=$1`, [key]);
const publicCourts = async (venue: string) => (await one('select get_venue_calendar($1,null,$2) r', [venue, player])).courts?.map((c: any) => c.name);
const yes = { decision: 'APPROVED' }, no = (note = 'The photo is blurred') => ({ decision: 'CHANGES_NEEDED', note });

before(async () => {
  const files = migrationFiles(), cut = files.indexOf('20261230000009_areas_and_venue_approval.sql');
  db = await migratedDb(files.slice(0, cut));
  await addUser(db, owner, 'Hina', ['HUB_OWNER']);
  await addUser(db, other, 'Umar', ['HUB_OWNER']);
  await addUser(db, admin, 'Ayesha', ['ADMIN']);
  await addUser(db, player, 'Sana', ['PLAYER']);
  for (const [venue, name, verified] of [[live, 'Live Arena', true], [waiting, 'Waiting Arena', false], [draft, 'New Arena', false]] as const)
    await db.query(`insert into hub_owner_profiles(user_id,owner_id,hub_name,location,court_count,is_verified,sports) values($1,$2,$3,'Main Road, Lahore',1,$4,'{padel}')`, [venue, owner, name, verified]);
  for (const venue of [live, waiting]) await db.query(`insert into hub_courts(hub_owner_id,name,sport,slot_price) values($1,'Padel Court A','padel',900)`, [venue]);
  await db.query('insert into hub_verification_requests(hub_owner_id) values($1)', [waiting]);
  await applyMigrations(db, files.slice(cut));
});
after(() => db.close());

test('approved venues stay approved, waiting ones still wait, and unfinished ones become drafts', async () => {
  assert.deepEqual([await status('hub_owner_profiles', live), await status('hub_owner_profiles', waiting), await status('hub_owner_profiles', draft)], ['APPROVED', 'PENDING', 'DRAFT']);
  assert.deepEqual(await publicCourts(live), ['Padel Court A']);
  assert.deepEqual((await setup(waiting)).courts.map((c: any) => c.status), ['PENDING']);
  assert.deepEqual(await missing(draft), ['Choose the area.', 'Place the map pin.', 'Add a contact number.', 'Write a short description.', 'Add at least one court.', 'Save the opening hours.']);
});

test('an incomplete venue cannot be submitted, and each missing item is named', async () => {
  let result = await submit(draft);
  assert.deepEqual([result.code, result.missing.length], ['INCOMPLETE', 6]);
  assert.equal(await pending(draft).catch(() => null), null, 'nothing was sent');
  await db.query(`update hub_owner_profiles set area_id='dha', latitude=31.46, longitude=74.4, contact_number='0300 1234567', description='Two halls.' where user_id=$1`, [draft]);
  await court(draft, 'Padel Court A', 'padel', null, []);
  await court(draft, 'Badminton Court 1', 'badminton', 500, []);
  assert.deepEqual(await missing(draft), ['Set an hourly price for Padel Court A.', 'Add a photo for badminton.', 'Add a photo for padel.', 'Save the opening hours.']);
  await db.query(`update hub_courts set slot_price=2000, photo_urls='{a.jpg}' where hub_owner_id=$1 and sport='padel'`, [draft]);
  await db.query(`update hub_courts set photo_urls='{b.jpg}' where hub_owner_id=$1 and sport='badminton'`, [draft]);
  await db.query(`update venue_opening_hours set is_open=false where venue_id=$1`, [draft]);
  await db.query('update hub_owner_profiles set hours_saved_at=now() where user_id=$1', [draft]);
  assert.deepEqual(await missing(draft), ['Open the venue on at least one day.']);
  await db.query(`update venue_opening_hours set is_open=true where venue_id=$1`, [draft]);
  assert.equal((await submit(draft, other)).code, 'NOT_FOUND', "another owner's venue");
  result = await submit(draft);
  assert.equal(result.success, true, JSON.stringify(result));
  assert.deepEqual([(await setup(draft)).status, (await setup(draft)).needsApproval], ['PENDING', false]);
  assert.equal((await submit(draft)).code, 'NOTHING_TO_SUBMIT', 'it cannot be sent twice');
  assert.equal((await one('select get_venue_calendar($1,null,$2) r', [draft, player])).code, 'NOT_FOUND', 'players do not see it yet');
});

test('the admin sees everything and decides on the venue and each court', async () => {
  const data = await sheet(draft);
  assert.deepEqual([data.venue.name, data.owner.name, data.owner.email, data.venue.latitude, data.venue.sports, data.missing], ['New Arena', 'Hina', `${owner}@example.com`, 31.46, ['badminton', 'padel'], []]);
  assert.deepEqual(data.courts.map((c: any) => [c.name, c.price, c.photoUrls, c.status]), [['Badminton Court 1', 500, ['b.jpg'], 'PENDING'], ['Padel Court A', 2000, ['a.jpg'], 'PENDING']]);
  const [badminton, padel] = data.courts.map((c: any) => c.id);
  assert.equal((await review(draft, yes, [{ id: padel, ...yes }, { id: badminton, ...yes }], owner)).code, 'FORBIDDEN');
  assert.equal((await review(draft, yes, [{ id: padel, ...yes }])).code, 'DECISION_MISSING');
  assert.equal((await review(draft, null, [{ id: padel, ...yes }, { id: badminton, ...yes }])).code, 'DECISION_MISSING');
  assert.equal((await review(draft, yes, [{ id: padel, ...yes }, { id: badminton, decision: 'REJECTED', note: ' ' }])).code, 'REASON_MISSING');
  assert.equal((await review(draft, yes, [{ id: padel, ...no() }, { id: badminton, ...no() }])).code, 'NO_APPROVED_COURT');
  assert.equal(await status('hub_courts', padel), 'PENDING', 'a refused review changes nothing');
  await db.query('update hub_courts set slot_price=2500 where id=$1', [padel]);
  assert.equal((await review(draft, yes, [{ id: padel, ...yes }, { id: badminton, ...yes }], admin, data.version)).code, 'VENUE_CHANGED');

  const done = await review(draft, yes, [{ id: padel, ...yes }, { id: badminton, decision: 'REJECTED', note: 'The photo shows another court.' }]);
  assert.deepEqual([done.success, done.status], [true, 'APPROVED']);
  assert.deepEqual(await publicCourts(draft), ['Padel Court A'], 'only the approved court is public');
  assert.deepEqual(await one('select sports from hub_owner_profiles where user_id=$1', [draft]), ['padel']);
  const told = (await db.query<any>('select type, message from notifications where user_id=$1 and venue_id=$2 order by type, message', [owner, draft])).rows;
  assert.deepEqual(told.map((n) => `${n.type} ${n.message}`), ['VENUE_APPROVED New Arena is approved.', 'VENUE_APPROVED Padel Court A at New Arena is approved.',
    'VENUE_REJECTED Badminton Court 1 at New Arena was not approved. Reason: The photo shows another court.']);
  assert.equal(await one(`select count(*)::int from hub_verification_requests where hub_owner_id=$1 and status='PENDING'`, [draft]), 0);
});

test('a rejected court can be fixed and sent again while the venue stays live', async () => {
  const state = await setup(draft);
  const fixed = state.courts.find((c: any) => c.sport === 'badminton');
  assert.deepEqual([state.status, state.needsApproval, fixed.status, fixed.note], ['APPROVED', true, 'REJECTED', 'The photo shows another court.']);
  await db.query(`update hub_courts set photo_urls='{new.jpg}' where id=$1`, [fixed.id]);
  assert.equal((await submit(draft)).success, true);
  assert.deepEqual([await status('hub_owner_profiles', draft), await status('hub_courts', fixed.id)], ['APPROVED', 'PENDING']);
  assert.deepEqual(await publicCourts(draft), ['Padel Court A'], 'still live, without the waiting court');
  assert.equal((await review(draft, yes, [{ id: fixed.id, ...yes }])).code, 'DECISION_MISSING', 'the venue itself is not up for review');
  assert.equal((await review(draft, null, [{ id: fixed.id, ...no() }])).status, 'CHANGES_NEEDED');
  await submit(draft);
  assert.equal((await review(draft, null, [{ id: fixed.id, ...yes }])).success, true);
  assert.deepEqual(await publicCourts(draft), ['Badminton Court 1', 'Padel Court A']);
});

test('a new court needs its own approval, and a changed name, address, pin or sport needs approval again', async () => {
  const added = await court(live, 'Cricket Net 1', 'cricket', 800, []);
  assert.deepEqual(await missing(live), ['Add a photo for cricket.'], 'courts approved earlier are not asked for photos');
  assert.deepEqual(await publicCourts(live), ['Padel Court A']);
  await db.query('delete from hub_courts where id=$1', [added]);
  assert.equal((await setup(live)).needsApproval, false);

  const padel = (await setup(live)).courts[0].id;
  await db.query(`update hub_owner_profiles set description='New words', contact_number='1', photo_urls='{x.jpg}' where user_id=$1`, [live]);
  await db.query('update hub_courts set slot_price=1200, name=$2 where id=$1', [padel, 'Centre Court']);
  await one('select save_venue_schedule($1,(get_venue_schedule($1)->>$2)::jsonb,$3,$4,false) r', [live, 'hours', '[]', JSON.stringify([{ date: '2099-01-01' }])]);
  assert.deepEqual([await status('hub_owner_profiles', live), await status('hub_courts', padel)], ['APPROVED', 'APPROVED'], 'words, prices, hours and closed dates need no approval');

  for (const change of [`hub_name='Other'`, `location='Other Road'`, `latitude=31.5, longitude=74.3`]) {
    await db.query(`update hub_owner_profiles set ${change} where user_id=$1`, [live]);
    assert.equal(await status('hub_owner_profiles', live), 'DRAFT', change);
    assert.equal(await one('select is_verified from hub_owner_profiles where user_id=$1', [live]), false);
    await db.query('update hub_owner_profiles set is_verified=true where user_id=$1', [live]);
  }
  await db.query(`update hub_courts set sport='football' where id=$1`, [padel]);
  assert.equal(await status('hub_courts', padel), 'DRAFT');
  assert.deepEqual(await publicCourts(live), []);
});

test('an incomplete venue that is already waiting can be sent back but not approved', async () => {
  const [waitingCourt] = (await sheet(waiting)).courts;
  assert.equal((await review(waiting, yes, [{ id: waitingCourt.id, ...yes }])).code, 'INCOMPLETE');
  assert.equal((await review(waiting, no('Please add the map pin.'), [{ id: waitingCourt.id, ...yes }])).success, true);
  assert.deepEqual([(await setup(waiting)).status, (await setup(waiting)).note], ['CHANGES_NEEDED', 'Please add the map pin.']);
});

test('app accounts cannot call the approval functions directly', async () => {
  await db.exec('set role authenticated');
  for (const call of [`submit_venue('${owner}','${draft}')`, `get_venue_review('${draft}')`, `get_venue_setup('${draft}')`]) await assert.rejects(db.query(`select ${call}`), /permission denied/);
  await db.exec('reset role');
});
