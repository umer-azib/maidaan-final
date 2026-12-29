import { resolve } from 'node:path';
import dotenv from 'dotenv';
import type { PoolClient, QueryResultRow } from 'pg';
import {
  dateAtOffset,
  DemoSeedCollisionError,
  deterministicDemoUuid,
  compareExistingRecord,
  existingDemoIdentityIds,
  existingDemoTeamIds,
  identityAliases,
  inspectExistingIdentities,
  parseAnchorDate,
  plannedJoinRequests,
  plannedMatches,
  reconcileCreateOnly,
  type DemoIdentity,
  type IdentityAlias,
} from '../src/demo/persistentSeeder.js';
import {
  closeDemoSeedPool,
  createDemoSeedPool,
  getDemoSeedDatabaseMetadata,
  withDemoSeedReadOnlyTransaction,
  withDemoSeedTransaction,
  type DemoSeedQueryClient,
} from '../src/demo/postgres.js';

dotenv.config({
  path: process.env.DEMO_SEED_ENV_FILE || resolve(__dirname, '../.env'),
  quiet: true,
});

const requiredColumns: Record<string, string[]> = {
  profiles: ['id', 'name', 'email', 'role', 'onboarding_completed', 'account_status'],
  user_roles: ['user_id', 'role', 'status'],
  player_profiles: ['user_id', 'preferred_sports', 'skill_level', 'primary_location'],
  captain_profiles: ['user_id', 'team_name', 'sports', 'skill_level', 'primary_location'],
  hub_owner_profiles: ['user_id', 'hub_name', 'sports', 'location', 'court_count', 'is_verified'],
  teams: ['id', 'captain_id', 'name', 'sport', 'skill_level', 'area'],
  team_members: ['id', 'team_id', 'user_id', 'member_role', 'status'],
  matches: ['id', 'captain_id', 'team_id', 'sport', 'title', 'date', 'start_time', 'venue_name', 'area', 'skill_level', 'total_capacity', 'open_slots', 'status'],
  join_requests: ['id', 'match_id', 'player_id', 'status', 'message'],
  match_participants: ['id', 'match_id', 'player_id'],
  notifications: ['id', 'user_id', 'type', 'title', 'message', 'match_id', 'join_request_id'],
  chat_rooms: ['id', 'type', 'match_id'],
  chat_room_members: ['id', 'room_id', 'user_id'],
  hub_courts: ['id', 'hub_owner_id', 'name', 'sport', 'status'],
  hub_slots: ['id', 'court_id', 'starts_at', 'ends_at', 'price', 'status'],
};

function readConfig() {
  const metadata = getDemoSeedDatabaseMetadata(process.env);
  const anchorDate = parseAnchorDate(process.env.DEMO_SEED_ANCHOR_DATE);
  if (!process.env.DEMO_SEED_DATABASE_CA_CERT_PATH?.trim()) {
    throw new Error('A verified Supabase database CA certificate path must be configured for demo seeding.');
  }
  return { metadata, anchorDate };
}

function assertSchema(rows: QueryResultRow[]): void {
  const privilegeFailures = rows.filter((row) => row.table_name === '__privilege' && row.present !== true);
  if (privilegeFailures.length) {
    throw new Error('The configured database role lacks one or more narrowly required seeder table privileges.');
  }
  const missing = rows.filter((row) => row.present !== true).map((row) => `${row.table_name}.${row.column_name}`);
  if (missing.length) throw new Error(`Required Maidaan schema is incomplete (${missing.join(', ')}).`);
  const functions = rows.filter((row) => row.table_name === '__function');
  if (functions.length !== 2 || functions.some((row) => row.present !== true || row.executable !== true)) {
    throw new Error('Required Maidaan RPC functions are missing or not executable by the configured database role.');
  }
  if (functions.some((row) => row.secure !== true)) {
    throw new Error('A required Maidaan SECURITY DEFINER RPC is missing its restricted search_path.');
  }
}

