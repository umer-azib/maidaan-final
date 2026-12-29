import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import {
  assertAuthIdentityIsReusable,
  createEmptyIdentityManifest,
  compareExistingRecord,
  DemoSeedCollisionError,
  deterministicDemoUuid,
  existingDemoIdentityIds,
  existingDemoTeamIds,
  inspectAuthIdentities,
  inspectExistingIdentities,
  identityAliases,
  parseAnchorDate,
  plannedJoinRequests,
  plannedMatches,
  reconcileCreateOnly,
} from '../src/demo/persistentSeeder.js';

const databases: PGlite[] = [];
async function database() {
  const db = new PGlite();
  databases.push(db);
  await db.exec('create table seed_rows(id uuid primary key, value text not null)');
  return db;
}

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

describe('persistent demo seeder safeguards', () => {
  it('uses stable UUIDs and has the requested fixture counts', () => {
    assert.equal(deterministicDemoUuid('match-1'), deterministicDemoUuid('match-1'));
    assert.notEqual(deterministicDemoUuid('match-1'), deterministicDemoUuid('match-2'));
    assert.equal(plannedMatches.length, 6);
    assert.deepEqual(new Set(plannedMatches.map((match) => match.sport)), new Set(['football']));
    assert.ok(plannedMatches.every((match) => existingDemoTeamIds[match.team]));
    assert.ok(!Object.values(existingDemoIdentityIds).includes('0a3f23fd-ef05-4bc3-9b46-f35723651a84'));
    assert.ok(plannedMatches.every((match) => existingDemoTeamIds[match.team] === (match.captain === 'captain-1' ? existingDemoTeamIds['team-1'] : existingDemoTeamIds['team-2'])));
    assert.equal(plannedJoinRequests.filter((request) => request.accepted).length, 5);
    assert.equal(plannedJoinRequests.filter((request) => !request.accepted).length, 2);
    assert.throws(() => parseAnchorDate('2020-01-01'), /future/);
  });

  it('is idempotent and skips only an exact existing record', async () => {
    const db = await database();
    const expected = { id: deterministicDemoUuid('idempotency'), value: 'seeded value' };
    const reconcile = () => reconcileCreateOnly('seed-row', expected,
      async () => (await db.query<{ id: string; value: string }>('select id::text,value from seed_rows where id=$1', [expected.id])).rows[0],
      async () => { await db.query('insert into seed_rows(id,value) values($1,$2)', [expected.id, expected.value]); },
    );
    assert.equal(await reconcile(), 'created');
    assert.equal(await reconcile(), 'skipped');
    assert.equal((await db.query<{ count: number }>('select count(*)::int as count from seed_rows')).rows[0].count, 1);
  });

  it('stops on deterministic ID collisions and leaves the pre-existing row untouched', async () => {
    const db = await database();
    const id = deterministicDemoUuid('collision');
    await db.query('insert into seed_rows(id,value) values($1,$2)', [id, 'real value']);
    await assert.rejects(reconcileCreateOnly('seed-row', { id, value: 'demo value' },
      async () => (await db.query<{ id: string; value: string }>('select id::text,value from seed_rows where id=$1', [id])).rows[0],
      async () => { await db.query('insert into seed_rows(id,value) values($1,$2)', [id, 'demo value']); },
    ), DemoSeedCollisionError);
    assert.equal((await db.query<{ value: string }>('select value from seed_rows where id=$1', [id])).rows[0].value, 'real value');
  });

  it('rolls back a partial application transaction after a later collision', async () => {
    const db = await database();
    const firstId = deterministicDemoUuid('partial-first');
    const conflictId = deterministicDemoUuid('partial-conflict');
    await db.query('insert into seed_rows(id,value) values($1,$2)', [conflictId, 'preserved']);
    await db.exec('begin');
    try {
      await reconcileCreateOnly('first', { id: firstId, value: 'new demo record' },
        async () => (await db.query<{ id: string; value: string }>('select id::text,value from seed_rows where id=$1', [firstId])).rows[0],
        async () => { await db.query('insert into seed_rows(id,value) values($1,$2)', [firstId, 'new demo record']); },
      );
      await reconcileCreateOnly('conflict', { id: conflictId, value: 'wrong value' },
        async () => (await db.query<{ id: string; value: string }>('select id::text,value from seed_rows where id=$1', [conflictId])).rows[0],
        async () => { await db.query('insert into seed_rows(id,value) values($1,$2)', [conflictId, 'wrong value']); },
      );
      await db.exec('commit');
      assert.fail('Expected the conflicting second record to stop the transaction.');
    } catch (error) {
      await db.exec('rollback');
      assert.ok(error instanceof DemoSeedCollisionError);
    }
    assert.equal((await db.query<{ count: number }>('select count(*)::int as count from seed_rows where id=$1', [firstId])).rows[0].count, 0);
    assert.equal((await db.query<{ value: string }>('select value from seed_rows where id=$1', [conflictId])).rows[0].value, 'preserved');
  });

  it('never reuses a non-demo Auth identity or a mismatched manifest identity', () => {
    const manifest = createEmptyIdentityManifest();
    const email = 'demo-player@example.test';
    assert.throws(() => assertAuthIdentityIsReusable('player-1', email, {
      id: deterministicDemoUuid('real-account'), email, app_metadata: {},
    }, manifest), DemoSeedCollisionError);

    assert.doesNotThrow(() => assertAuthIdentityIsReusable('player-1', email, {
      id: deterministicDemoUuid('demo-account'), email,
      app_metadata: { maidaan_demo_seed: 'maidaan-persistent-demo-v1:player-1' },
    }, manifest));

    manifest.accounts['player-1'] = { id: deterministicDemoUuid('different-account'), email };
    assert.throws(() => assertAuthIdentityIsReusable('player-1', email, {
      id: deterministicDemoUuid('demo-account'), email,
      app_metadata: { maidaan_demo_seed: 'maidaan-persistent-demo-v1:player-1' },
    }, manifest), DemoSeedCollisionError);
  });

  it('inspects all six Auth emails and reports collisions without returning personal data', () => {
    const manifest = createEmptyIdentityManifest();
    const emails = Object.fromEntries(identityAliases.map((alias) => [alias, `${alias}@example.test`])) as Record<typeof identityAliases[number], string>;
    const identities = inspectAuthIdentities(emails, [
      { id: deterministicDemoUuid('auth-collision'), email: emails['captain-2'], app_metadata: {} },
    ], manifest);
    assert.equal(identities.length, 6);
    assert.deepEqual(identities.filter((item) => item.disposition === 'collision').map((item) => item.alias), ['captain-2']);
    assert.ok(identities.every((item) => !('email' in item) && !('id' in item)));
    assert.equal(identities.filter((item) => item.disposition === 'available').length, 5);
  });

  it('reuses only a marked Auth identity that agrees with the manifest', () => {
    const manifest = createEmptyIdentityManifest();
    const email = 'marked-demo@example.test';
    const id = deterministicDemoUuid('marked-demo');
    const existing = { id, email, app_metadata: { maidaan_demo_seed: 'maidaan-persistent-demo-v1:player-1' } };
    manifest.accounts['player-1'] = { id, email };
    const emails = Object.fromEntries(identityAliases.map((alias) => [alias, alias === 'player-1' ? email : `${alias}@example.test`])) as Record<typeof identityAliases[number], string>;
    const statuses = inspectAuthIdentities(emails, [existing], manifest);
    assert.equal(statuses.find((item) => item.alias === 'player-1')?.disposition, 'reusable-demo');
    assert.equal(statuses.filter((item) => item.disposition === 'available').length, 5);
  });

  it('inspects existing identities using SELECT statements only and excludes admin from demo roles', async () => {
    const statements: string[] = [];
    const rows = [
      { id: deterministicDemoUuid('inspect-player'), name: 'Player One', role: 'PLAYER', account_status: 'ACTIVE', active_roles: ['PLAYER'], has_player_profile: true, has_captain_profile: false, has_hub_owner_profile: false, teams: [] },
      { id: deterministicDemoUuid('inspect-captain'), name: 'Captain One', role: 'TEAM_CAPTAIN', account_status: 'ACTIVE', active_roles: ['TEAM_CAPTAIN'], has_player_profile: false, has_captain_profile: true, has_hub_owner_profile: false, teams: [{ id: deterministicDemoUuid('owned-team'), captainId: deterministicDemoUuid('inspect-captain'), name: 'Existing Team', sport: 'cricket', members: [] }] },
      { id: deterministicDemoUuid('inspect-hub'), name: 'Hub Owner', role: 'HUB_OWNER', account_status: 'ACTIVE', active_roles: ['HUB_OWNER'], has_player_profile: false, has_captain_profile: false, has_hub_owner_profile: true, teams: [] },
      { id: deterministicDemoUuid('inspect-admin'), name: 'Admin', role: 'ADMIN', account_status: 'ACTIVE', active_roles: ['ADMIN'], has_player_profile: false, has_captain_profile: false, has_hub_owner_profile: false, teams: [] },
    ];
    const client = {
      query: async (sql: string) => {
        statements.push(sql);
        assert.match(sql, /^\s*select\b/i);
        assert.doesNotMatch(sql, /email|password|token/i);
        return { rows };
      },
    };

    const accounts = await inspectExistingIdentities(client as never);
    assert.equal(statements.length, 1);
    assert.deepEqual(accounts.map((account) => account.safeDemoRoles), [
      ['PLAYER'], [], ['HUB_OWNER'], [],
    ]);
    assert.ok(accounts.every((account) => !('email' in account)));
  });

  it('classifies missing, exact and conflicting existing records using normalized PostgreSQL values', () => {
    const expected = { id: deterministicDemoUuid('row-check'), title: 'Demo fixture', date: '2027-01-02', start_time: '08:00', status: 'PENDING', starts_at: '2027-01-02T10:00:00+05:00' };
    assert.equal(compareExistingRecord(expected, undefined), 'missing');
    assert.equal(compareExistingRecord(expected, { ...expected, date: new Date('2027-01-02T00:00:00.000Z'), start_time: '08:00:00', starts_at: new Date('2027-01-02T05:00:00.000Z') }), 'exact-match');
    assert.equal(compareExistingRecord(expected, { ...expected, status: 'ACCEPTED' }, { acceptedValues: { status: ['ACCEPTED'] } }), 'exact-match');
    assert.equal(compareExistingRecord(expected, { ...expected, title: 'different' }), 'conflicting-data');
    assert.equal(compareExistingRecord(expected, { ...expected, status: 'CANCELLED' }, { acceptedValues: { status: ['ACCEPTED'] } }), 'conflicting-data');
    assert.equal(compareExistingRecord(expected, { ...expected, start_time: '09:00:00' }), 'conflicting-data');
  });
});
