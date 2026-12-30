import type { Request, Response } from 'express';
import { selectedVenue } from '../middleware/venue.js';
import { BookingRepo, publicBooking } from '../models/bookingRepo.js';
import { SlotRepo, type OpeningHours, type Schedule } from '../models/slotRepo.js';
import { SupabaseRepo } from '../models/supabaseRepo.js';
import { VenueError, VenueRepo } from '../models/venueRepo.js';
import { serviceLocation } from '../config/locations.js';
import { refreshInbox } from '../services/inbox.js';
import { emitMatchEvent } from '../services/matchEvents.js';
import { announceSlots } from '../socket/socketServer.js';
import { parseMatchDetails } from '../utils/matchDetails.js';
import { sendRuleFailure } from '../utils/ruleFailure.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

function handler(run: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      if (req.params.id !== undefined && !UUID.test(req.params.id)) throw new VenueError(404, 'Not found.');
      await run(req, res);
    } catch (error) {
      if (error instanceof VenueError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      console.error('[SlotController]', (error as Error).message);
      res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  };
}

export function parseSchedule(body: any): Schedule {
  const { hours, courts, closedDates } = body || {};
  if (!Array.isArray(hours) || hours.length !== 7 || new Set(hours.map((day) => day?.weekday)).size !== 7)
    throw new VenueError(400, 'Set the hours for all seven days.');
  const cleanHours = hours.map((day: any): OpeningHours => {
    if (!Number.isInteger(day.weekday) || day.weekday < 0 || day.weekday > 6 || typeof day.isOpen !== 'boolean')
      throw new VenueError(400, 'Set the hours for all seven days.');
    if (!TIME.test(day.opens) || !(TIME.test(day.closes) || day.closes === '24:00'))
      throw new VenueError(400, 'Use 24-hour times such as 07:00. Midnight closing is 24:00.');
    if (day.closes <= day.opens) throw new VenueError(400, 'Closing time must be after opening time on the same day.');
    return { weekday: day.weekday, isOpen: day.isOpen, opens: day.opens, closes: day.closes };
  });
  if (!Array.isArray(courts) || courts.length > 100) throw new VenueError(400, 'Choose the slot length and price for each court.');
  const cleanCourts = courts.map((court: any) => {
    const minutes = Number(court?.slotMinutes);
    const price = court?.price === null || court?.price === '' || court?.price === undefined ? null : Number(court.price);
    if (!UUID.test(court?.id)) throw new VenueError(404, 'Playing space not found.');
    if (!Number.isInteger(minutes) || minutes < 30 || minutes > 240) throw new VenueError(400, 'Slot length must be 30 to 240 minutes.');
    if (price !== null && !(price > 0 && price <= 1_000_000 && Number.isInteger(Math.round(price * 1e6) / 1e4)))
      throw new VenueError(400, 'Enter a price above 0, with up to two decimal places.');
    return { id: court.id, slotMinutes: minutes, price };
  });
  if (!Array.isArray(closedDates) || closedDates.length > 200) throw new VenueError(400, 'Too many closed dates.');
  const cleanDates = closedDates.map((item: any) => {
    if (!isDate(item?.date)) throw new VenueError(400, 'Use YYYY-MM-DD for closed dates.');
    const reason = item.reason ?? '';
    if (typeof reason !== 'string' || reason.length > 100) throw new VenueError(400, 'A reason can have at most 100 characters.');
    return { date: item.date, reason: reason.trim() };
  });
  return { hours: cleanHours, courts: cleanCourts, closedDates: cleanDates };
}

/** Match fields from the app, plus the area of the venue the slot belongs to. */
async function linkedMatch(body: unknown, courtId: string) {
  const parsed = parseMatchDetails(body);
  if ('error' in parsed) throw new VenueError(400, parsed.error);
  const court = await SupabaseRepo.getHubCourtById(courtId);
  const venue = court && (await SupabaseRepo.getHubOwnerProfile(court.hubOwnerId));
  if (!venue) throw new VenueError(404, 'Venue not found.');
  return { ...parsed.details, area: serviceLocation(venue.city_id || 'lahore', venue.area_id || '').area?.name || venue.location };
}