const schemaQuery = `
  with required(table_name, column_name) as (
    select * from (values ${Object.entries(requiredColumns).flatMap(([table, columns]) => columns.map((column) => `('${table}','${column}')`)).join(',')}) as x(table_name,column_name)
  ), column_checks as (
    select r.table_name,r.column_name,(c.column_name is not null) as present,false as executable,false as secure
    from required r left join information_schema.columns c
      on c.table_schema='public' and c.table_name=r.table_name and c.column_name=r.column_name
  ), function_checks as (
    select '__function'::text as table_name, f.signature as column_name,
      (to_regprocedure(f.signature) is not null) as present,
      coalesce(has_function_privilege(current_user,to_regprocedure(f.signature),'EXECUTE'),false) as executable,
      coalesce(p.prosecdef
        and replace(array_to_string(p.proconfig,','),' ','') like '%search_path=public,pg_temp%'
        and case f.signature
          when 'public.accept_join_request(uuid,uuid)' then
            p.prosrc like '%public.user_roles%' and p.prosrc like '%public.match_participants%' and p.prosrc like '%public.notifications%'
          when 'public.find_or_create_direct_chat(uuid,uuid)' then
            p.prosrc like '%public.chat_rooms%' and p.prosrc like '%public.chat_room_members%'
          else false end,
        false) as secure
    from (values ('public.accept_join_request(uuid,uuid)'),('public.find_or_create_direct_chat(uuid,uuid)')) f(signature)
    left join pg_proc p on p.oid=to_regprocedure(f.signature)
  ), database_check as (
    select '__identity'::text as table_name,current_database() as column_name,
      (current_database()=$1 and inet_server_port()=5432) as present,true as executable,true as secure
  ), permission_checks as (
    select '__privilege'::text as table_name,p.table_name||':'||p.privilege as column_name,
      coalesce(has_table_privilege(current_user,to_regclass('public.'||p.table_name),p.privilege),false) as present,true as executable,true as secure
    from (values
      ('profiles','SELECT'),('profiles','INSERT'),('user_roles','SELECT'),('user_roles','INSERT'),
      ('player_profiles','SELECT'),('player_profiles','INSERT'),('captain_profiles','SELECT'),('captain_profiles','INSERT'),
      ('hub_owner_profiles','SELECT'),('hub_owner_profiles','INSERT'),('teams','SELECT'),('teams','INSERT'),
      ('team_members','SELECT'),('team_members','INSERT'),('matches','SELECT'),('matches','INSERT'),
      ('join_requests','SELECT'),('join_requests','INSERT'),('match_participants','SELECT'),
      ('notifications','SELECT'),('notifications','INSERT'),('chat_rooms','SELECT'),('chat_rooms','INSERT'),
      ('chat_room_members','SELECT'),('chat_room_members','INSERT'),('hub_courts','SELECT'),('hub_courts','INSERT'),
      ('hub_slots','SELECT'),('hub_slots','INSERT')
    ) p(table_name,privilege)
    union all
    select '__privilege','current_role_bypasses_rls',coalesce(bool_or(rolsuper or rolbypassrls),false),true,true
    from pg_roles where rolname=current_user
  ), constraint_checks as (
    select '__constraint'::text as table_name,required.constraint_name as column_name,
      (actual.oid is not null) as present,true as executable,true as secure
    from (values
      ('profiles','profiles_pkey'),('user_roles','user_roles_pkey'),('player_profiles','player_profiles_pkey'),
      ('captain_profiles','captain_profiles_pkey'),('hub_owner_profiles','hub_owner_profiles_pkey'),
      ('teams','teams_pkey'),('team_members','team_members_pkey'),('matches','matches_pkey'),
      ('join_requests','join_requests_pkey'),('match_participants','match_participants_pkey'),
      ('notifications','notifications_pkey'),('chat_rooms','chat_rooms_pkey'),('chat_room_members','chat_room_members_pkey'),
      ('hub_courts','hub_courts_pkey'),('hub_slots','hub_slots_pkey'),
      ('user_roles','user_roles_user_role_unique'),
      ('team_members','uq_team_members_team_user'),
      ('join_requests','uq_join_requests_match_player'),
      ('match_participants','uq_match_participants_match_player'),
      ('chat_rooms','chk_chat_rooms_type_match'),
      ('chat_room_members','uq_chat_room_members_room_user'),
      ('hub_courts','uq_hub_courts_owner_name'),
      ('hub_slots','hub_slots_no_overlap')
    ) required(table_name,constraint_name)
    left join pg_class relation on relation.relname=required.table_name
    left join pg_namespace ns on ns.oid=relation.relnamespace and ns.nspname='public'
    left join pg_constraint actual on ns.nspname='public' and actual.conrelid=relation.oid and actual.conname=required.constraint_name
  ), foreign_key_checks as (
    select '__foreign_key'::text as table_name,
      required.source_table||'.'||required.source_column||'->'||required.target_schema||'.'||required.target_table||'.'||required.target_column as column_name,
      exists(
        select 1 from pg_constraint fk
        cross join lateral unnest(fk.conkey) with ordinality as source_key(attnum,ord)
        cross join lateral unnest(fk.confkey) with ordinality as target_key(attnum,ord)
        join pg_attribute source_attribute on source_attribute.attrelid=fk.conrelid and source_attribute.attnum=source_key.attnum
        join pg_attribute target_attribute on target_attribute.attrelid=fk.confrelid and target_attribute.attnum=target_key.attnum
        where fk.contype='f'
          and fk.conrelid=to_regclass('public.'||required.source_table)
          and fk.confrelid=to_regclass(required.target_schema||'.'||required.target_table)
          and source_key.ord=target_key.ord
          and source_attribute.attname=required.source_column
          and target_attribute.attname=required.target_column
      ) as present,true as executable,true as secure
    from (values
      ('profiles','id','auth','users','id'),
      ('user_roles','user_id','public','profiles','id'),
      ('player_profiles','user_id','public','profiles','id'),
      ('captain_profiles','user_id','public','profiles','id'),
      ('hub_owner_profiles','user_id','public','profiles','id'),
      ('teams','captain_id','public','profiles','id'),
      ('team_members','team_id','public','teams','id'),('team_members','user_id','public','profiles','id'),
      ('matches','captain_id','public','profiles','id'),('matches','team_id','public','teams','id'),
      ('join_requests','match_id','public','matches','id'),('join_requests','player_id','public','profiles','id'),
      ('match_participants','match_id','public','matches','id'),('match_participants','player_id','public','profiles','id'),
      ('notifications','user_id','public','profiles','id'),('notifications','match_id','public','matches','id'),
      ('notifications','join_request_id','public','join_requests','id'),
      ('chat_rooms','match_id','public','matches','id'),('chat_room_members','room_id','public','chat_rooms','id'),
      ('chat_room_members','user_id','public','profiles','id'),('hub_courts','hub_owner_id','public','hub_owner_profiles','user_id'),
      ('hub_slots','court_id','public','hub_courts','id')
    ) required(source_table,source_column,target_schema,target_table,target_column)
  ), index_checks as (
    select '__index'::text as table_name,'uq_chat_rooms_match_group'::text as column_name,
      exists(select 1 from pg_indexes where schemaname='public' and indexname='uq_chat_rooms_match_group') as present,true as executable,true as secure
  ) select * from column_checks union all select * from function_checks union all select * from database_check union all select * from permission_checks union all select * from constraint_checks union all select * from foreign_key_checks union all select * from index_checks`;

