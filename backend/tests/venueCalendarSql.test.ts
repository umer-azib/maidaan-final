process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { addUser, applyMigrations, migratedDb, migrationFiles } from './helpers/migratedDb.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [owner, captain, player, stranger, courtA, courtB] = [1, 2, 3, 4, 10, 11].map(id);
const CALENDAR = '20261230000006_venue_calendar.sql';
let db: PGlite;
const one = async (sql: string, args: unknown[] = []) => Object.values((await db.query<any>(sql, args)).rows[0])[0] as any;
/** A Pakistan date this many days from today. */
const day = (n: number) => new Date(Date.now() + 5 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);
const at = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`).toISOString();
const calendar = (date: string, viewer = player, venue = owner) => one('select get_venue_calendar($1,$2,$3) r', [venue, date, viewer]);
const slot = async (date: string, time: string, viewer = player, court = courtA) =>
  (await calendar(date, viewer)).courts.find((c: any) => c.id === court).slots.find((s: any) => new Date(s.startsAt).toISOString() === at(date, time));
const reserve = (user: string, date: string, time: string, match: object | null = null, court = courtA, price = 1000) =>
  one('select reserve_slot($1,$2,$3,$4,$5) r', [user, court, at(date, time), price, match]);
const details = { title: 'Linked match', format: 'Doubles', area: 'DHA', skillLevel: 'beginner', totalCapacity: 4, openSlots: 2, contributionPerPlayer: 300, notes: null };
const hours = (change: Record<number, object> = {}) =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, isOpen: true, opens: '07:00', closes: '23:00', ...change[weekday] }));
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const save = (h = hours(), courts: object[] = [], closed: object[] = [], confirm = false) =>
  one('select save_venue_schedule($1,$2,$3,$4,$5) r', [owner, JSON.stringify(h), JSON.stringify(courts), JSON.stringify(closed), confirm]);
const notices = async (user: string, type: string) => one('select count(*)::int from notifications where user_id=$1 and type=$2', [user, type]);

before(async () => {
  const files = migrationFiles(), cut = files.indexOf(CALENDAR);
  db = await migratedDb(files.slice(0, cut));
  await addUser(db, owner, 'Hina', ['HUB_OWNER']);
  await addUser(db, captain, 'Bilal', ['TEAM_CAPTAIN', 'PLAYER']);
  await addUser(db, player, 'Sana', ['PLAYER']);
  await addUser(db, stranger, 'Omar', ['PLAYER']);
  await db.query(`insert into hub_owner_profiles(user_id,hub_name,location,court_count,is_verified) values($1,'Arena','DHA',2,true)`, [owner]);
  await db.query(`insert into hub_courts(id,hub_owner_id,name,sport) values($1,$3,'Padel A','padel'),($2,$3,'Padel B','padel')`, [courtA, courtB, owner]);
  // An older slot decides the length and price of its court.
  await db.query(`insert into hub_slots(court_id,starts_at,ends_at,price) values($1,$2,$3,1000)`, [courtA, at(day(1), '17:00'), at(day(1), '18:30')]);
  await applyMigrations(db, files.slice(cut));
});
after(() => db.close());

test('existing courts keep their slot length and price, and venues get opening hours', async () => {
  const schedule = await one('select get_venue_schedule($1) r', [owner]);
  assert.equal(schedule.hours.length, 7);
  assert.deepEqual([schedule.hours[0].opens, schedule.hours[0].closes], ['07:00', '23:00']);
  assert.deepEqual(schedule.courts.map((c: any) => [c.slotMinutes, c.price]), [[90, 1000], [60, null]]);
});

test('slots come from the opening hours on any day up to 60 days ahead', async () => {
  const far = await calendar(day(60));
  assert.equal(far.courts[0].slots.length, 10, '7:00 to 23:00 in 90-minute slots');
  assert.ok(far.courts[0].slots.every((s: any) => s.state === 'AVAILABLE' && s.price === 1000));
  assert.deepEqual([far.courts[1].slots.length, far.courts[1].hasPrice], [0, false], 'a court without a price offers nothing');
  for (const date of [day(61), day(-1)]) assert.equal((await calendar(date)).code, 'DATE_OUT_OF_RANGE');
  // The owner's own 17:00 slot replaces the two generated slots it overlaps.
  const tomorrow = (await calendar(day(1))).courts[0].slots.map((s: any) => new Date(Date.parse(s.startsAt) + 5 * 3600_000).toISOString().slice(11, 16));
  assert.ok(tomorrow.includes('17:00') && !tomorrow.includes('16:00') && !tomorrow.includes('17:30'));
  assert.equal(await one('select count(*)::int from hub_slots'), 1, 'looking at the calendar stores nothing');
});

test('today, slots that have started say the time passed and cannot be booked', async () => {
  await db.query(`update venue_opening_hours set opens='00:00', closes='24:00' where venue_id=$1`, [owner]);
  const today = await calendar(day(0));
  const now = Date.now();
  for (const s of today.courts[0].slots) assert.equal(s.state, Date.parse(s.startsAt) <= now ? 'PASSED' : 'AVAILABLE');
  const first = today.courts[0].slots[0];
  if (first.state === 'PASSED') assert.equal((await reserve(player, day(0), '00:00')).code, 'SLOT_PASSED');
  assert.equal(today.closes, '24:00');
  await save();
});

test('booking a slot: private, one winner, owner and customer are told', async () => {
  const date = day(10);
  assert.equal((await reserve(owner, date, '10:00')).code, 'OWN_VENUE');
  assert.equal((await reserve(player, date, '10:15')).code, 'SLOT_GONE');
  assert.equal((await reserve(player, date, '10:00', null, courtA, 1)).code, 'PRICE_CHANGED');
  assert.equal((await reserve(player, day(61), '10:00')).code, 'DATE_OUT_OF_RANGE');
  const won = await reserve(player, date, '10:00');
  assert.equal(won.success, true, JSON.stringify(won));
  assert.deepEqual([won.booking.status, won.booking.provider, won.booking.total_minor, won.booking.upfront_minor], ['CONFIRMED', 'venue', 100000, 0]);
  assert.equal((await reserve(captain, date, '10:00')).code, 'SLOT_TAKEN');
  assert.deepEqual([await notices(owner, 'BOOKING_CREATED'), await notices(player, 'BOOKING_CONFIRMED')], [1, 1]);

  const seen = await slot(date, '10:00', stranger);
  assert.deepEqual([seen.state, seen.isMine, seen.bookingId, seen.customerName, seen.matchId], ['BOOKED', false, null, null, null]);
  assert.doesNotMatch(JSON.stringify(await calendar(date, stranger)), /Sana|customer_id/);
  assert.equal((await slot(date, '10:00', player)).isMine, true);
  assert.equal((await slot(date, '10:00', owner)).customerName, 'Sana');

  assert.equal((await one('select cancel_booking($1,$2,null) r', [stranger, won.booking.id])).code, 'NOT_FOUND');
  assert.equal((await one('select cancel_booking($1,$2,null) r', [player, won.booking.id])).success, true);
  assert.equal((await slot(date, '10:00')).state, 'AVAILABLE');
  assert.equal(await notices(owner, 'BOOKING_CANCELLED'), 1);
  assert.equal((await one('select cancel_booking($1,$2,null) r', [player, won.booking.id])).code, 'BOOKING_CLOSED');
  assert.equal((await reserve(captain, date, '10:00')).success, true, 'the slot can be booked again');
});

test("the owner's own slots can be booked too", async () => {
  const won = await reserve(player, day(1), '17:00');
  assert.equal(won.success, true, JSON.stringify(won));
  assert.equal((await one('select cancel_booking($1,$2,$3) r', [owner, won.booking.id, null])).code, 'INVALID_REASON');
  assert.equal((await one('select cancel_booking($1,$2,$3) r', [owner, won.booking.id, 'Court repair'])).success, true);
  assert.equal((await slot(day(1), '17:00')).state, 'AVAILABLE');
});

test('a match linked to a slot shows its open spots and follows the slot', async () => {
  const date = day(12);
  assert.equal((await reserve(player, date, '08:30', details)).code, 'CAPTAIN_REQUIRED');
  assert.equal((await slot(date, '08:30')).state, 'AVAILABLE', 'nothing is booked when the match is refused');
  const made = await reserve(captain, date, '08:30', details);
  const match = (await db.query<any>('select sport,title,date::text,start_time::text,venue_name,booking_id from matches where id=$1', [made.matchId])).rows[0];
  assert.deepEqual(match, { sport: 'padel', title: 'Linked match', date, start_time: '08:30:00', venue_name: 'Arena', booking_id: made.booking.id });
  let seen = await slot(date, '08:30');
  assert.deepEqual([seen.state, seen.spotsLeft, seen.matchId], ['OPEN_MATCH', 2, made.matchId]);

  const request = await one('select create_join_request($1,$2,null) r', [made.matchId, player]);
  const requestId = request.request?.id ?? request.id ?? (await one('select id from join_requests where match_id=$1', [made.matchId]));
  await one('select accept_join_request($1,$2) r', [requestId, captain]);
  assert.equal((await slot(date, '08:30')).spotsLeft, 1, 'joining updates the calendar');
  await one('select update_match_recruitment($1,$2,0) r', [made.matchId, captain]);
  assert.equal((await slot(date, '08:30')).state, 'MATCH_FULL');

  assert.equal(await one('select get_match_booking($1,$2) r', [made.matchId, captain]), made.booking.id);
  assert.equal(await one('select get_match_booking($1,$2) r', [made.matchId, player]), null);
  assert.equal((await one('select create_booking_match($1,$2,$3) r', [captain, made.booking.id, details])).code, 'MATCH_EXISTS');

  // Cancelling the match but keeping the court, then a new match in the same slot.
  const kept = await one(`select close_match($1,$2,'CANCEL') r`, [made.matchId, captain]);
  assert.deepEqual([kept.success, kept.slotReleased, kept.affected], [true, false, [player]]);
  assert.equal((await slot(date, '08:30')).state, 'BOOKED');
  const second = await one('select create_booking_match($1,$2,$3) r', [captain, made.booking.id, details]);
  assert.equal(second.success, true);
  const freed = await one(`select close_match($1,$2,'CANCEL',true) r`, [second.matchId, captain]);
  assert.deepEqual([freed.slotReleased, freed.venueOwnerId], [true, owner]);
  assert.equal((await slot(date, '08:30')).state, 'AVAILABLE');
});

test('cancelling a booking with a match asks first, then cancels both', async () => {
  const made = await reserve(captain, day(13), '08:30', details);
  await db.query(`insert into match_participants(match_id,player_id) values($1,$2)`, [made.matchId, player]);
  const before = await notices(player, 'MATCH_CANCELLED');
  assert.equal((await one('select cancel_booking($1,$2,null) r', [captain, made.booking.id])).code, 'MATCH_LINKED');
  assert.equal(await one('select status from matches where id=$1', [made.matchId]), 'OPEN');
  const done = await one('select cancel_booking($1,$2,null,true) r', [captain, made.booking.id]);
  assert.deepEqual([done.success, done.matchId, done.affected], [true, made.matchId, [player]]);
  assert.equal(await one('select status from matches where id=$1', [made.matchId]), 'CANCELLED');
  assert.equal(await notices(player, 'MATCH_CANCELLED'), before + 1);
});

test('schedule changes warn about bookings and keep them valid', async () => {
  const date = day(20), court = { id: courtA, slotMinutes: 90, price: 1000 };
  const booked = await reserve(player, date, '10:00');
  const closed = [{ date, reason: 'Eid' }];
  const warned = await save(hours(), [court], closed);
  assert.equal(warned.code, 'SCHEDULE_CONFLICT');
  assert.deepEqual(warned.conflicts.map((c: any) => [c.bookingId, c.reason, c.customerName, c.courtName]), [[booked.booking.id, 'CLOSED_DATE', 'Sana', 'Padel A']]);
  assert.equal((await calendar(date)).isOpen, true, 'nothing is saved before the owner confirms');

  assert.deepEqual(await save(hours(), [court], closed, true), { success: true, keptBookings: 1 });
  const shut = await calendar(date);
  assert.deepEqual([shut.isOpen, shut.closedReason], [false, 'Eid']);
  assert.ok(shut.courts[0].slots.every((s: any) => s.state === (s.isMine ? 'BOOKED' : 'CLOSED')));
  assert.equal(shut.courts[0].slots.filter((s: any) => s.isMine).length, 1, 'the booking stays');
  assert.equal((await reserve(captain, date, '13:00')).code, 'SLOT_CLOSED');
  assert.equal((await save(hours(), [court], closed)).success, true, 'an accepted clash is not reported again');

  const reasons = async (h: object[], courts: object[]) => (await save(h as any, courts, [])).conflicts?.map((c: any) => c.reason);
  assert.equal((await save(hours(), [court], [])).success, true);
  assert.ok((await reasons(hours({ [weekday(date)]: { isOpen: false } }), [court])).includes('CLOSED_DAY'));
  assert.ok((await reasons(hours({ [weekday(date)]: { opens: '12:00' } }), [court])).includes('OUTSIDE_HOURS'));
  assert.ok((await reasons(hours(), [{ ...court, slotMinutes: 60 }])).includes('SLOT_LENGTH'));

  // Shorter, dearer slots: the booking keeps its time and price, and nothing overlaps it.
  assert.equal((await save(hours(), [{ id: courtA, slotMinutes: 60, price: 1500 }], [], true)).success, true);
  const slots = (await calendar(date)).courts[0].slots;
  const mine = slots.find((s: any) => s.isMine);
  assert.deepEqual([mine.price, Date.parse(mine.endsAt) - Date.parse(mine.startsAt)], [1000, 90 * 60_000]);
  for (const s of slots) if (s !== mine) assert.ok(Date.parse(s.endsAt) <= Date.parse(mine.startsAt) || Date.parse(s.startsAt) >= Date.parse(mine.endsAt));
  assert.ok(slots.some((s: any) => s.price === 1500));
  await assert.rejects(save(hours({ 0: { opens: '10:00', closes: '09:00' } })), /check/);
  assert.equal((await save(hours(), [{ id: id(99), slotMinutes: 60, price: 5 }])).code, 'NOT_FOUND', "another venue's court is refused");
});

test('unverified venues stay hidden, and clients cannot call these functions', async () => {
  await db.query('update hub_owner_profiles set is_verified=false where user_id=$1', [owner]);
  assert.equal((await calendar(day(3))).code, 'NOT_FOUND');
  assert.equal((await calendar(day(3), owner)).success, true, 'the owner still sees the venue');
  assert.equal((await reserve(player, day(3), '10:00')).code, 'NOT_FOUND');
  await db.exec('set role authenticated');
  await assert.rejects(calendar(day(3)), /permission denied/);
  await assert.rejects(db.query('select * from venue_opening_hours'), /permission denied/);
  await db.exec('reset role');
});
