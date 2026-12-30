import { api } from './api';
import { RuleError } from './matchLifecycleService';
import type { Booking } from '../types/booking';
import type { CourtSchedule, ScheduleConflict, VenueDay, VenueSchedule } from '../types/calendar';
import type { SkillLevel } from '../types';

export interface SlotMatchInput {
  title: string;
  format?: string;
  skillLevel: SkillLevel;
  totalCapacity: number;
  openSlots: number;
  contributionPerPlayer?: number | null;
  notes?: string | null;
}
/** The new schedule clashes with bookings, so the owner has to confirm it. */
export class ScheduleConflictError extends Error {
  constructor(message: string, public readonly conflicts: ScheduleConflict[]) {
    super(message);
  }
}

async function send<T>(method: 'POST' | 'PUT', path: string, body: unknown): Promise<T> {
  const res = await api.request<T>(path, { method, body });
  if (res.code === 'SCHEDULE_CONFLICT')
    throw new ScheduleConflictError(res.error!, (res.details as { conflicts: ScheduleConflict[] }).conflicts);
  if (res.error || !res.data) throw new RuleError(res.error || 'Something went wrong. Please try again.', res.code);
  return res.data;
}
async function load<T>(path: string, quiet: boolean): Promise<T> {
  const res = await api.load<T>(path, quiet);
  if (res.error || !res.data) throw new RuleError(res.error || 'Something went wrong. Please try again.', res.code);
  return res.data;
}

export const slotService = {
  // The calendar shows its own loading state, so it never covers the whole screen.
  day: (venueId: string, date: string) => load<VenueDay>(`/api/hubs/${venueId}/calendar?date=${date}`, true),
  schedule: () => load<VenueSchedule>('/api/hub/schedule', false),
  saveSchedule: (schedule: Pick<VenueSchedule, 'hours' | 'closedDates'> & { courts: Pick<CourtSchedule, 'id' | 'hours'>[] }, confirm: boolean) =>
    send<{ schedule: VenueSchedule; keptBookings: number }>('PUT', '/api/hub/schedule', { ...schedule, confirm }),
  /** Books every hour in `startsAt`, or none of them. The server refuses a total that is not its own. */
  reserve: (slot: { courtId: string; startsAt: string[]; total: number }, match?: SlotMatchInput) =>
    send<{ booking: Booking; matchId: string | null }>('POST', '/api/bookings/reserve', { ...slot, match }),
  addMatch: (bookingId: string, match: SlotMatchInput) =>
    send<{ matchId: string }>('POST', `/api/bookings/${bookingId}/match`, match),
};