const identityRoles: Record<IdentityAlias, DemoIdentity['role']> = {
  'player-1': 'PLAYER',
  'player-2': 'PLAYER',
  'captain-1': 'TEAM_CAPTAIN',
  'captain-2': 'TEAM_CAPTAIN',
  'hub-owner-1': 'HUB_OWNER',
  'hub-owner-2': 'HUB_OWNER',
};

async function resolveExistingIdentities(client: DemoSeedQueryClient): Promise<Record<IdentityAlias, DemoIdentity>> {
  const ids = [...new Set(Object.values(existingDemoIdentityIds))];
  const result = await client.query<{
    id: string;
    name: string;
    account_status: string;
    active_roles: string[];
    has_player_profile: boolean;
    has_captain_profile: boolean;
    has_hub_owner_profile: boolean;
    hub_owner_verified: boolean;
    has_active_team_membership: boolean;
  }>(`
    select p.id::text,p.name,p.account_status,
      coalesce(array_agg(distinct ur.role) filter (where ur.status='ACTIVE'),array[]::text[]) as active_roles,
      exists(select 1 from public.player_profiles pp where pp.user_id=p.id) as has_player_profile,
      exists(select 1 from public.captain_profiles cp where cp.user_id=p.id) as has_captain_profile,
      exists(select 1 from public.hub_owner_profiles hp where hp.user_id=p.id) as has_hub_owner_profile,
      coalesce((select hp.is_verified from public.hub_owner_profiles hp where hp.user_id=p.id),false) as hub_owner_verified,
      exists(select 1 from public.team_members tm where tm.user_id=p.id and tm.status='ACTIVE') as has_active_team_membership
    from public.profiles p
    left join public.user_roles ur on ur.user_id=p.id
    where p.id=any($1::uuid[])
    group by p.id,p.name,p.account_status
  `, [ids]);
  const rows = new Map(result.rows.map((row) => [row.id, row]));
  const identities = {} as Record<IdentityAlias, DemoIdentity>;
  for (const alias of identityAliases) {
    const id = existingDemoIdentityIds[alias];
    const row = rows.get(id);
    const role = identityRoles[alias];
    const hasSubtype = role === 'PLAYER' ? row?.has_player_profile : role === 'TEAM_CAPTAIN' ? row?.has_captain_profile : row?.has_hub_owner_profile;
    if (!row || row.account_status !== 'ACTIVE' || !row.active_roles.includes(role) || !hasSubtype || row.active_roles.includes('ADMIN') || (role === 'PLAYER' && row.has_active_team_membership)) {
      throw new DemoSeedCollisionError(`existing-identity:${alias}`);
    }
    identities[alias] = { alias, id, role, name: row.name, activeRoles: row.active_roles, hubOwnerVerified: row.hub_owner_verified };
  }
  return identities;
}

interface ExistingTeamRelationship {
  id: string;
  captainId: string;
  captainName: string;
  name: string;
  sport: string;
  members: Array<{ id: string; name: string; role: string; status: string }>;
  matches: Array<{ id: string; title: string; date: string; sport: string; status: string }>;
}

async function inspectExistingTeams(
  client: DemoSeedQueryClient,
  identities: Record<IdentityAlias, DemoIdentity>,
): Promise<Record<'team-1' | 'team-2', ExistingTeamRelationship>> {
  const expectedOwners = { 'team-1': identities['captain-1'], 'team-2': identities['captain-2'] };
  const result = await client.query<ExistingTeamRelationship>(`
    select t.id::text,t.captain_id::text as "captainId",captain.name as "captainName",t.name,t.sport,
      coalesce(jsonb_agg(distinct jsonb_build_object('id',member.id::text,'name',member.name,'role',tm.member_role,'status',tm.status))
        filter (where tm.id is not null),'[]'::jsonb) as members,
      coalesce((select jsonb_agg(jsonb_build_object('id',m.id::text,'title',m.title,'date',m.date::text,'sport',m.sport,'status',m.status)
        order by m.date,m.start_time) from public.matches m where m.team_id=t.id),'[]'::jsonb) as matches
    from public.teams t
    join public.profiles captain on captain.id=t.captain_id
    left join public.team_members tm on tm.team_id=t.id
    left join public.profiles member on member.id=tm.user_id
    where t.id=any($1::uuid[])
    group by t.id,captain.name
  `, [Object.values(existingDemoTeamIds)]);
  const byId = new Map(result.rows.map((row) => [row.id, row]));
  const teams = {} as Record<'team-1' | 'team-2', ExistingTeamRelationship>;
  for (const key of ['team-1', 'team-2'] as const) {
    const team = byId.get(existingDemoTeamIds[key]);
    if (!team || team.captainId !== expectedOwners[key].id || team.sport !== 'football') {
      throw new DemoSeedCollisionError(`existing-team:${key}`);
    }
    teams[key] = team;
  }
  return teams;
}

function stableId(key: string): string { return deterministicDemoUuid(key); }

type ComparisonItem = { category: string; key: string; status: 'missing' | 'exact-match' | 'conflicting-data' };

