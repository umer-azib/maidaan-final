import { createHash } from 'node:crypto';
import type { DemoSeedQueryClient } from './postgres.js';

export const DEMO_SEED_MARKER = 'maidaan-persistent-demo-v1';
const UUID_NAMESPACE = 'b0bb9877-91b0-4f98-936f-fcf0677c7c41';

export const identityAliases = [
  'player-1', 'player-2', 'captain-1', 'captain-2', 'hub-owner-1', 'hub-owner-2',
] as const;
export type IdentityAlias = typeof identityAliases[number];
export type DemoRole = 'PLAYER' | 'TEAM_CAPTAIN' | 'HUB_OWNER';

export interface DemoIdentity {
  alias: IdentityAlias;
  id: string;
  email?: string;
  role: DemoRole;
  name: string;
  activeRoles?: string[];
  hubOwnerVerified?: boolean;
}

export const existingDemoIdentityIds: Record<IdentityAlias, string> = {
  'player-1': '8e0e2a29-bfe9-4ef1-b95f-43eb785ff6d7',
  'player-2': 'b8317eef-6063-44be-a251-c735fde61877',
  'captain-1': '3fe9f28c-6b96-4ecc-a7a2-893c20316991',
  'captain-2': 'dc4f372e-f004-4473-88e6-1a4968cc89bc',
  'hub-owner-1': '3fe9f28c-6b96-4ecc-a7a2-893c20316991',
  'hub-owner-2': 'a2a5e831-0434-46b2-ac9c-40fda1c7ee7e',
};

export const existingDemoTeamIds = {
  'team-1': 'f5140f68-a377-4a8c-8448-e42b2a915b61',
  'team-2': 'f18af7e9-6095-4f40-9851-32524f500470',
} as const;

export interface IdentityManifest {
  version: 1;
  marker: typeof DEMO_SEED_MARKER;
  accounts: Partial<Record<IdentityAlias, { id: string; email: string }>>;
}

export interface ExistingAuthIdentity {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  app_metadata?: Record<string, unknown> | null;
  banned_until?: string | null;
}

export type AuthIdentityDisposition = 'available' | 'reusable-demo' | 'collision';

export interface AuthIdentityInspection {
  alias: IdentityAlias;
  disposition: AuthIdentityDisposition;
  reason?: 'existing-unmarked-identity' | 'manifest-mismatch' | 'identity-not-found-but-tracked';
}

export type ExistingRecordDisposition = 'missing' | 'exact-match' | 'conflicting-data';

export class DemoSeedCollisionError extends Error {
  constructor(readonly record: string) {
    super(`A non-matching existing record conflicts with the demo seed (${record}).`);
    this.name = 'DemoSeedCollisionError';
  }
}

function canonicalRecordValue(key: string, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (key === 'start_time') return String(value).slice(0, 5);
  if (key.endsWith('_at') && (typeof value === 'string' || value instanceof Date)) {
    const time = new Date(value).getTime();
    return Number.isFinite(time) ? time : value;
  }
  if ((key === 'date' || key.endsWith('_date')) && (typeof value === 'string' || value instanceof Date)) {
    return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+\.\d{2}$/.test(value)) return Number(value);
  return value;
}

/** Compares only explicitly seed-owned fields; omitted generated fields are not inferred. */
export function compareExistingRecord(
  expected: Record<string, unknown>,
  existing: Record<string, unknown> | undefined,
  options: { ignoreFields?: readonly string[]; acceptedValues?: Record<string, readonly unknown[]> } = {},
): ExistingRecordDisposition {
  if (!existing) return 'missing';
  const ignored = new Set(options.ignoreFields || []);
  for (const [key, expectedValue] of Object.entries(expected)) {
    if (ignored.has(key)) continue;
    const existingValue = existing[key];
    const accepted = options.acceptedValues?.[key] || [];
    if (accepted.some((value) => JSON.stringify(canonicalRecordValue(key, value)) === JSON.stringify(canonicalRecordValue(key, existingValue)))) continue;
    if (JSON.stringify(canonicalRecordValue(key, expectedValue)) !== JSON.stringify(canonicalRecordValue(key, existingValue))) {
      return 'conflicting-data';
    }
  }
  return 'exact-match';
}

/** Inspects one proposed address without returning the matched account's email or UUID. */
export function inspectAuthIdentity(
  alias: IdentityAlias,
  expectedEmail: string,
  existing: ExistingAuthIdentity | undefined,
  manifest: IdentityManifest,
): AuthIdentityInspection {
  const tracked = manifest.accounts[alias];
  if (!existing) {
    return tracked
      ? { alias, disposition: 'collision', reason: 'identity-not-found-but-tracked' }
      : { alias, disposition: 'available' };
  }
  try {
    assertAuthIdentityIsReusable(alias, expectedEmail, existing, manifest);
    return { alias, disposition: 'reusable-demo' };
  } catch {
    const marker = existing.app_metadata?.maidaan_demo_seed;
    const expectedMarker = `${DEMO_SEED_MARKER}:${alias}`;
    const hasExpectedMarker = marker === expectedMarker;
    return {
      alias,
      disposition: 'collision',
      reason: hasExpectedMarker ? 'manifest-mismatch' : 'existing-unmarked-identity',
    };
  }
}

