import type { CalendarCourt, CalendarSlot, SlotState, VenueDay } from '../types/calendar';

const DAY = 86400_000;
const PAKISTAN = 5 * 3600_000;
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const pakistanToday = (now = Date.now()): string => new Date(now + PAKISTAN).toISOString().slice(0, 10);
export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** "2027-01" becomes the weeks of that month. Empty cells are null. */
export function monthWeeks(month: string): (string | null)[][] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array(first.getUTCDay()).fill(null);
  for (let day = 1; day <= days; day++) cells.push(`${month}-${String(day).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}
export function moveMonth(month: string, by: number): string {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year, index - 1 + by, 1)).toISOString().slice(0, 7);
}
export const monthLabel = (month: string): string => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
export function dayLabel(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`;
}

/** "7:00 PM", always Pakistan time. */
export function slotTime(value: string): string {
  const time = new Date(Date.parse(value) + PAKISTAN);
  const hour = time.getUTCHours();
  return `${hour % 12 || 12}:${String(time.getUTCMinutes()).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}
/** "5:00 to 6:00 PM", so a slot fits on one line. */
export function shortTimes(from: string, to: string): string {
  const [start, end] = [slotTime(from), slotTime(to)];
  return start.slice(-2) === end.slice(-2) ? `${start.slice(0, -3)} to ${end}` : `${start} to ${end}`;
}
/** "07:00" becomes "7:00 AM" and "24:00" becomes "midnight". */
export function clockLabel(time: string): string {
  if (time === '24:00') return 'midnight';
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}:${time.slice(3, 5)} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** A slot passes while the screen is open, so the state follows the clock too. */
export const stateNow = (slot: Pick<CalendarSlot, 'startsAt' | 'state'>, now: number): SlotState =>
  Date.parse(slot.startsAt) <= now ? 'PASSED' : slot.state;

export function stateLabel(state: SlotState, spotsLeft: number | null): string {
  switch (state) {
    case 'AVAILABLE': return 'Available';
    case 'BOOKED': return 'Booked';
    case 'OPEN_MATCH': return `Open match, ${spotsLeft} ${spotsLeft === 1 ? 'spot' : 'spots'} left`;
    case 'MATCH_FULL': return 'Match full';
    case 'PASSED': return 'Time passed';
    case 'CLOSED': return 'Closed';
  }
}

export const rupees = (amount: number): string => `Rs. ${amount.toLocaleString('en-PK')}`;

/** "00:00" to "23:00". */
export const HOURS_OF_DAY = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`);
/** Closing at or before the opening time means the next day. Midnight still counts as the same evening. */
export const isNextDay = (opens: string, closes: string): boolean => closes !== '24:00' && closes <= opens;

/** One or more hours in a row on one court. */
export interface PickedSlots {
  court: CalendarCourt;
  slots: CalendarSlot[];
}
/** Adds a free hour next to the chosen ones, or takes one off. An hour somewhere else starts a new choice. */
export function pickSlot(picked: PickedSlots | null, court: CalendarCourt, slot: CalendarSlot): PickedSlots | null {
  if (picked?.court.id !== court.id) return { court, slots: [slot] };
  const { slots } = picked;
  const index = slots.findIndex((item) => item.startsAt === slot.startsAt);
  // Taking an hour out of the middle keeps the hours before it.
  if (index === 0) return slots.length > 1 ? { court, slots: slots.slice(1) } : null;
  if (index > 0) return { court, slots: slots.slice(0, index) };
  const same = (a: string, b: string) => Date.parse(a) === Date.parse(b);
  if (same(slots[slots.length - 1].endsAt, slot.startsAt)) return { court, slots: [...slots, slot] };
  if (same(slot.endsAt, slots[0].startsAt)) return { court, slots: [slot, ...slots] };
  return { court, slots: [slot] };
}
/** The hours a link asks for, when every one of them is still free. */
export function findSlots(day: VenueDay, wanted: { courtId: string; startsAt: string; hours: number }): PickedSlots | null {
  const court = day.courts.find((item) => item.id === wanted.courtId);
  const from = court?.slots.findIndex((slot) => Date.parse(slot.startsAt) === Date.parse(wanted.startsAt)) ?? -1;
  const slots = from < 0 ? [] : court!.slots.slice(from, from + wanted.hours);
  return slots.length === wanted.hours && slots.length > 0 && slots.every((slot) => slot.state === 'AVAILABLE') ? { court: court!, slots } : null;
}
export const slotsTotal = (slots: Pick<CalendarSlot, 'price'>[]): number => slots.reduce((sum, slot) => sum + slot.price, 0);
export const hoursLabel = (hours: number): string => `${Number(hours.toFixed(1))} ${hours === 1 ? 'hour' : 'hours'}`;

export type DayChoice = 'ANY' | 'TODAY' | 'TOMORROW' | 'WEEKEND' | (string & {});
/** The days behind a Discover choice. The weekend is Saturday and Sunday, without days that are over. */
export function dayRange(choice: DayChoice, today: string): { date?: string; dateTo?: string } {
  if (choice === 'ANY') return {};
  if (choice === 'TODAY') return { date: today };
  if (choice === 'TOMORROW') return { date: addDays(today, 1) };
  if (choice !== 'WEEKEND') return { date: choice };
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  if (weekday === 0) return { date: today };
  const saturday = addDays(today, 6 - weekday);
  return { date: saturday, dateTo: addDays(saturday, 1) };
}