async function compareRow(
  client: DemoSeedQueryClient,
  category: string,
  key: string,
  sql: string,
  values: readonly unknown[],
  expected: Record<string, unknown>,
  ignoreFields: readonly string[] = [],
  acceptedValues?: Record<string, readonly unknown[]>,
): Promise<ComparisonItem> {
  const result = await client.query<Record<string, unknown>>(sql, values);
  if (result.rows.length > 1) return { category, key, status: 'conflicting-data' };
  return {
    category,
    key,
    status: compareExistingRecord(expected, result.rows[0], { ignoreFields, acceptedValues }),
  };
}

async function unresolvedStableRecord(
  client: DemoSeedQueryClient,
  category: string,
  key: string,
  sql: string,
  values: readonly unknown[],
): Promise<ComparisonItem> {
  const found = await client.query(sql, values);
  return { category, key, status: found.rows.length ? 'conflicting-data' : 'missing' };
}

async function inspectPlannedRecords(
  client: DemoSeedQueryClient,
  identities: Record<IdentityAlias, DemoIdentity>,
  existingTeams: Record<'team-1' | 'team-2', ExistingTeamRelationship>,
  anchorDate: string,
): Promise<ComparisonItem[]> {
  const comparisons: ComparisonItem[] = [];
  const add = (...items: ComparisonItem[]) => comparisons.push(...items);
  const teamIds = existingDemoTeamIds;
  const matchIds = Object.fromEntries(plannedMatches.map((match) => [match.key, stableId(match.key)]));
  const requestIds = Object.fromEntries(plannedJoinRequests.map((request) => [request.key, stableId(request.key)]));

  for (const key of ['team-1', 'team-2'] as const) {
    const team = existingTeams[key];
    add(await compareRow(client, 'existing-teams', key,
      'select id::text,captain_id::text,name,sport from public.teams where id=$1', [team.id],
      { id: team.id, captain_id: team.captainId, name: team.name, sport: team.sport }));
  }

  for (const match of plannedMatches) {
    const captain = identities[match.captain];
    const id = matchIds[match.key];
    const acceptedCount = plannedJoinRequests.filter((request) => request.match === match.key && request.accepted).length;
    add(await compareRow(client, 'matches', match.key,
      'select id::text,captain_id::text,team_id::text,sport,title,date::text,start_time::text,venue_name,area,skill_level,total_capacity,open_slots,status from public.matches where id=$1', [id],
      { id, captain_id: captain.id, team_id: teamIds[match.team], sport: match.sport, title: match.title, date: dateAtOffset(anchorDate, match.dayOffset), start_time: match.startTime, venue_name: match.venueName, area: match.area, skill_level: 'intermediate', total_capacity: 6, open_slots: 6 - acceptedCount, status: acceptedCount === 6 ? 'FULL' : 'OPEN' }));
  }

  for (const request of plannedJoinRequests) {
    const player = identities[request.player];
    const match = plannedMatches.find((item) => item.key === request.match)!;
    const captain = identities[match.captain];
    const requestId = requestIds[request.key];
    const existingRequestByPair = await client.query<{ id: string }>(
      'select id::text from public.join_requests where match_id=$1 and player_id=$2', [matchIds[request.match], player.id]);
    if (existingRequestByPair.rows.length > 1 || (existingRequestByPair.rows[0] && existingRequestByPair.rows[0].id !== requestId)) {
      comparisons.push({ category: 'join_requests', key: `${request.key}:natural-key`, status: 'conflicting-data' });
    }
    add(await compareRow(client, 'join_requests', request.key,
      'select id::text,match_id::text,player_id::text,status,message from public.join_requests where id=$1', [requestId],
      { id: requestId, match_id: matchIds[request.match], player_id: player.id, status: request.accepted ? 'ACCEPTED' : 'PENDING', message: 'Joining the Maidaan demo fixture.' }));
    add(await compareRow(client, 'request-notifications', request.key,
      'select id::text,user_id::text,type,title,message,match_id::text,join_request_id::text from public.notifications where type=$1 and join_request_id=$2', ['JOIN_REQUEST_RECEIVED', requestId],
      { id: stableId(`request-received:${request.key}`), user_id: captain.id, type: 'JOIN_REQUEST_RECEIVED', title: 'NEW JOIN REQUEST', message: `${player.name} requested a slot for ${match.title}.`, match_id: matchIds[request.match], join_request_id: requestId }));
    if (request.accepted) {
      add(await compareRow(client, 'match_participants', request.key,
        'select match_id::text,player_id::text from public.match_participants where match_id=$1 and player_id=$2', [matchIds[request.match], player.id],
        { match_id: matchIds[request.match], player_id: player.id }));
      add(await compareRow(client, 'acceptance-notifications', request.key,
        'select user_id::text,type,title,message,match_id::text,join_request_id::text from public.notifications where type=$1 and join_request_id=$2', ['JOIN_REQUEST_ACCEPTED', requestId],
        { user_id: player.id, type: 'JOIN_REQUEST_ACCEPTED', title: 'SPOT CONFIRMED', message: `Your slot for ${match.title} has been confirmed. You are in the lineup!`, match_id: matchIds[request.match], join_request_id: requestId }, ['created_at', 'id']));
    }
  }

  const groupMatches = ['match-1', 'match-2', 'match-4'];
  for (let index = 0; index < groupMatches.length; index += 1) {
    const matchKey = groupMatches[index];
    const match = plannedMatches.find((item) => item.key === matchKey)!;
    const roomId = stableId(`group-room-${index + 1}`);
    const roomByMatch = await client.query<{ id: string }>(
      'select id::text from public.chat_rooms where match_id=$1 and type=$2', [matchIds[matchKey], 'GROUP']);
    if (roomByMatch.rows.length > 1 || (roomByMatch.rows[0] && roomByMatch.rows[0].id !== roomId)) {
      comparisons.push({ category: 'group-chat-rooms', key: `${matchKey}:natural-key`, status: 'conflicting-data' });
    }
    add(await compareRow(client, 'group-chat-rooms', matchKey,
      'select id::text,type,match_id::text from public.chat_rooms where id=$1', [roomId],
      { id: roomId, type: 'GROUP', match_id: matchIds[matchKey] }));
    const expectedUsers = new Set<string>();
    if (identities[match.captain]) expectedUsers.add(identities[match.captain]!.id);
    for (const request of plannedJoinRequests.filter((item) => item.accepted && item.match === matchKey)) {
      const identity = identities[request.player];
      if (identity) expectedUsers.add(identity.id);
    }
    const membershipRows = await client.query<{ id: string; room_id: string; user_id: string }>(
      'select id::text,room_id::text,user_id::text from public.chat_room_members where room_id=$1', [roomId]);
    const expectedMemberships = [...expectedUsers].map((userId) => ({ id: stableId(`chat-member:${matchKey}:${userId}`), room_id: roomId, user_id: userId }));
    const exact = membershipRows.rows.length === expectedMemberships.length && expectedMemberships.every((expected) =>
      membershipRows.rows.some((row) => compareExistingRecord(expected, row) === 'exact-match'));
    comparisons.push({ category: 'group-chat-memberships', key: matchKey, status: exact ? 'exact-match' : membershipRows.rows.length ? 'conflicting-data' : 'missing' });
  }

  const player1 = identities['player-1'];
  const player2 = identities['player-2'];
  if (!player1 || !player2) {
    comparisons.push({ category: 'direct-chat-rooms', key: 'player-pair', status: 'missing' }, { category: 'direct-chat-memberships', key: 'player-pair', status: 'missing' });
  } else {
    const directRows = await client.query<{ id: string; type: string; match_id: string | null; count: number; user_ids: string[] }>(
      `select r.id::text,r.type,r.match_id::text,count(m.user_id)::int as count,array_agg(m.user_id::text order by m.user_id::text) as user_ids
       from public.chat_rooms r join public.chat_room_members m on m.room_id=r.id
       where r.type='DIRECT' and exists(select 1 from public.chat_room_members a where a.room_id=r.id and a.user_id=$1)
         and exists(select 1 from public.chat_room_members b where b.room_id=r.id and b.user_id=$2)
       group by r.id,r.type,r.match_id`, [player1.id, player2.id]);
    const directExpectedUsers = [player1.id, player2.id].sort();
    const exactDirect = directRows.rows.length === 1 && directRows.rows[0].match_id === null && directRows.rows[0].count === 2 &&
      JSON.stringify([...directRows.rows[0].user_ids].sort()) === JSON.stringify(directExpectedUsers);
    comparisons.push({ category: 'direct-chat-rooms', key: 'player-pair', status: exactDirect ? 'exact-match' : directRows.rows.length ? 'conflicting-data' : 'missing' });
    comparisons.push({ category: 'direct-chat-memberships', key: 'player-pair', status: exactDirect ? 'exact-match' : directRows.rows.length ? 'conflicting-data' : 'missing' });
  }

  const courts = [
    ['court-1', 'hub-owner-1', 'Demo Football Court', 'football'], ['court-2', 'hub-owner-1', 'Demo Badminton Hall', 'badminton'],
    ['court-3', 'hub-owner-2', 'Demo Padel Court', 'padel'], ['court-4', 'hub-owner-2', 'Demo Football Turf', 'football'],
  ] as const;
  for (let index = 0; index < courts.length; index += 1) {
    const [key, ownerAlias, name, sport] = courts[index];
    const owner = identities[ownerAlias];
    const courtId = stableId(key);
    if (!owner) {
      comparisons.push(await unresolvedStableRecord(client, 'hub_courts', key, 'select 1 from public.hub_courts where id=$1', [courtId]));
      comparisons.push(await unresolvedStableRecord(client, 'hub_slots', key, 'select 1 from public.hub_slots where id=$1', [stableId(`slot-${index + 1}`)]));
      continue;
    }
    const courtByOwnerName = await client.query<{ id: string }>(
      'select id::text from public.hub_courts where hub_owner_id=$1 and name=$2', [owner.id, name]);
    if (courtByOwnerName.rows.length > 1 || (courtByOwnerName.rows[0] && courtByOwnerName.rows[0].id !== courtId)) {
      comparisons.push({ category: 'hub_courts', key: `${key}:natural-key`, status: 'conflicting-data' });
    }
    add(await compareRow(client, 'hub_courts', key,
      'select id::text,hub_owner_id::text,name,sport,status from public.hub_courts where id=$1', [courtId],
      { id: courtId, hub_owner_id: owner.id, name, sport, status: 'AVAILABLE' }));
    const day = dateAtOffset(anchorDate, 10 + index);
    add(await compareRow(client, 'hub_slots', key,
      'select id::text,court_id::text,starts_at,ends_at,price::text,status from public.hub_slots where id=$1', [stableId(`slot-${index + 1}`)],
      { id: stableId(`slot-${index + 1}`), court_id: courtId, starts_at: `${day}T10:00:00+05:00`, ends_at: `${day}T11:00:00+05:00`, price: '2500.00', status: 'AVAILABLE' }));
  }
  return comparisons;
}