export function inspectAuthIdentities(
  emails: Record<IdentityAlias, string>,
  existingUsers: readonly ExistingAuthIdentity[],
  manifest: IdentityManifest,
): AuthIdentityInspection[] {
  const byEmail = new Map(existingUsers.filter((user) => user.email).map((user) => [user.email!.toLowerCase(), user]));
  return identityAliases.map((alias) => inspectAuthIdentity(alias, emails[alias], byEmail.get(emails[alias].toLowerCase()), manifest));
}

export async function reconcileCreateOnly(
  label: string,
  expected: Record<string, unknown>,
  find: () => Promise<Record<string, unknown> | undefined>,
  insert: () => Promise<void>,
  acceptedStatuses: string[] = [],
): Promise<'created' | 'skipped'> {
  const existing = await find();
  if (existing) {
    const disposition = compareExistingRecord(expected, existing, {
      acceptedValues: { status: acceptedStatuses },
    });
    if (disposition !== 'exact-match') throw new DemoSeedCollisionError(label);
    return 'skipped';
  }
  await insert();
  return 'created';
}

export function deterministicDemoUuid(key: string): string {
  const namespace = UUID_NAMESPACE.replaceAll('-', '');
  const namespaceBytes = Buffer.from(namespace, 'hex');
  const digest = createHash('sha1').update(namespaceBytes).update(key, 'utf8').digest();
  const bytes = Buffer.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createEmptyIdentityManifest(): IdentityManifest {
  return { version: 1, marker: DEMO_SEED_MARKER, accounts: {} };
}

export function parseIdentityManifest(value: unknown): IdentityManifest {
  if (!value || typeof value !== 'object') throw new Error('Demo identity manifest is invalid.');
  const candidate = value as Partial<IdentityManifest>;
  if (candidate.version !== 1 || candidate.marker !== DEMO_SEED_MARKER || !candidate.accounts || typeof candidate.accounts !== 'object') {
    throw new Error('Demo identity manifest is invalid.');
  }
  for (const alias of identityAliases) {
    const account = candidate.accounts[alias];
    if (account && (!isUuid(account.id) || typeof account.email !== 'string' || !account.email.includes('@'))) {
      throw new Error('Demo identity manifest is invalid.');
    }
  }
  return candidate as IdentityManifest;
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function assertAuthIdentityIsReusable(
  alias: IdentityAlias,
  expectedEmail: string,
  existing: ExistingAuthIdentity | undefined,
  manifest: IdentityManifest,
): void {
  const tracked = manifest.accounts[alias];
  if (!existing) {
    if (tracked) throw new DemoSeedCollisionError(`manifest:${alias}`);
    return;
  }

  const marker = existing.app_metadata?.maidaan_demo_seed;
  if (
    existing.email?.toLowerCase() !== expectedEmail.toLowerCase() ||
    existing.email_confirmed_at === null ||
    marker !== `${DEMO_SEED_MARKER}:${alias}` ||
    Boolean(existing.banned_until) ||
    (tracked && (tracked.id !== existing.id || tracked.email.toLowerCase() !== expectedEmail.toLowerCase()))
  ) {
    throw new DemoSeedCollisionError(`auth:${alias}`);
  }
}

export interface PlannedMatch {
  key: string;
  captain: 'captain-1' | 'captain-2';
  team: 'team-1' | 'team-2';
  sport: 'cricket' | 'badminton' | 'padel' | 'football';
  title: string;
  dayOffset: number;
  startTime: string;
  venueName: string;
  area: string;
}

export interface PlannedJoinRequest {
  key: string;
  match: string;
  player: 'player-1' | 'player-2';
  accepted: boolean;
}

export const plannedMatches: PlannedMatch[] = [
  { key: 'match-1', captain: 'captain-1', team: 'team-1', sport: 'football', title: 'Demo Evening Football', dayOffset: 0, startTime: '18:00', venueName: 'Ah Football Ground', area: 'Lahore' },
  { key: 'match-2', captain: 'captain-1', team: 'team-1', sport: 'football', title: 'Demo Weekend Football', dayOffset: 1, startTime: '17:00', venueName: 'Ah Football Ground', area: 'Lahore' },
  { key: 'match-3', captain: 'captain-2', team: 'team-2', sport: 'football', title: 'Demo Friendly at Hhhhh', dayOffset: 3, startTime: '19:00', venueName: 'Hhhhh Football Ground', area: 'Lahore' },
  { key: 'match-4', captain: 'captain-2', team: 'team-2', sport: 'football', title: 'Demo Football Rally', dayOffset: 4, startTime: '18:00', venueName: 'Hhhhh Football Ground', area: 'Lahore' },
  { key: 'match-5', captain: 'captain-1', team: 'team-1', sport: 'football', title: 'Demo Friday Football', dayOffset: 6, startTime: '09:00', venueName: 'Ah Football Ground', area: 'Lahore' },
  { key: 'match-6', captain: 'captain-2', team: 'team-2', sport: 'football', title: 'Demo Sunday Football', dayOffset: 7, startTime: '20:00', venueName: 'Hhhhh Football Ground', area: 'Lahore' },
];

export const plannedJoinRequests: PlannedJoinRequest[] = [
  { key: 'request-1', match: 'match-1', player: 'player-1', accepted: true },
  { key: 'request-2', match: 'match-1', player: 'player-2', accepted: true },
  { key: 'request-3', match: 'match-2', player: 'player-1', accepted: true },
  { key: 'request-4', match: 'match-4', player: 'player-2', accepted: true },
  { key: 'request-5', match: 'match-5', player: 'player-1', accepted: true },
  { key: 'request-6', match: 'match-2', player: 'player-2', accepted: false },
  { key: 'request-7', match: 'match-3', player: 'player-2', accepted: false },
];

export function parseAnchorDate(value: string | undefined, now = new Date()): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('DEMO_SEED_ANCHOR_DATE must be a future YYYY-MM-DD date.');
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  const currentDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || parsed <= currentDay) {
    throw new Error('DEMO_SEED_ANCHOR_DATE must be a future YYYY-MM-DD date.');
  }
  return value;
}

