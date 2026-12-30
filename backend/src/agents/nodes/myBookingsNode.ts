import { SupabaseRepo } from '../../models/supabaseRepo.js';
import { dayName } from '../../utils/matchTime.js';
import type { AgentState, AgentUpdate } from '../state.js';
import { myBookingsTool, type BookingStage } from '../tools/myPlayTools.js';

const STAGE_WORDS: Record<BookingStage, string> = { ACTIVE: 'upcoming or current', UPCOMING: 'upcoming', CURRENT: 'current', PAST: 'past', ALL: '' };

function wantedStage(text: string, hasDate: boolean): BookingStage {
  if (/\b(?:past|previous|old|last|history|completed|finished|cancelled|canceled)\b/.test(text)) return /\b(?:upcoming|next|current)\b/.test(text) ? 'ALL' : 'PAST';
  if (/\b(?:current|now|in progress|ongoing)\b/.test(text)) return /\b(?:upcoming|next)\b/.test(text) ? 'ACTIVE' : 'CURRENT';
  if (/\ball\b/.test(text) || hasDate) return 'ALL';
  return /\b(?:upcoming|next|future)\b/.test(text) ? 'UPCOMING' : 'ACTIVE';
}

/** Written without AI, so bookings never leave the server and every price and time is the saved one. */
export async function myBookingsNode(state: AgentState): Promise<AgentUpdate> {
  const text = state.message.toLowerCase();
  const { dateFrom, dateTo } = state.request;
  const stage = wantedStage(text, Boolean(dateFrom));
  const isOwner = state.roles.includes('HUB_OWNER') || (!state.roles.length && (await SupabaseRepo.hasRole(state.userId, 'HUB_OWNER')));
  const plays = state.roles.some((role) => role === 'PLAYER' || role === 'TEAM_CAPTAIN');
  const onlyVenue = isOwner && /\b(?:at|for|in|of) my (?:venues?|courts?|grounds?|hub)|\bvenue bookings?|\bwho (?:has )?booked|\bcustomers?\b/.test(text);
  const result = await myBookingsTool(state.userId, {
    scopes: !isOwner ? ['CUSTOMER'] : onlyVenue || !plays ? ['OWNER'] : ['CUSTOMER', 'OWNER'], stage, dateFrom, dateTo,
  });

  const when = dateFrom ? ` ${dateFrom === dateTo ? `on ${dayName(dateFrom)}` : `from ${dayName(dateFrom)} to ${dayName(dateTo!)}`}` : '';
  const kind = STAGE_WORDS[stage] ? `${STAGE_WORDS[stage]} ` : '';
  const where = onlyVenue || (isOwner && !plays) ? ' at your venues' : '';
  const parts = [
    result.total ? `You have ${result.total} ${kind}${result.total === 1 ? 'booking' : 'bookings'}${where}${when}.` : `You have no ${kind}bookings${where}${when}.`,
  ];
  if (result.total > result.bookings.length) parts.push(`Here are ${result.bookings.length} of them. Open the Bookings page for the rest.`);
  if (/\b(?:cancel|change|move|reschedule|postpone|delete)\b/.test(text)) parts.push('I cannot book, change or cancel for you. Open the booking to do that yourself.');
  return { response: parts.join(' '), toolResult: result };
}
