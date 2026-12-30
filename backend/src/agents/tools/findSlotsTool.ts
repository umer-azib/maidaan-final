import { findPlace, inChosenAreas } from '../../config/locations.js';
import { SlotRepo, type FreeCourtDay } from '../../models/slotRepo.js';
import { pakistanDay } from '../../utils/matchTime.js';
import type { SlotRequest } from '../understand/slotRequest.js';
import type { SlotOption, SlotSearchResult } from '../types.js';

const LAST_DAY = 60;
const SHOWN = 5;
const HOUR = 3600_000;
type Complete = SlotRequest & Required<Pick<SlotRequest, 'sport' | 'dateFrom' | 'dateTo'>>;
interface Option extends SlotOption {
  areaId: string | null;
  subAreaId: string | null;
  /** Hours after midnight of the day the evening belongs to. */
  start: number;
}

/** Every run of free hours of the wanted length. Prices and times are the database's own. */
function runs(days: FreeCourtDay[], hours: number): Option[] {
  return days.flatMap((day) => {
    const midnight = Date.parse(`${day.date}T00:00:00+05:00`);
    return day.slots.flatMap((_, index) => {
      const chosen = day.slots.slice(index, index + hours);
      const first = Date.parse(chosen[0][0]);
      if (chosen.length < hours || chosen.some(([startsAt], i) => Date.parse(startsAt) !== first + i * HOUR)) return [];
      return [{
        venueId: day.venueId, venueName: day.venueName, location: day.location, demoListing: day.isDemo, areaId: day.areaId, subAreaId: day.subAreaId,
        courtId: day.courtId, courtName: day.courtName, date: day.date, hours, start: (first - midnight) / HOUR,
        startsAt: new Date(first).toISOString(), endsAt: new Date(first + hours * HOUR).toISOString(),
        total: chosen.reduce((sum, [, price]) => sum + Number(price), 0),
      }];
    });
  });
}
const visible = ({ areaId: _area, subAreaId: _sub, start: _start, ...option }: Option, nearest?: SlotOption['nearest']): SlotOption =>
  nearest ? { ...option, nearest } : option;

const centre = (areaId?: string | null, subAreaId?: string | null) => {
  const place = findPlace('lahore', subAreaId) ?? findPlace('lahore', areaId);
  const box = place?.subArea?.box ?? place?.area.box;
  return box && [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
};
function distance(option: Option, areas: string[]): number {
  const here = centre(option.areaId, option.subAreaId);
  const gaps = areas.map((id) => centre(id, id)).map((there) => (here && there ? Math.hypot(here[0] - there[0], here[1] - there[1]) : 99));
  return Math.min(...gaps);
}

/**
 * Free courts for a request, read from the same slots as the calendar. When nothing fits, it offers the nearest
 * time, area and price, and then the next free day. It only reads: booking happens in the slot picker.
 */
export async function findSlotsTool(userId: string, request: SlotRequest, now = Date.now()): Promise<SlotSearchResult> {
  const today = pakistanDay(0, now);
  const lastDay = pakistanDay(LAST_DAY, now);
  const answer = (rest: Partial<SlotSearchResult>): SlotSearchResult => ({ tool: 'findSlotsTool', criteria: request, options: [], totalFound: 0, ...rest });
  if (request.unknownPlace) return answer({ problem: 'OUTSIDE_LAHORE' });
  if (!request.sport || !request.dateFrom) return answer({ question: request.sport ? 'DAY' : request.dateFrom ? 'SPORT' : 'SPORT_AND_DAY' });
  if ((request.dateTo ?? request.dateFrom) < today) return answer({ problem: 'DATE_PASSED' });
  if (request.dateFrom > lastDay) return answer({ problem: 'DATE_TOO_FAR' });

  const wanted: Complete = { ...request, sport: request.sport, dateFrom: request.dateFrom, dateTo: request.dateTo ?? request.dateFrom };
  const hours = wanted.hours ?? 1;
  const budget = wanted.budget && (wanted.budgetIsHourly ? wanted.budget * hours : wanted.budget);
  const areas = wanted.areas ?? [];
  const inArea = (option: Option) => inChosenAreas(option, areas);
  const inBudget = (option: Option) => !budget || option.total <= budget;
  const inTime = ({ start }: Option) => !wanted.time || (start >= wanted.time.from && start <= wanted.time.to && start + hours <= wanted.time.endBy);
  const timeGap = ({ start }: Option) => (wanted.time ? Math.max(wanted.time.from - start, start - Math.min(wanted.time.to, wanted.time.endBy - hours), 0) : 0);
  const bySoonest = (a: Option, b: Option) => a.startsAt.localeCompare(b.startsAt) || a.total - b.total;
  const byPrice = (a: Option, b: Option) => a.total - b.total || a.startsAt.localeCompare(b.startsAt);

  const all = runs(await SlotRepo.freeSlots(userId, wanted.sport, wanted.dateFrom, wanted.dateTo), hours);
  const found = all.filter((option) => inArea(option) && inBudget(option) && inTime(option)).sort(wanted.cheapestFirst ? byPrice : bySoonest);
  if (found.length) {
    // One card for each court, so five times on one court do not hide the others.
    const courts = found.filter((option, index) => found.findIndex((other) => other.courtId === option.courtId) === index);
    return answer({ options: courts.slice(0, SHOWN).map((option) => visible(option)), totalFound: courts.length });
  }

  const nearest: SlotOption[] = [];
  const offer = (label: SlotOption['nearest'], options: Option[], order: (a: Option, b: Option) => number) => {
    const best = options.sort(order)[0];
    if (best && !nearest.some((option) => option.courtId === best.courtId && option.startsAt === best.startsAt)) nearest.push(visible(best, label));
  };
  const nearestOf = (options: Option[]) => {
    if (wanted.time) offer('TIME', options.filter((option) => inArea(option) && inBudget(option)), (a, b) => timeGap(a) - timeGap(b) || bySoonest(a, b));
    if (areas.length) offer('AREA', options.filter((option) => inTime(option) && inBudget(option)), (a, b) => distance(a, areas) - distance(b, areas) || byPrice(a, b));
    if (budget) offer('PRICE', options.filter((option) => inArea(option) && inTime(option)), byPrice);
  };
  nearestOf(all);
  if (!nearest.length) {
    const from = pakistanDay(1, Date.parse(`${wanted.dateTo}T00:00:00Z`) - 5 * HOUR);
    if (from <= lastDay) {
      const later = runs(await SlotRepo.freeSlots(userId, wanted.sport, from, pakistanDay(6, Date.parse(`${from}T00:00:00Z`) - 5 * HOUR)), hours);
      offer('DAY', later.filter((option) => inArea(option) && inTime(option) && inBudget(option)), bySoonest);
      if (!nearest.length) nearestOf(later);
    }
  }
  // Several wishes at once can rule out every offer above, so the closest court of all is still worth showing.
  if (!nearest.length) offer('TIME', all, (a, b) => Number(!inArea(a)) - Number(!inArea(b)) || timeGap(a) - timeGap(b) || byPrice(a, b));
  return answer({ options: nearest });
}
