process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import test from 'node:test';
import { addUser, migratedDb } from './helpers/migratedDb.js';
import { badgeLabel, notificationRoute } from '../../mobile/utils/notificationRoute.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const captain = id(1), player = id(2), other = id(3), owner = id(4), admin = id(5);
const match = id(10), squad = id(20), direct = id(21);

async function setup() {
  const db = await migratedDb();
  await addUser(db, captain, 'Bilal', ['TEAM_CAPTAIN', 'PLAYER']);
  await addUser(db, player, 'Sana', ['PLAYER']);
  await addUser(db, other, 'Omar', ['PLAYER']);
  await addUser(db, owner, 'Hina', ['HUB_OWNER']);
  await addUser(db, admin, 'Admin', ['ADMIN']);
  await db.query(`insert into matches(id,captain_id,sport,title,date,start_time,venue_name,area,skill_level,total_capacity,open_slots,status)
    values($1,$2,'cricket','Friday Cricket',current_date+5,'18:00','Ground','DHA','intermediate',10,5,'OPEN')`, [match, captain]);
  await db.query(`insert into chat_rooms(id,type,match_id) values($1,'GROUP',$2)`, [squad, match]);
  await db.query(`insert into chat_rooms(id,type) values($1,'DIRECT')`, [direct]);
  for (const user of [captain, player, other]) await db.query('insert into chat_room_members(room_id,user_id) values($1,$2)', [squad, user]);
  for (const user of [captain, player]) await db.query('insert into chat_room_members(room_id,user_id) values($1,$2)', [direct, user]);
  return {
    db,
    send: (room: string, sender: string, body: string) =>
      db.query('insert into chat_messages(room_id,sender_id,body) values($1,$2,$3)', [room, sender, body]),
    inbox: async (user: string) => (await db.query<any>('select get_inbox($1) r', [user])).rows[0].r,
    read: async (room: string, user: string) => (await db.query<any>('select mark_chat_read($1,$2) r', [room, user])).rows[0].r,
  };
}

test('unread messages are counted per chat, grouped into one notification, and cleared by reading', async () => {
  const { db, send, inbox, read } = await setup();
  await send(squad, player, 'Hello');
  await send(squad, player, 'Are we on?');
  await send(squad, other, 'Yes');
  await send(direct, player, 'Private hello');

  const box = await inbox(captain);
  assert.equal(box.unreadMessages, 4);
  assert.deepEqual(box.rooms, { [squad]: 3, [direct]: 1 });
  assert.equal(box.unreadNotifications, 2, 'one notification for each chat');
  const group = box.recent.find((item: any) => item.roomId === squad);
  assert.equal(group.messageCount, 3);
  assert.equal(group.title, 'Friday Cricket');
  assert.equal(group.message, 'Omar: Yes');
  assert.equal(box.recent.find((item: any) => item.roomId === direct).title, 'Sana');

  assert.equal((await inbox(player)).rooms[squad], 1, 'own messages are never unread');
  assert.equal((await inbox(player)).recent.length, 1);

  assert.equal(await read(squad, captain), true);
  const after = await inbox(captain);
  assert.deepEqual(after.rooms, { [direct]: 1 });
  assert.equal(after.unreadNotifications, 1);
  assert.equal((await inbox(player)).rooms[squad], 1, 'reading changes only your own numbers');

  await send(squad, other, 'One more');
  const again = (await inbox(captain)).recent.find((item: any) => item.roomId === squad);
  assert.equal(again.messageCount, 1, 'the count starts again after reading');
  assert.equal((await db.query<any>(`select count(*)::int n from notifications where user_id=$1 and room_id=$2`, [captain, squad])).rows[0].n, 1);
  await db.close();
});

test('replying marks the chat read, and only members can mark it', async () => {
  const { db, send, inbox, read } = await setup();
  await send(squad, player, 'Hello');
  await send(squad, captain, 'Hi');
  assert.equal((await inbox(captain)).unreadMessages, 0);
  assert.equal((await inbox(captain)).unreadNotifications, 0);
  assert.equal(await read(squad, owner), false);
  await db.query('delete from chat_room_members where room_id=$1 and user_id=$2', [squad, other]);
  assert.equal((await inbox(other)).unreadNotifications, 0, 'leaving a chat removes its alert');
  await send(squad, player, 'After Omar left');
  assert.equal((await inbox(other)).unreadNotifications, 0);
  await db.close();
});

test('the owner is told when a venue is approved or declined', async () => {
  const { db, inbox } = await setup();
  await db.query(`insert into hub_owner_profiles(user_id,hub_name,location,court_count) values($1,'Green Arena','DHA',0)`, [owner]);
  for (const [status, type] of [['REJECTED', 'VENUE_REJECTED'], ['APPROVED', 'VENUE_APPROVED']]) {
    const request = (await db.query<any>(`insert into hub_verification_requests(hub_owner_id) values($1) returning id`, [owner])).rows[0].id;
    await db.query('update hub_verification_requests set status=$1 where id=$2', [status, request]);
    const newest = (await inbox(owner)).recent[0];
    assert.equal(newest.type, type);
    assert.match(newest.message, /Green Arena/);
    assert.equal(newest.venueId, owner);
  }
  await db.close();
});

test('app accounts cannot call the inbox functions directly', async () => {
  const { db } = await setup();
  for (const call of [`get_inbox('${captain}')`, `mark_chat_read('${squad}','${captain}')`]) {
    await db.exec('set role authenticated');
    await assert.rejects(db.query(`select ${call}`), /permission denied/);
    await db.exec('reset role; set role service_role');
    await db.query(`select ${call}`);
    await db.exec('reset role');
  }
  await db.close();
});

test('every notification opens a screen, and long numbers stay short', () => {
  const to = (type: string, extra = {}) => notificationRoute({ type, ...extra } as any);
  assert.equal(to('CHAT_MESSAGE', { roomId: 'r' }), '/chat/r');
  assert.equal(to('JOIN_REQUEST_RECEIVED', { matchId: 'm' }), '/captain/join-requests?matchId=m');
  assert.equal(to('JOIN_REQUEST_ACCEPTED', { matchId: 'm' }), '/match/confirmed?matchId=m');
  assert.equal(to('JOIN_REQUEST_REJECTED', { matchId: 'm' }), '/match/request-sent?matchId=m');
  assert.equal(to('MATCH_INVITE', { matchId: 'm' }), '/match/m');
  assert.equal(to('MATCH_PLAYER_LEFT', { matchId: 'm' }), '/match/m');
  assert.equal(to('MATCH_CANCELLED', { matchId: 'm' }), '/match/m');
  assert.equal(to('BOOKING_CREATED', { bookingId: 'b' }), '/bookings/b');
  assert.equal(to('VENUE_APPROVED'), '/hub/verification');
  assert.equal(to('CAPTAIN_ACCESS'), '/captain/dashboard');
  assert.deepEqual([0, 7, 99, 100].map(badgeLabel), [undefined, '7', '99', '99+']);
});
