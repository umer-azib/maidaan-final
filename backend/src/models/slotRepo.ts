import { runRpc, type RuleResult } from './matchLifecycleRepo.js';
import { SupabaseRepo } from './supabaseRepo.js';
import { supabaseAdmin } from '../lib/supabase.js';
import type { MatchDetails } from '../utils/matchDetails.js';

export interface OpeningHours {
  weekday: number;
  isOpen: boolean;
  opens: string;
  closes: string;
}
export interface Schedule {
  hours: OpeningHours[];
  /** Null when a court follows the hours of its venue. */
  courts: { id: string; hours: OpeningHours[] | null }[];
  closedDates: { date: string; reason: string }[];
}
/** The free hours of one court on one day, each as [start, price]. */
export interface FreeCourtDay {
  venueId: string;
  venueName: string;
  location: string;
  areaId: string | null;
  subAreaId: string | null;
  isDemo: boolean;
  courtId: string;
  courtName: string;
  date: string;
  slots: [startsAt: string, price: number][];
}
type LinkedMatch = MatchDetails & { area: string };

/** The calendar and pay-at-venue bookings. The rules live in migrations 20261230000007 and 20261230000010. */
export const SlotRepo = {
  calendar: (venueId: string, date: string | null, viewerId: string): Promise<RuleResult> =>
    runRpc('get_venue_calendar', { p_venue: venueId, p_date: date, p_viewer: viewerId }),
  schedule: (venueId: string): Promise<any> => runRpc('get_venue_schedule', { p_venue: venueId }),
  saveSchedule: (venueId: string, { hours, courts, closedDates }: Schedule, confirm: boolean): Promise<RuleResult> =>
    runRpc('save_venue_schedule', { p_venue: venueId, p_hours: hours, p_courts: courts, p_closed: closedDates, p_confirm: confirm }),
  reserve: (userId: string, courtId: string, startsAt: string[], total: number, match: LinkedMatch | null): Promise<RuleResult> =>
    runRpc('reserve_slots', { p_user: userId, p_court: courtId, p_starts: startsAt, p_total: total, p_match: match }),
  freeSlots: (userId: string, sport: string, from: string, to: string): Promise<FreeCourtDay[]> =>
    runRpc('find_free_slots', { p_user: userId, p_sport: sport, p_from: from, p_to: to }),
  addMatch: (userId: string, bookingId: string, match: LinkedMatch): Promise<RuleResult> =>
    runRpc('create_booking_match', { p_user: userId, p_booking: bookingId, p_match: match }),
  cancel: (actorId: string, bookingId: string, reason: string | null, cancelMatch: boolean): Promise<RuleResult> =>
    runRpc('cancel_booking', { p_actor: actorId, p_booking: bookingId, p_reason: reason, p_cancel_match: cancelMatch }),
  /** What the booking screen needs besides the booking. Only the venue owner gets the customer's name. */
  async bookingContext(booking: { id: string; slot_id: string; owner_id: string; customer_id: string }, viewerId: string) {
    const [slot, match, customer] = await Promise.all([
      supabaseAdmin.from('hub_slots').select('hub_courts(sport, hub_owner_profiles(is_demo))').eq('id', booking.slot_id).maybeSingle(),
      supabaseAdmin.from('matches').select('id').eq('booking_id', booking.id).in('status', ['OPEN', 'UPCOMING', 'FULL']).maybeSingle(),
      viewerId === booking.owner_id ? SupabaseRepo.getProfile(booking.customer_id) : null,
    ]);
    if (slot.error || match.error) throw new Error((slot.error || match.error)!.message);
    return {
      sport: (slot.data as any)?.hub_courts?.sport ?? null,
      demoListing: Boolean((slot.data as any)?.hub_courts?.hub_owner_profiles?.is_demo),
      matchId: match.data?.id ?? null,
      customerName: customer?.name ?? null,
    };
  },
  /** The user's active booking behind a match, if there is one. */
  bookingOfMatch: (matchId: string, userId: string): Promise<string | null> =>
    runRpc('get_match_booking', { p_match_id: matchId, p_user: userId }),
};