async function ensureRow(
  client: PoolClient,
  label: string,
  table: string,
  keyColumn: string,
  columns: string[],
  expected: Record<string, unknown>,
  options: { acceptedStatuses?: string[] } = {},
): Promise<'created' | 'skipped'> {
  const key = expected[keyColumn];
  return reconcileCreateOnly(label, expected, async () => {
    const selected = await client.query(`select ${columns.join(',')} from public.${table} where ${keyColumn}=$1`, [key]);
    return selected.rows[0] as Record<string, unknown> | undefined;
  }, async () => {
    const insertColumns = Object.keys(expected);
    const values = insertColumns.map((column) => expected[column]);
    const placeholders = insertColumns.map((_, index) => `$${index + 1}`).join(',');
    await client.query(`insert into public.${table} (${insertColumns.join(',')}) values (${placeholders})`, values);
  }, options.acceptedStatuses);
}

function addOutcome(outcomes: Record<string, number>, label: string, result: 'created' | 'skipped') {
  const key = `${result}:${label}`;
  outcomes[key] = (outcomes[key] || 0) + 1;
}

function sameSeedMatch(existing: Record<string, unknown>, expected: Record<string, unknown>): boolean {
  return Object.entries(expected).every(([key, value]) => {
    const existingValue = existing[key];
    if (key === 'start_time') return String(existingValue).slice(0, 5) === String(value).slice(0, 5);
    return JSON.stringify(existingValue) === JSON.stringify(value);
  });
}

