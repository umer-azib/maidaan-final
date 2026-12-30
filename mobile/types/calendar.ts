import type { Sport } from './index';

export type SlotState = 'AVAILABLE' | 'BOOKED' | 'OPEN_MATCH' | 'MATCH_FULL' | 'PASSED' | 'CLOSED';

export interface CalendarSlot {
  startsAt: string;
  endsAt: string;
  price: number;
  state: SlotState;
  /** Starts after midnight, but belongs to the evening before. */
  nextDay: boolean;
  matchId: string | null;
  spotsLeft: number | null;
  isMine: boolean;
  /** Sent only to the person who booked and to the venue owner. */
  bookingId: string | null;
  /** Sent only to the venue owner. */
  customerName: string | null;
}
export interface CalendarCourt {
  id: string;
  name: string;
  areaName: string;
  sport: Sport;
  hasPrice: boolean;
  price: number | null;
  photoUrls: string[];
  slots: CalendarSlot[];
}
export interface VenueDay {
  date: string;
  today: string;
  lastDate: string;
  serverNow: string;
  isOwner: boolean;
  isOpen: boolean;
  closedReason: string | null;
  opens: string | null;
  closes: string | null;
  courts: CalendarCourt[];
}

export interface OpeningHours {
  /** 0 is Sunday. */
  weekday: number;
  isOpen: boolean;
  opens: string;
  closes: string;
}
export interface CourtSchedule {
  id: string;
  name: string;
  sport: Sport;
  price: number | null;
  /** Null when the court follows the hours of its venue. */
  hours: OpeningHours[] | null;
}
export interface VenueSchedule {
  today: string;
  hours: OpeningHours[];
  closedDates: { date: string; reason: string }[];
  courts: CourtSchedule[];
}
export interface ScheduleConflict {
  bookingId: string;
  courtName: string;
  startsAt: string;
  customerName: string;
  reason: 'CLOSED_DATE' | 'CLOSED_DAY' | 'OUTSIDE_HOURS';
}
