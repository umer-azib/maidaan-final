/** Resolve the existing quick presets before sending canonical values to the API. */
export function normalizeMatchSchedule(
  date: string,
  time: string,
  now = Date.now(),
) {
  const local = new Date(now + 5 * 60 * 60 * 1000);
  const label = date.trim().toLowerCase();
  if (label === "tomorrow") local.setUTCDate(local.getUTCDate() + 1);
  const weekdays = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  const weekday = weekdays.indexOf(label);
  if (weekday >= 0)
    local.setUTCDate(
      local.getUTCDate() + ((weekday - local.getUTCDay() + 7) % 7 || 7),
    );
  const matchDate =
    ["today", "tonight", "tomorrow"].includes(label) || weekday >= 0
      ? local.toISOString().slice(0, 10)
      : date.trim();
  const start = time.split(/\s*[-–]\s*/)[0].trim();
  const parsed = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(start);
  const startTime = parsed
    ? `${String((Number(parsed[1]) % 12) + (parsed[3].toUpperCase() === "PM" ? 12 : 0)).padStart(2, "0")}:${parsed[2]}`
    : start;
  return { date: matchDate, startTime };
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "18:00:00" becomes "6:00 PM". Anything else is shown as it is. */
export function formatMatchTime(time = ""): string {
  const parts = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time.trim());
  if (!parts) return time;
  const hour = Number(parts[1]);
  return `${hour % 12 || 12}:${parts[2]} ${hour < 12 ? "AM" : "PM"}`;
}

/** "2027-01-03" becomes "Sun 3 Jan". The date is already in Pakistan time. */
export function formatMatchDate(date = ""): string {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime())) return date;
  return `${DAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`;
}

export const formatMatchWhen = (date?: string, time?: string): string =>
  [formatMatchDate(date), formatMatchTime(time)].filter(Boolean).join(", ");