export const SlotController = {
  /** GET /api/hubs/:id/calendar?date=YYYY-MM-DD */
  calendar: handler(async (req, res) => {
    const { date } = req.query;
    if (date !== undefined && !isDate(date)) throw new VenueError(400, 'Use YYYY-MM-DD for the date.');
    const result = await SlotRepo.calendar(req.params.id, (date as string) || null, req.auth!.userId);
    if (!result.success) return sendRuleFailure(res, result);
    res.json(result);
  }),

  /** GET /api/hub/schedule */
  schedule: handler(async (req, res) => {
    res.json(await SlotRepo.schedule(selectedVenue(req)));
  }),

  /** PUT /api/hub/schedule. Answers 409 with the affected bookings until the owner confirms. */
  saveSchedule: handler(async (req, res) => {
    const venueId = selectedVenue(req);
    const result = await SlotRepo.saveSchedule(venueId, parseSchedule(req.body), req.body.confirm === true);
    if (!result.success) {
      if (result.code !== 'SCHEDULE_CONFLICT') return sendRuleFailure(res, result);
      res.status(409).json({ error: result.error, code: result.code, conflicts: result.conflicts });
      return;
    }
    announceSlots({ venueId });
    res.json({ schedule: await SlotRepo.schedule(venueId), keptBookings: result.keptBookings });
  }),

  /** POST /api/bookings/reserve. Pay at the venue, with or without a match. */
  reserve: handler(async (req, res) => {
    const { courtId, startsAt, price, match } = req.body || {};
    if (typeof courtId !== 'string' || !UUID.test(courtId)) throw new VenueError(404, 'Playing space not found.');
    if (typeof startsAt !== 'string' || Number.isNaN(Date.parse(startsAt)) || typeof price !== 'number')
      throw new VenueError(400, 'Choose a slot first.');
    const details = match ? await linkedMatch(match, courtId) : null;
    const result = await SlotRepo.reserve(req.auth!.userId, courtId, startsAt, price, details);
    if (!result.success) return sendRuleFailure(res, result);
    announceSlots({ venueId: result.venueId });
    refreshInbox([result.booking.owner_id, result.booking.customer_id]);
    res.status(201).json({ booking: publicBooking(result.booking), matchId: result.matchId });
  }),

  /** POST /api/bookings/:id/match. Adds a match to a slot the captain already booked. */
  addMatch: handler(async (req, res) => {
    const userId = req.auth!.userId;
    const booking = await BookingRepo.accessible(userId, req.params.id);
    const slot = await VenueRepo.slotById(booking.slot_id);
    const result = await SlotRepo.addMatch(userId, booking.id, await linkedMatch(req.body, slot!.courtId));
    if (!result.success) return sendRuleFailure(res, result);
    announceSlots({ venueId: result.venueId });
    res.status(201).json({ matchId: result.matchId });
  }),

  /** POST /api/bookings/:id/cancel */
  cancel: handler(async (req, res) => {
    const { reason, cancelMatch } = req.body || {};
    if (reason !== undefined && reason !== null && typeof reason !== 'string') throw new VenueError(400, 'Write the reason as text.');
    const actor = req.auth!.userId;
    const result = await SlotRepo.cancel(actor, req.params.id, reason ?? null, cancelMatch === true);
    if (!result.success) return sendRuleFailure(res, result);
    if (result.matchId) emitMatchEvent('MATCH_CANCELLED', result.matchId, [result.customerId, ...result.affected]);
    announceSlots({ venueId: result.venueId });
    refreshInbox([result.customerId, result.ownerId]);
    res.json({ booking: publicBooking(await BookingRepo.accessible(actor, req.params.id)) });
  }),
};
