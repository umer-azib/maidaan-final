/** Pakistan is UTC+5 all year. These never use the phone's own time zone. */
const PAKISTAN = 5 * 3600_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function local(value: string | number | null | undefined): Date | null {
  const at = typeof value === 'number' ? value : Date.parse(value ?? '');
  return Number.isFinite(at) ? new Date(at + PAKISTAN) : null;
}
/** "7:18 PM", or an empty text when there is no valid time. */
export function clockTime(value?: string | number | null): string {
  const at = local(value);
  if (!at) return '';
  const hour = at.getUTCHours();
  return `${hour % 12 || 12}:${String(at.getUTCMinutes()).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}
/** "30 Dec" */
export function shortDate(value?: string | number | null): string {
  const at = local(value);
  return at ? `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}` : '';
}
/** "30 Dec 2026" */
export function fullDate(value?: string | number | null): string {
  const at = local(value);
  return at ? `${shortDate(value)} ${at.getUTCFullYear()}` : '';
}
/** "30 Dec, 7:18 PM" */
export const dateAndTime = (value?: string | number | null): string =>
  local(value) ? `${shortDate(value)}, ${clockTime(value)}` : '';
/** The time for something from today, otherwise the date. */
export function timeOrDate(value?: string | number | null, now = Date.now()): string {
  return fullDate(value) === fullDate(now) ? clockTime(value) : shortDate(value);
}