async function ensureMembership(client: PoolClient, roomId: string, userId: string, key: string, outcomes: Record<string, number>) {
  const found = await client.query<{ id: string; room_id: string; user_id: string }>(
    'select id::text,room_id::text,user_id::text from public.chat_room_members where room_id=$1 and user_id=$2', [roomId, userId],
  );
  const id = stableId(`chat-member:${key}`);
  if (found.rows[0]) {
    if (found.rows.length !== 1 || found.rows[0].id !== id || found.rows[0].room_id !== roomId || found.rows[0].user_id !== userId) {
      throw new DemoSeedCollisionError(`chat-membership:${key}`);
    }
    addOutcome(outcomes, 'chat_room_members', 'skipped');
    return;
  }
  await client.query('insert into public.chat_room_members(id,room_id,user_id) values($1,$2,$3)', [id, roomId, userId]);
  addOutcome(outcomes, 'chat_room_members', 'created');
}

async function seedApplicationRows(
  client: PoolClient,
  identities: Record<IdentityAlias, DemoIdentity>,
  anchorDate: string,
): Promise<Record<string, number>> {
  const outcomes: Record<string, number> = {};
  const verifiedIdentities = await resolveExistingIdentities(client);
  for (const alias of identityAliases) {
    if (verifiedIdentities[alias].id !== identities[alias].id) throw new DemoSeedCollisionError(`existing-identity:${alias}`);
  }
  await inspectExistingTeams(client, identities);
  const ensure = async (
    label: string,
    table: string,
    keyColumn: string,
    columns: string[],
    expected: Record<string, unknown>,
    options: { acceptedStatuses?: string[] } = {},
  ) => {
    const result = await ensureRow(client, label, table, keyColumn, columns, expected, options);
    addOutcome(outcomes, table, result);
  };

  const teamIds = existingDemoTeamIds;

  const matchIds: Record<string, string> = {};
  for (const match of plannedMatches) {
    const id = stableId(match.key);
    matchIds[match.key] = id;
    const expected = {
      id, captain_id: identities[match.captain].id, team_id: teamIds[match.team], sport: match.sport, title: match.title,
      date: dateAtOffset(anchorDate, match.dayOffset), start_time: match.startTime, venue_name: match.venueName,
      area: match.area, skill_level: 'intermediate', total_capacity: 6, open_slots: 6, status: 'OPEN',
    };
    const existingMatch = await client.query<Record<string, unknown>>(`select ${[
      'id', 'captain_id', 'team_id', 'sport', 'title', 'date', 'start_time', 'venue_name', 'area', 'skill_level', 'total_capacity', 'open_slots', 'status',
    ].join(',')} from public.matches where id=$1`, [id]);
    const acceptedForMatch = plannedJoinRequests.filter((request) => request.match === match.key && request.accepted).length;
    if (existingMatch.rows[0]) {
      const comparable = { ...expected, open_slots: 6 - acceptedForMatch };
      if (!sameSeedMatch(existingMatch.rows[0], comparable)) throw new DemoSeedCollisionError(`match:${match.key}`);
      addOutcome(outcomes, 'matches', 'skipped');
    } else {
      const insertColumns = Object.keys(expected);
      await client.query(
        `insert into public.matches(${insertColumns.join(',')}) values(${insertColumns.map((_, index) => `$${index + 1}`).join(',')})`,
        insertColumns.map((column) => expected[column as keyof typeof expected]),
      );
      addOutcome(outcomes, 'matches', 'created');
    }
  }

  const requestIds: Record<string, string> = {};
  for (const request of plannedJoinRequests) {
    const id = stableId(request.key);
    requestIds[request.key] = id;
    const match = plannedMatches.find((item) => item.key === request.match)!;
    const expectedStatus = request.accepted ? 'PENDING' : 'PENDING';
    await ensureRow(client, `join-request:${request.key}`, 'join_requests', 'id', ['id', 'match_id', 'player_id', 'status', 'message'], {
      id, match_id: matchIds[request.match], player_id: identities[request.player].id, status: expectedStatus,
      message: 'Joining the Maidaan demo fixture.',
    }, { acceptedStatuses: request.accepted ? ['ACCEPTED'] : [] }).then((result) => addOutcome(outcomes, 'join_requests', result));

    const notificationId = stableId(`request-received:${request.key}`);
    const playerName = identities[request.player].name;
    const cap = identities[match.captain];
    await ensure(`request-notification:${request.key}`, 'notifications', 'id', ['id', 'user_id', 'type', 'title', 'message', 'match_id', 'join_request_id'], {
      id: notificationId, user_id: cap.id, type: 'JOIN_REQUEST_RECEIVED', title: 'NEW JOIN REQUEST',
      message: `${playerName} requested a slot for ${match.title}.`, match_id: matchIds[request.match], join_request_id: id,
    });
  }

  for (const request of plannedJoinRequests.filter((item) => item.accepted)) {
    const match = plannedMatches.find((item) => item.key === request.match)!;
    const existing = await client.query<{ status: string }>('select status from public.join_requests where id=$1', [requestIds[request.key]]);
    if (existing.rows[0]?.status === 'ACCEPTED') {
      const participant = await client.query('select 1 from public.match_participants where match_id=$1 and player_id=$2', [matchIds[request.match], identities[request.player].id]);
      if (!participant.rows.length) throw new DemoSeedCollisionError(`accepted-request:${request.key}`);
      addOutcome(outcomes, 'accepted-requests', 'skipped');
      continue;
    }
    const accepted = await client.query<{ result: { success?: boolean; code?: string } }>(
      'select public.accept_join_request($1::uuid,$2::uuid) as result', [requestIds[request.key], identities[match.captain].id],
    );
    if (accepted.rows[0]?.result?.success !== true) throw new Error(`Application acceptance flow refused demo request (${request.key}).`);
    addOutcome(outcomes, 'accepted-requests', 'created');
  }

  const groupMatches = ['match-1', 'match-2', 'match-4'];
  for (let index = 0; index < groupMatches.length; index += 1) {
    const matchKey = groupMatches[index];
    const match = plannedMatches.find((item) => item.key === matchKey)!;
    const id = stableId(`group-room-${index + 1}`);
    const existing = await client.query<{ id: string; type: string; match_id: string }>(
      'select id::text,type,match_id::text from public.chat_rooms where match_id=$1 and type=$2', [matchIds[matchKey], 'GROUP'],
    );
    if (existing.rows[0] && existing.rows[0].id !== id) throw new DemoSeedCollisionError(`group-room:${matchKey}`);
    if (existing.rows[0]) addOutcome(outcomes, 'chat_rooms', 'skipped');
    else {
      await client.query('insert into public.chat_rooms(id,type,match_id) values($1,$2,$3)', [id, 'GROUP', matchIds[matchKey]]);
      addOutcome(outcomes, 'chat_rooms', 'created');
    }
    const users = new Set<string>([identities[match.captain].id]);
    for (const request of plannedJoinRequests.filter((item) => item.accepted && item.match === matchKey)) users.add(identities[request.player].id);
    for (const userId of users) await ensureMembership(client, id, userId, `${matchKey}:${userId}`, outcomes);
  }

  const direct = await client.query<{ room_id: string; created: boolean }>(
    'select room_id::text,created from public.find_or_create_direct_chat($1::uuid,$2::uuid)',
    [identities['player-1'].id, identities['player-2'].id],
  );
  if (!direct.rows[0]?.room_id) throw new Error('Direct-chat application RPC returned no room.');
  addOutcome(outcomes, 'chat_rooms_direct', direct.rows[0].created ? 'created' : 'skipped');

  const courtRecords = [
    ['court-1', 'hub-owner-1', 'Demo Football Court', 'football'],
    ['court-2', 'hub-owner-1', 'Demo Badminton Hall', 'badminton'],
    ['court-3', 'hub-owner-2', 'Demo Padel Court', 'padel'],
    ['court-4', 'hub-owner-2', 'Demo Football Turf', 'football'],
  ] as const;
  for (let index = 0; index < courtRecords.length; index += 1) {
    const [key, owner, name, sport] = courtRecords[index];
    const courtId = stableId(key);
    await ensure(`court:${key}`, 'hub_courts', 'id', ['id', 'hub_owner_id', 'name', 'sport', 'status'], {
      id: courtId, hub_owner_id: identities[owner].id, name, sport, status: 'AVAILABLE',
    });
    const day = dateAtOffset(anchorDate, 10 + index);
    const start = `${day}T10:00:00+05:00`;
    const end = `${day}T11:00:00+05:00`;
    await ensure(`slot:${index + 1}`, 'hub_slots', 'id', ['id', 'court_id', 'starts_at', 'ends_at', 'price', 'status'], {
      id: stableId(`slot-${index + 1}`), court_id: courtId, starts_at: start, ends_at: end, price: '2500.00', status: 'AVAILABLE',
    });
  }
  return outcomes;
}

