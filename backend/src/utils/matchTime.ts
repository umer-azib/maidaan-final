// Fixtures currently use Pakistan local dates and times, independent of server timezone.
export function isUpcomingMatch(date: string, startTime: string, now = Date.now()): boolean {
  const start = Date.parse(`${date}T${startTime}+05:00`);
  return Number.isFinite(start) && start > now;
}

const PAKISTAN = 5 * 3600_000;
/** Today in Pakistan plus some days, as YYYY-MM-DD. */
export const pakistanDay = (plusDays = 0, now = Date.now()): string =>
  new Date(now + PAKISTAN + plusDays * 86400_000).toISOString().slice(0, 10);

/** "2026-12-30" and "20:30:00" become "Wed 30 Dec, 8:30 PM". */
export function matchWhen(date: string, startTime: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  const [hour, minute] = startTime.split(':').map(Number);
  if (Number.isNaN(day.getTime()) || !Number.isFinite(hour) || !Number.isFinite(minute)) return `${date} ${startTime}`.trim();
  const [weekday, number, month] = [day.toUTCString().slice(0, 3), day.getUTCDate(), day.toUTCString().slice(8, 11)];
  return `${weekday} ${number} ${month}, ${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

const clockTime = (value: string): string => {
  const time = new Date(Date.parse(value) + PAKISTAN);
  return `${time.getUTCHours() % 12 || 12}:${String(time.getUTCMinutes()).padStart(2, '0')} ${time.getUTCHours() < 12 ? 'AM' : 'PM'}`;
};
/** "Thu 31 Dec" in Pakistan, from a day or a moment. */
export const dayName = (value: string): string =>
  matchWhen(value.length === 10 ? value : new Date(Date.parse(value) + PAKISTAN).toISOString().slice(0, 10), '00:00').split(',')[0];
/** "7:00 PM to 9:00 PM", Pakistan time. */
export const span = (from: string, to: string): string => `${clockTime(from)} to ${clockTime(to)}`;
export const rupees = (amount: number): string => `Rs. ${amount.toLocaleString('en-PK')}`;