export function dateAtOffset(anchorDate: string, offset: number): string {
  const date = new Date(`${anchorDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export interface ExistingIdentityInspection {
  id: string;
  name: string;
  profileRole: string;
  accountStatus: string;
  activeRoles: string[];
  subtypeProfiles: { player: boolean; captain: boolean; hubOwner: boolean };
  teams: Array<{ id: string; captainId: string; name: string; sport: string; members: Array<{ id: string; name: string; role: string; status: string }> }>;
  safeDemoRoles: Array<'PLAYER' | 'TEAM_CAPTAIN' | 'HUB_OWNER'>;
}

/** Reads existing account and ownership state without exposing email or Auth metadata. */
export async function inspectExistingIdentities(client: DemoSeedQueryClient): Promise<ExistingIdentityInspection[]> {
  const result = await client.query<{
    id: string;
    name: string;
    role: string;
    account_status: string;
    active_roles: string[];
    has_player_profile: boolean;
    has_captain_profile: boolean;
    has_hub_owner_profile: boolean;
    teams: Array<{ id: string; captainId: string; name: string; sport: string; members: Array<{ id: string; name: string; role: string; status: string }> }>;
  }>(`
    select p.id::text,p.name,p.role,p.account_status,
      coalesce(array_agg(distinct ur.role) filter (where ur.status='ACTIVE'),array[]::text[]) as active_roles,
      exists(select 1 from public.player_profiles pp where pp.user_id=p.id) as has_player_profile,
      exists(select 1 from public.captain_profiles cp where cp.user_id=p.id) as has_captain_profile,
      exists(select 1 from public.hub_owner_profiles hp where hp.user_id=p.id) as has_hub_owner_profile,
      coalesce(jsonb_agg(distinct jsonb_build_object(
        'id',t.id::text,'captainId',t.captain_id::text,'name',t.name,'sport',t.sport,
        'members',coalesce((select jsonb_agg(jsonb_build_object('id',tm.user_id::text,'name',member.name,'role',tm.member_role,'status',tm.status) order by tm.user_id)
          from public.team_members tm join public.profiles member on member.id=tm.user_id where tm.team_id=t.id),'[]'::jsonb)
      ))
        filter (where t.id is not null),'[]'::jsonb) as teams
    from public.profiles p
    left join public.user_roles ur on ur.user_id=p.id
    left join public.teams t on t.captain_id=p.id
    group by p.id,p.name,p.role,p.account_status
    order by p.name,p.id
  `);

  return result.rows.map((row) => {
    const active = row.account_status === 'ACTIVE';
    const activeRoles = row.active_roles || [];
    const teams = row.teams || [];
    const safeDemoRoles: ExistingIdentityInspection['safeDemoRoles'] = [];
    if (active && activeRoles.includes('PLAYER') && row.has_player_profile) safeDemoRoles.push('PLAYER');
    if (active && activeRoles.includes('TEAM_CAPTAIN') && row.has_captain_profile && teams.length === 0) safeDemoRoles.push('TEAM_CAPTAIN');
    if (active && activeRoles.includes('HUB_OWNER') && row.has_hub_owner_profile) safeDemoRoles.push('HUB_OWNER');
    return {
      id: row.id,
      name: row.name,
      profileRole: row.role,
      accountStatus: row.account_status,
      activeRoles,
      subtypeProfiles: {
        player: row.has_player_profile,
        captain: row.has_captain_profile,
        hubOwner: row.has_hub_owner_profile,
      },
      teams,
      safeDemoRoles,
    };
  });
}