function report(outcomes: Record<string, number>, extras: Record<string, unknown>) {
  return { projectRef: extras.projectRef, mode: extras.mode, planned: {
    authAccounts: 0, matches: 6, reusedTeams: 2, newTeams: 0, joinRequests: 7, acceptedRequests: 5,
    participantsViaAcceptRpc: 5, notifications: 12, groupChats: 3, directChats: 1, courts: 4, futureSlots: 4,
  }, outcomes, errors: [], notes: ['Existing accounts, profiles, teams, and team memberships are never modified.'], ...extras };
}

function proposedRelationships(
  identities: Record<IdentityAlias, DemoIdentity>,
  teams: Record<'team-1' | 'team-2', ExistingTeamRelationship>,
  anchorDate: string,
) {
  const uniqueAccounts = [...new Map(Object.values(identities).map((identity) => [identity.id, {
    id: identity.id, name: identity.name, activeRoles: identity.activeRoles || [identity.role],
  }])).values()];
  const matchIds = Object.fromEntries(plannedMatches.map((match) => [match.key, stableId(match.key)]));
  const courtRecords = [
    ['court-1', 'hub-owner-1', 'Demo Football Court', 'football'],
    ['court-2', 'hub-owner-1', 'Demo Badminton Hall', 'badminton'],
    ['court-3', 'hub-owner-2', 'Demo Padel Court', 'padel'],
    ['court-4', 'hub-owner-2', 'Demo Football Turf', 'football'],
  ] as const;
  return {
    accounts: uniqueAccounts,
    teams: Object.entries(teams).map(([key, team]) => ({ key, ...team })),
    matches: plannedMatches.map((match) => {
      const captain = identities[match.captain];
      const team = teams[match.team];
      return { id: matchIds[match.key], title: match.title, date: dateAtOffset(anchorDate, match.dayOffset), sport: match.sport, captainId: captain.id, captainName: captain.name, teamId: team.id, teamName: team.name };
    }),
    joinRequests: plannedJoinRequests.map((request) => ({
      id: stableId(request.key), matchId: matchIds[request.match], playerId: identities[request.player].id,
      playerName: identities[request.player].name, finalStatus: request.accepted ? 'ACCEPTED' : 'PENDING',
    })),
    courtsAndSlots: courtRecords.map(([key, ownerAlias, name, sport], index) => ({
      courtId: stableId(key), name, sport, ownerId: identities[ownerAlias].id, ownerName: identities[ownerAlias].name,
      ownerVerified: identities[ownerAlias].hubOwnerVerified,
      slotId: stableId(`slot-${index + 1}`), date: dateAtOffset(anchorDate, 10 + index),
    })),
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some((arg) => arg !== '--apply' && arg !== '--inspect-existing-identities')) {
    throw new Error('Use no argument for dry-run, --inspect-existing-identities, or the explicit --apply flag.');
  }
  if (args[0] === '--inspect-existing-identities') {
    const metadata = getDemoSeedDatabaseMetadata(process.env);
    if (!process.env.DEMO_SEED_DATABASE_CA_CERT_PATH?.trim()) {
      throw new Error('A verified Supabase database CA certificate path must be configured for identity inspection.');
    }
    createDemoSeedPool(process.env);
    const accounts = await withDemoSeedReadOnlyTransaction(inspectExistingIdentities);
    console.log(JSON.stringify({
      projectRef: metadata.projectRef,
      mode: 'inspect-existing-identities',
      readOnly: true,
      writesPerformed: false,
      accounts,
    }, null, 2));
    return;
  }
  const apply = args.includes('--apply');
  const config = readConfig();
  createDemoSeedPool(process.env);
  if (apply) {
    const seeded = await withDemoSeedTransaction(async (client) => {
      const identities = await resolveExistingIdentities(client);
      const teams = await inspectExistingTeams(client, identities);
      const preflight = await inspectPlannedRecords(client, identities, teams, config.anchorDate);
      const conflict = preflight.find((item) => item.status === 'conflicting-data');
      if (conflict) throw new DemoSeedCollisionError(`preflight:${conflict.category}:${conflict.key}`);
      const outcomes = await seedApplicationRows(client as unknown as PoolClient, identities, config.anchorDate);
      return { identities, teams, outcomes };
    }, { apply: true });
    console.log(JSON.stringify(report(seeded.outcomes, {
      projectRef: config.metadata.projectRef,
      mode: 'apply',
      proposedRelationships: proposedRelationships(seeded.identities, seeded.teams, config.anchorDate),
      writesCommitted: true,
    }), null, 2));
    return;
  }

  const inspected = await withDemoSeedReadOnlyTransaction(async (client) => {
    const schema = await client.query(schemaQuery, [config.metadata.databaseName]);
    assertSchema(schema.rows);
    const identities = await resolveExistingIdentities(client);
    const teams = await inspectExistingTeams(client, identities);
    const comparisons = await inspectPlannedRecords(client, identities, teams, config.anchorDate);
    return { identities, teams, comparisons };
  });
  const comparisons = inspected.comparisons;
  const counts = comparisons.reduce((result, item) => ({ ...result, [item.status]: result[item.status] + 1 }), {
    missing: 0, 'exact-match': 0, 'conflicting-data': 0,
  } as Record<ComparisonItem['status'], number>);
  console.log(JSON.stringify(report(counts, {
    projectRef: config.metadata.projectRef,
    mode: 'dry-run',
    proposedRelationships: proposedRelationships(inspected.identities, inspected.teams, config.anchorDate),
    comparisons,
    comparisonCounts: counts,
    writesPerformed: false,
  }), null, 2));
  if (counts['conflicting-data']) process.exitCode = 1;
}

main().catch((error: unknown) => {
  const code = error instanceof DemoSeedCollisionError ? 'collision' : 'preflight-or-seed-error';
  const applying = process.argv.includes('--apply');
  console.error(JSON.stringify({
    mode: applying ? 'apply' : process.argv.includes('--inspect-existing-identities') ? 'inspect-existing-identities' : 'dry-run', result: 'stopped', code,
    message: error instanceof Error ? error.message : 'Unknown safe failure.',
    writesMayHaveStarted: applying,
  }));
  process.exitCode = 1;
}).finally(async () => {
  await closeDemoSeedPool().catch(() => undefined);
});
