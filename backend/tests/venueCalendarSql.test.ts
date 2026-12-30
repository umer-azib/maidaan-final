process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { addUser, applyMigrations, migratedDb, migrationFiles } from './helpers/migratedDb.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [owner, captain, player, stranger, courtA, courtB] = [1, 2, 3, 4, 10, 11].map(id);
const LAST = '20261230000009_areas_and_venue_approval.sql';
let db: PGlite;
const one = async (sql: string, args: unknown[] = []) => Object.values((await db.query<any>(sql, args)).rows[0])[0] as any;
/** A Pakistan date this many days from today. */
const day = (n: number) => new Date(Date.now() + 5 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);
const at = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`).toISOString();
const calendar = (date: string, viewer = player, venue = owner) => one('select get_venue_calendar($1,$2,$3) r', [venue, date, viewer]);
const slots = async (date: string, viewer = player, court = courtA) => (await calendar(date, viewer)).courts.find((c: any) => c.id === court).slots as any[];
const clock = (iso: string) => new Date(Date.parse(iso) + 5 * 3600_000).toISOString().slice(11, 16);
const slot = async (date: string, time: string, viewer = player, court = courtA) =>
  (await slots(date, viewer, court)).find((s: any) => new Date(s.startsAt).toISOString() === at(date, time));
/** Books the hours that start at these times. */
const reserve = (user: string, date: string, times: string | string[], match: object | null = null, court = courtA, total = 1000 * [times].flat().length) =>
  one('select reserve_slots($1,$2,$3::timestamptz[],$4,$5) r', [user, court, [times].flat().map((time) => at(date, time)), total, match]);
const details = { title: 'Linked match', format: 'Doubles', area: 'DHA Phase 5', skillLevel: 'beginner', totalCapacity: 4, openSlots: 2, contributionPerPlayer: 300, notes: null };
const hours = (change: Record<number, object> = {}) =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, isOpen: true, opens: '07:00', closes: '23:00', ...change[weekday] }));
const every = (change: object) => hours(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, change])));
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const save = (h = hours(), courts: object[] = [], closed: object[] = [], confirm = false) =>
  one('select save_venue_schedule($1,$2,$3,$4,$5) r', [owner, JSON.stringify(h), JSON.stringify(courts), JSON.stringify(closed), confirm]);
const notices = async (user: string, type: string) => one('select count(*)::int from notifications where user_id=$1 and type=$2', [user, type]);
const cancel = (user: string, booking: string, reason: string | null = null, match = false) => one('select cancel_booking($1,$2,$3,$4) r', [user, booking, reason, match]);

before(async () => {
  const files = migrationFiles(), cut = files.indexOf(LAST);
  db = await migratedDb(files.slice(0, cut));
  await addUser(db, owner, 'Hina', ['HUB_OWNER']);
  await addUser(db, captain, 'Bilal', ['TEAM_CAPTAIN', 'PLAYER']);
  await addUser(db, player, 'Sana', ['PLAYER']);
  await addUser(db, stranger, 'Omar', ['PLAYER']);
  await db.query(`insert into hub_owner_profiles(user_id,hub_name,location,court_count,is_verified,area_id) values($1,'Arena','DHA',2,true,'dha-phase-5')`, [owner]);
  await db.query(`insert into hub_courts(id,hub_owner_id,name,sport,slot_minutes,slot_price) values($1,$3,'Padel A','padel',90,1500),($2,$3,'Padel B','padel',60,null)`, [courtA, courtB, owner]);
  // Two 90-minute bookings and an owner-made slot from before one-hour slots.
  for (const [start, end] of [['10:00', '11:30'], ['11:30', '13:00']])
    assert.equal((await one('select reserve_slot($1,$2,$3,1500,$4) r', [captain, courtA, at(day(3), start), start === '10:00' ? details : null])).success, true, end);
  await db.query(`insert into hub_slots(court_id,starts_at,ends_at,price) values($1,$2,$3,1500)`, [courtA, at(day(1), '17:00'), at(day(1), '18:30')]);
  await applyMigrations(db, files.slice(cut));
});
after(() => db.close());

test('live venues stay live, prices become hourly and old bookings stay valid', async () => {
  const schedule = await one('select get_venue_schedule($1) r', [owner]);
  assert.deepEqual([schedule.hours.length, schedule.hours[0].opens, schedule.hours[0].closes], [7, '07:00', '23:00']);
  assert.deepEqual(schedule.courts.map((c: any) => [c.price, c.hours]), [[1000, null], [null, null]]);
  const old = (await db.query<any>(`select b.status, b.total_minor::int, b.ends_at - b.starts_at = interval '90 minutes' long, m.duration_minutes from venue_bookings b left join matches m on m.booking_id=b.id order by b.starts_at`)).rows;
  assert.deepEqual(old, [{ status: 'CONFIRMED', total_minor: 150000, long: true, duration_minutes: 90 }, { status: 'CONFIRMED', total_minor: 150000, long: true, duration_minutes: null }]);
  const states = (await slots(day(3))).map((s) => `${clock(s.startsAt)} ${s.state}`);
  for (const hour of ['10:00 OPEN_MATCH', '11:00 OPEN_MATCH', '12:00 BOOKED', '13:00 AVAILABLE', '09:00 AVAILABLE']) assert.ok(states.includes(hour), hour);
  assert.equal((await reserve(player, day(3), '11:00')).code, 'SLOT_TAKEN');
  assert.deepEqual((await db.query<any>('select area_id, sub_area_id, approval_status from hub_owner_profiles')).rows, [{ area_id: 'dha', sub_area_id: 'dha-phase-5', approval_status: 'APPROVED' }]);
});

test('slots last one hour, start on the hour and exist on any day up to 60 days ahead', async () => {
  const far = await calendar(day(60));
  assert.equal(far.courts[0].slots.length, 16, '7:00 to 23:00');
  assert.ok(far.courts[0].slots.every((s: any) => s.state === 'AVAILABLE' && s.price === 1000 && Date.parse(s.endsAt) - Date.parse(s.startsAt) === 3600_000));
  assert.deepEqual([far.courts[1].slots.length, far.courts[1].hasPrice], [0, false], 'a court without a price offers nothing');
  for (const date of [day(61), day(-1)]) assert.equal((await calendar(date)).code, 'DATE_OUT_OF_RANGE');
  assert.equal((await slot(day(1), '17:00')).state, 'AVAILABLE', 'an old 90-minute slot does not change the hours');
  // Opening at half past starts with the next full hour.
  await save(every({ opens: '07:30', closes: '09:30' }), [], [], true);
  assert.deepEqual((await slots(day(30))).map((s) => clock(s.startsAt)), ['08:00']);
  await save();
});

test('today, slots that have started say the time passed and cannot be booked', async () => {
  await db.query(`update venue_opening_hours set opens='00:00', closes='24:00' where venue_id=$1`, [owner]);
  const today = await calendar(day(0));
  assert.equal(today.courts[0].slots.length, 24);
  for (const s of today.courts[0].slots) assert.equal(s.state, Date.parse(s.startsAt) <= Date.now() ? 'PASSED' : 'AVAILABLE');
  assert.equal((await reserve(player, day(0), '00:00')).code, 'SLOT_PASSED');
  assert.equal(today.closes, '24:00');
  await save();
});

test('booking 9 to 11 blocks 9, 10 and any overlap, but not 11 to 12', async () => {
  const date = day(10);
  const won = await reserve(player, date, ['10:00', '09:00']);
  assert.equal(won.success, true, JSON.stringify(won));
  assert.deepEqual([won.booking.status, won.booking.provider, won.booking.total_minor, won.booking.upfront_minor], ['CONFIRMED', 'venue', 200000, 0]);
  assert.deepEqual([clock(won.booking.starts_at), clock(won.booking.ends_at)], ['09:00', '11:00']);
  for (const times of ['09:00', '10:00', ['10:00', '11:00'], ['08:00', '09:00'], ['08:00', '09:00', '10:00', '11:00']]) assert.equal((await reserve(captain, date, times)).code, 'SLOT_TAKEN', String(times));
  assert.equal(await one('select count(*)::int from venue_bookings where customer_id=$1 and starts_at=$2', [captain, at(date, '08:00')]), 0, 'all chosen slots or none');
  assert.equal((await reserve(captain, date, '11:00')).success, true);
  // The table itself refuses an overlap, whatever code writes to it.
  const spare = await one(`insert into hub_slots(court_id,starts_at,ends_at,price,is_generated) values($1,$2,$3,1,true) returning id`, [courtA, at(date, '10:00'), at(date, '12:00')]);
  await assert.rejects(db.query(`insert into venue_bookings(slot_id,customer_id,owner_id,venue_name,space_name,location,starts_at,ends_at,status,provider,payment_choice,total_minor,advance_minor,upfront_minor,cancel_before_hours,cancellation_refund,cancel_deadline,hold_expires_at)
    values($1,$2,$3,'x','x','x',$4,$5,'CONFIRMED','venue','FULL',100,0,0,0,'FULL',now(),now())`, [spare, stranger, owner, at(date, '10:00'), at(date, '12:00')]), /venue_bookings_no_overlap/);
});

test('bad choices are refused by the database', async () => {
  const date = day(11);
  for (const [result, code] of [
    [reserve(owner, date, '10:00'), 'OWN_VENUE'], [reserve(player, date, '10:15'), 'INVALID_SLOTS'], [reserve(player, date, '10:30'), 'INVALID_SLOTS'],
    [reserve(player, date, ['10:00', '12:00']), 'NOT_IN_A_ROW'], [reserve(player, date, ['10:00', '10:00']), 'INVALID_SLOTS'], [reserve(player, date, []), 'INVALID_SLOTS'],
    [reserve(player, date, ['10:00', '11:00'], null, courtA, 1000), 'PRICE_CHANGED'], [reserve(player, date, ['22:00', '23:00']), 'SLOT_GONE'],
    [reserve(player, day(62), '10:00'), 'DATE_OUT_OF_RANGE'], [reserve(player, day(61), '10:00'), 'SLOT_GONE'],
  ] as const) assert.equal((await result).code, code);
  assert.ok((await slots(date)).every((s) => s.state === 'AVAILABLE'));
});

test('a booking is private, both sides are told, and cancelling frees every hour', async () => {
  const date = day(14), told = [await notices(owner, 'BOOKING_CREATED'), await notices(player, 'BOOKING_CONFIRMED'), await notices(owner, 'BOOKING_CANCELLED')];
  const won = await reserve(player, date, ['10:00', '11:00']);
  assert.deepEqual([await notices(owner, 'BOOKING_CREATED'), await notices(player, 'BOOKING_CONFIRMED')], [told[0] + 1, told[1] + 1]);
  assert.match(await one(`select message from notifications where booking_id=$1 limit 1`, [won.booking.id]), /10:00 AM to 12:00 PM/);
  const seen = await slot(date, '11:00', stranger);
  assert.deepEqual([seen.state, seen.isMine, seen.bookingId, seen.customerName, seen.matchId], ['BOOKED', false, null, null, null]);
  assert.doesNotMatch(JSON.stringify(await calendar(date, stranger)), /Sana|customer_id/);
  assert.equal((await slot(date, '11:00', player)).isMine, true);
  assert.equal((await slot(date, '11:00', owner)).customerName, 'Sana');
  assert.equal((await cancel(stranger, won.booking.id)).code, 'NOT_FOUND');
  assert.equal((await cancel(player, won.booking.id)).success, true);
  for (const time of ['10:00', '11:00']) assert.equal((await slot(date, time)).state, 'AVAILABLE');
  assert.equal(await notices(owner, 'BOOKING_CANCELLED'), told[2] + 1);
  assert.equal((await cancel(player, won.booking.id)).code, 'BOOKING_CLOSED');
  const again = await reserve(captain, date, '11:00');
  assert.equal(again.success, true, 'the hours can be booked again');
  assert.equal((await cancel(owner, again.booking.id)).code, 'INVALID_REASON');
  assert.equal((await cancel(owner, again.booking.id, 'Court repair')).success, true);
});

test('closing after midnight: late slots belong to the evening before', async () => {
  const date = day(16), next = day(17);
  await save(every({ opens: '18:00', closes: '02:00' }), [], [], true);
  const evening = await slots(date);
  assert.deepEqual(evening.map((s) => clock(s.startsAt)), ['18:00', '19:00', '20:00', '21:00', '22:00', '23:00', '00:00', '01:00']);
  assert.deepEqual(evening.map((s) => s.nextDay), [false, false, false, false, false, false, true, true]);
  const over = await one('select reserve_slots($1,$2,$3::timestamptz[],3000) r', [player, courtA, [at(date, '23:00'), at(next, '00:00'), at(next, '01:00')]]);
  assert.equal(over.success, true, JSON.stringify(over));
  assert.deepEqual((await slots(date)).map((s) => s.state === 'BOOKED'), [false, false, false, false, false, true, true, true]);
  assert.ok((await slots(next)).every((s) => s.state === 'AVAILABLE'), 'the next evening is untouched');
  assert.equal((await reserve(captain, next, '01:00')).code, 'SLOT_TAKEN');
  assert.equal((await reserve(captain, next, '02:00')).code, 'SLOT_GONE', 'closed at 2 AM');
  // Closing that date closes its late hours too, and the hours after midnight still count as inside.
  assert.equal((await save(every({ opens: '18:00', closes: '02:00' }), [], [{ date }])).conflicts[0].reason, 'CLOSED_DATE');
  assert.equal((await save(every({ opens: '18:00', closes: '01:00' }))).conflicts[0].reason, 'OUTSIDE_HOURS');
  await cancel(player, over.booking.id);
  await save(every({ opens: '18:00', closes: '02:00' }), [], [{ date }], true);
  assert.equal((await reserve(captain, next, '00:00')).code, 'SLOT_CLOSED');
  await save(every({ opens: '18:00', closes: '24:00' }), [], [], true);
  assert.equal((await slots(date)).at(-1).endsAt.length > 0 && clock((await slots(date)).at(-1).startsAt), '23:00', 'midnight closing ends with 11 PM to midnight');
  await save(hours(), [], [], true);
});

test('a court can have its own hours', async () => {
  await db.query('update hub_courts set slot_price=700 where id=$1', [courtB]);
  const own = every({ opens: '16:00', closes: '18:00' });
  assert.equal((await save(hours(), [{ id: courtB, hours: own }])).success, true);
  const date = day(21);
  assert.deepEqual([(await slots(date)).length, (await slots(date, player, courtB)).length], [16, 2]);
  assert.equal((await reserve(player, date, '10:00', null, courtB, 700)).code, 'SLOT_GONE');
  assert.equal((await one('select get_venue_schedule($1) r', [owner])).courts[1].hours.length, 7);
  await save(hours(), [{ id: courtB, hours: null }]);
  assert.equal((await slots(date, player, courtB)).length, 16);
});

test('a match takes its time, length and area from the booking and follows it', async () => {
  const date = day(12);
  assert.equal((await reserve(player, date, '08:00', details)).code, 'CAPTAIN_REQUIRED');
  const made = await reserve(captain, date, ['08:00', '09:00'], details);
  const match = (await db.query<any>('select sport,date::text,start_time::text,duration_minutes,venue_name,area_id,sub_area_id,booking_id from matches where id=$1', [made.matchId])).rows[0];
  assert.deepEqual(match, { sport: 'padel', date, start_time: '08:00:00', duration_minutes: 120, venue_name: 'Arena', area_id: 'dha', sub_area_id: 'dha-phase-5', booking_id: made.booking.id });
  for (const time of ['08:00', '09:00']) {
    const seen = await slot(date, time);
    assert.deepEqual([seen.state, seen.spotsLeft, seen.matchId], ['OPEN_MATCH', 2, made.matchId]);
  }
  await one('select create_join_request($1,$2,null) r', [made.matchId, player]);
  await one('select accept_join_request($1,$2) r', [await one('select id from join_requests where match_id=$1', [made.matchId]), captain]);
  assert.equal((await slot(date, '08:00')).spotsLeft, 1, 'joining updates the calendar');
  await one('select update_match_recruitment($1,$2,0) r', [made.matchId, captain]);
  assert.equal((await slot(date, '08:00')).state, 'MATCH_FULL');
  assert.equal(await one('select get_match_booking($1,$2) r', [made.matchId, captain]), made.booking.id);
  assert.equal(await one('select get_match_booking($1,$2) r', [made.matchId, player]), null);
  assert.equal((await one('select create_booking_match($1,$2,$3) r', [captain, made.booking.id, details])).code, 'MATCH_EXISTS');

  const kept = await one(`select close_match($1,$2,'CANCEL') r`, [made.matchId, captain]);
  assert.deepEqual([kept.success, kept.slotReleased, kept.affected], [true, false, [player]]);
  assert.equal((await slot(date, '08:00')).state, 'BOOKED');
  const second = await one('select create_booking_match($1,$2,$3) r', [captain, made.booking.id, details]);
  const freed = await one(`select close_match($1,$2,'CANCEL',true) r`, [second.matchId, captain]);
  assert.deepEqual([freed.slotReleased, freed.venueOwnerId], [true, owner]);
  assert.equal((await slot(date, '09:00')).state, 'AVAILABLE');
});

test('cancelling a booking with a match asks first, then cancels both', async () => {
  const made = await reserve(captain, day(13), '08:00', details);
  await db.query(`insert into match_participants(match_id,player_id) values($1,$2)`, [made.matchId, player]);
  const before = await notices(player, 'MATCH_CANCELLED');
  assert.equal((await cancel(captain, made.booking.id)).code, 'MATCH_LINKED');
  assert.equal(await one('select status from matches where id=$1', [made.matchId]), 'OPEN');
  const done = await cancel(captain, made.booking.id, null, true);
  assert.deepEqual([done.success, done.matchId, done.affected], [true, made.matchId, [player]]);
  assert.equal(await one('select status from matches where id=$1', [made.matchId]), 'CANCELLED');
  assert.equal(await notices(player, 'MATCH_CANCELLED'), before + 1);
});

test('schedule changes warn about bookings and keep them valid', async () => {
  const date = day(20);
  const booked = await reserve(player, date, ['10:00', '11:00']);
  const closed = [{ date, reason: 'Eid' }];
  const warned = await save(hours(), [], closed);
  assert.equal(warned.code, 'SCHEDULE_CONFLICT');
  assert.deepEqual(warned.conflicts.map((c: any) => [c.bookingId, c.reason, c.customerName, c.courtName]), [[booked.booking.id, 'CLOSED_DATE', 'Sana', 'Padel A']]);
  assert.equal((await calendar(date)).isOpen, true, 'nothing is saved before the owner confirms');

  assert.deepEqual(await save(hours(), [], closed, true), { success: true, keptBookings: 1 });
  const shut = await calendar(date);
  assert.deepEqual([shut.isOpen, shut.closedReason], [false, 'Eid']);
  assert.ok(shut.courts[0].slots.every((s: any) => s.state === (s.isMine ? 'BOOKED' : 'CLOSED')));
  assert.equal(shut.courts[0].slots.filter((s: any) => s.isMine).length, 2, 'the booking stays');
  assert.equal((await reserve(captain, date, '13:00')).code, 'SLOT_CLOSED');
  assert.equal((await save(hours(), [], closed)).success, true, 'an accepted clash is not reported again');

  const reasons = async (h: object[]) => (await save(h as any, [], [])).conflicts?.map((c: any) => c.reason);
  assert.equal((await save(hours(), [], [])).success, true);
  assert.ok((await reasons(hours({ [weekday(date)]: { isOpen: false } }))).includes('CLOSED_DAY'));
  assert.ok((await reasons(hours({ [weekday(date)]: { opens: '12:00' } }))).includes('OUTSIDE_HOURS'));
  // A booking outside the new hours is still listed, with its own times.
  assert.equal((await save(hours({ [weekday(date)]: { opens: '12:00' } }), [], [], true)).success, true);
  const list = await slots(date);
  assert.deepEqual([list.filter((s) => s.isMine).length, clock(list[0].startsAt), clock(list[0].endsAt)], [1, '10:00', '12:00']);
  assert.equal((await reserve(captain, date, '11:00')).code, 'SLOT_TAKEN');
  await save(hours(), [], [], true);
  await assert.rejects(save(hours({ 0: { opens: '10:00', closes: '10:00' } })), /check/);
  assert.equal((await save(hours(), [{ id: id(99), hours: null }])).code, 'NOT_FOUND', "another venue's court is refused");
});

test('courts and venues that are not approved stay hidden, and clients cannot call these functions', async () => {
  await db.query(`update hub_courts set approval_status='PENDING' where id=$1`, [courtB]);
  assert.deepEqual((await calendar(day(3))).courts.map((c: any) => c.name), ['Padel A']);
  assert.equal((await calendar(day(3), owner)).courts.length, 2, 'the owner sees every court');
  assert.equal((await reserve(player, day(5), '10:00', null, courtB, 700)).code, 'NOT_FOUND');
  await db.query('update hub_owner_profiles set is_verified=false where user_id=$1', [owner]);
  assert.equal((await calendar(day(3))).code, 'NOT_FOUND');
  assert.equal((await calendar(day(3), owner)).success, true, 'the owner still sees the venue');
  assert.equal((await reserve(player, day(3), '15:00')).code, 'NOT_FOUND');
  await db.exec('set role authenticated');
  await assert.rejects(calendar(day(3)), /permission denied/);
  await assert.rejects(db.query('select * from court_opening_hours'), /permission denied/);
  await db.exec('reset role');
});
