import { runRpc, usesSqlRules, type RuleResult } from './matchLifecycleRepo.js';
import { SupabaseRepo } from './supabaseRepo.js';
import { placeName, serviceLocation } from '../config/locations.js';

export type ApprovalStatus = 'DRAFT' | 'PENDING' | 'CHANGES_NEEDED' | 'APPROVED' | 'REJECTED';
export interface Decision {
  decision: 'APPROVED' | 'CHANGES_NEEDED' | 'REJECTED';
  note: string | null;
}

/** Approval of venues and courts. The rules live in migration 20261230000009. */
export const ApprovalRepo = {
  /** Status, reasons and missing items, for the owner. */
  setup: (venueId: string): Promise<any> => runRpc('get_venue_setup', { p_venue: venueId }),
  submit: (ownerId: string, venueId: string): Promise<RuleResult> => runRpc('submit_venue', { p_owner: ownerId, p_venue: venueId }),
  /** Everything the admin checks before deciding. */
  async details(venueId: string): Promise<any> {
    if (!usesSqlRules()) return {};
    const [review, schedule] = await Promise.all([
      runRpc('get_venue_review', { p_venue: venueId }),
      runRpc('get_venue_schedule', { p_venue: venueId }),
    ]);
    const { cityId, areaId, subAreaId } = review.venue;
    const phone = (await SupabaseRepo.getPlayerProfile(review.owner.id))?.phone || null;
    return {
      ...review,
      owner: { ...review.owner, phone },
      venue: { ...review.venue, areaLabel: placeName(serviceLocation(cityId || 'lahore', areaId, subAreaId)) },
      hours: schedule.hours,
      closedDates: schedule.closedDates,
      courts: review.courts.map((court: any) => ({ ...court, hours: schedule.courts.find((item: any) => item.id === court.id)?.hours ?? null })),
    };
  },
  review: (requestId: string, adminId: string, version: string, venue: Decision | null, courts: (Decision & { id: string })[]): Promise<RuleResult> =>
    runRpc('review_venue', { p_request: requestId, p_admin: adminId, p_version: version, p_venue: venue, p_courts: courts }),
};
