import type { CalendarSlot, SlotState } from '../types/calendar';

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
