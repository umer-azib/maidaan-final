import { areaForAddress, findPlace, placeName, type Place } from '../../config/locations.js';
import type { Sport } from '../../models/supabaseRepo.js';
import { pakistanDay } from '../../utils/matchTime.js';

/** When a booking may start and must end, in hours after midnight of its day. 25 is 1 AM after that evening. */
export interface TimeWindow {
  from: number;
  to: number;
  endBy: number;
}
/** What a person asked for. Everything is optional: only the words they used are filled in. */
export interface SlotRequest {
  sport?: Sport;
  /** Ids of main areas or sub-areas. */
  areas?: string[];
  /** A place outside the areas Maidaan knows. */
  unknownPlace?: string;
  /** YYYY-MM-DD, Pakistan time. */
  dateFrom?: string;
  dateTo?: string;
  time?: TimeWindow;
  hours?: number;
  /** Rupees for the whole booking, or for each hour. */
  budget?: number;
  budgetIsHourly?: boolean;
  cheapestFirst?: boolean;
}

export const SPORTS: Sport[] = ['cricket', 'badminton', 'padel', 'football'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMBERS: Record<string, number> = { an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const OTHER_CITIES = /\b(karachi|islamabad|rawalpindi|faisalabad|multan|peshawar|quetta|sialkot|gujranwala|hyderabad|sargodha|bahawalpur|sahiwal|kasur|sheikhupura)\b/;

const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400_000).toISOString().slice(0, 10);
const weekday = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

export const findSport = (text: string): Sport | undefined =>
  SPORTS.map((sport) => ({ sport, at: text.toLowerCase().search(new RegExp(`\\b${sport}\\b`)) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)[0]?.sport;

/** Reads the first pattern that matches and takes it out of the text, so its numbers are not read twice. */
function take(state: { text: string }, pattern: RegExp): RegExpMatchArray | null {
  const match = state.text.match(pattern);
  if (match) state.text = state.text.replace(match[0], ' ; ');
  return match;
}

function readBudget(state: { text: string }): Pick<SlotRequest, 'budget' | 'budgetIsHourly'> {
  const money = String.raw`(?:rs\.?|pkr|rupees)`;
  const after = String.raw`(?:\s*(?:${money}|only|max))?(\s*(?:per|an|a|\/|each)\s*(?:hour|hr))?`;
  const match =
    take(state, new RegExp(String.raw`\b(?:under|below|less than|cheaper than|max(?:imum)?(?: of)?|up ?to|within|at most|not more than|no more than|budget(?: is| of)?)\s*${money}?\s*(\d+(?:\.\d+)?k|\d{3,6})\b(?!\s*(?:am|pm|hours?|hrs?))${after}`)) ??
    take(state, new RegExp(String.raw`\b${money}\s*(\d+(?:\.\d+)?k?)\b${after}`)) ??
    take(state, new RegExp(String.raw`\b(\d+(?:\.\d+)?k?)\s*${money}\b${after}`));
  if (!match) return {};
  const amount = match[1].endsWith('k') ? parseFloat(match[1]) * 1000 : Number(match[1]);
  return amount > 0 ? { budget: amount, ...(match[2] ? { budgetIsHourly: true } : {}) } : {};
}

function readHours(state: { text: string }): number | undefined {
  // "in 2 hours" is a starting time, not a length.
  if (/\bin (?:\d+|an|one|two|three) hours?\b/.test(state.text)) return undefined;
  const hours = take(state, /\b(\d+(?:\.\d+)?|an|one|two|three|four|five|six)[\s-]*(?:hours?|hrs?)\b/);
  const minutes = hours ? null : take(state, /\b(\d{2,3})[\s-]*(?:minutes?|mins?)\b/);
  const length = hours ? (NUMBERS[hours[1]] ?? Number(hours[1])) : minutes ? Number(minutes[1]) / 60 : 0;
  // Slots last a whole hour, so 90 minutes needs two.
  return length > 0 && length <= 12 ? Math.ceil(length) : undefined;
}

function readDates(state: { text: string }, today: string): Pick<SlotRequest, 'dateFrom' | 'dateTo'> {
  const day = (date: string) => ({ dateFrom: date, dateTo: date });
  const iso = take(state, /\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso && !Number.isNaN(Date.parse(iso[1]))) return day(iso[1]);

  const month = `(${MONTHS.join('|')})[a-z]*`;
  const dayFirst = take(state, new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+)?${month}\b(?:\s+(20\d{2}))?`));
  const monthFirst = dayFirst ? null : take(state, new RegExp(String.raw`\b${month}\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:am|pm|:))(?:\s+(20\d{2}))?`));
  const numeric = dayFirst || monthFirst ? null : take(state, /\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/);
  const parts = dayFirst ? [dayFirst[1], MONTHS.indexOf(dayFirst[2]) + 1, dayFirst[3]]
    : monthFirst ? [monthFirst[2], MONTHS.indexOf(monthFirst[1]) + 1, monthFirst[3]]
    : numeric ? [numeric[1], numeric[2], numeric[3]] : null;
  if (parts) {
    const [number, monthNumber, year] = parts;
    const written = (y: number) => `${y}-${String(monthNumber).padStart(2, '0')}-${String(number).padStart(2, '0')}`;
    let date = written(Number(year ?? today.slice(0, 4)));
    // "5 January" said in December means the next one.
    if (!year && date < addDays(today, -30)) date = written(Number(today.slice(0, 4)) + 1);
    const real = new Date(`${date}T00:00:00Z`);
    if (!Number.isNaN(real.getTime()) && real.toISOString().startsWith(date)) return day(date);
  }

  if (take(state, /\bday after tomorrow\b/)) return day(addDays(today, 2));
  if (take(state, /\b(?:tomorrow|tmrw|tomorow)\b/)) return day(addDays(today, 1));
  const weekend = take(state, /\b(?:(this|next|the|coming)\s+)?weekend\b/);
  if (weekend) {
    const now = weekday(today);
    const saturday = addDays(today, now === 0 ? -1 : 6 - now);
    if (weekend[1] === 'next') return { dateFrom: addDays(saturday, 7), dateTo: addDays(saturday, 8) };
    return { dateFrom: saturday < today ? today : saturday, dateTo: addDays(saturday, 1) };
  }
  const week = take(state, /\b(this|next)\s+week\b/);
  if (week) {
    const sunday = addDays(today, (7 - weekday(today)) % 7);
    return week[1] === 'this' ? { dateFrom: today, dateTo: sunday } : { dateFrom: addDays(sunday, 1), dateTo: addDays(sunday, 7) };
  }
  const named = take(state, new RegExp(String.raw`\b(?:(next|this|on|coming)\s+)?(${WEEKDAYS.join('|')})s?\b`)) ??
    take(state, /\b(next|this|on|coming)\s+(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)\b/);
  if (named) {
    const wanted = WEEKDAYS.findIndex((name) => name.startsWith(named[2].slice(0, 3)));
    const ahead = (wanted - weekday(today) + 7) % 7;
    return day(addDays(today, ahead === 0 && named[1] === 'next' ? 7 : ahead));
  }
  if (/\b(?:today|tonight|right now|this (?:morning|afternoon|evening))\b/.test(state.text)) return day(today);
  return {};
}

const CLOCK = String.raw`(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?`;
/** Without AM or PM, people booking a court mean the afternoon or evening, unless they say morning. */
function clock(hour: string, minutes: string | undefined, half: string | undefined, isMorning: boolean): number | null {
  const value = Number(hour);
  if (value > 24 || (half && (value > 12 || value < 1))) return null;
  const part = Number(minutes ?? 0) / 60;
  if (half === 'pm') return (value % 12) + 12 + part;
  // The hours just after midnight belong to the evening before.
  if (half === 'am') return (value % 12 < 5 ? (value % 12) + 24 : value) + part;
  if (value >= 12 || isMorning) return value + part;
  return value + (value === 0 ? 24 : 12) + part;
}

function readTime(state: { text: string }): Pick<SlotRequest, 'time' | 'hours'> {
  const { text } = state;
  const isMorning = /\bmorning\b/.test(text);
  const starting = (from: number, to: number, endBy = 48): Pick<SlotRequest, 'time'> => ({ time: { from, to, endBy } });

  const range = text.match(new RegExp(String.raw`\b(between|from)?\s*${CLOCK}\s*(?:-|–|to|and|till|until)\s*${CLOCK}(?!\d)`));
  if (range && (range[1] || range[4] || range[7] || range[3] || range[6])) {
    const end = clock(range[5], range[6], range[7], isMorning);
    let start = clock(range[2], range[3], range[4] ?? range[7], isMorning);
    if (start !== null && end !== null && start >= end && !range[4]) start = clock(range[2], range[3], 'am', false);
    if (start !== null && end !== null) {
      const until = end <= start ? end + 24 : end;
      if (range[1] === 'between') return starting(start, until - 1, until);
      return { ...starting(Math.floor(start), Math.ceil(start)), ...(until - start <= 12 ? { hours: Math.ceil(until - start) } : {}) };
    }
  }
  const limit = text.match(new RegExp(String.raw`\b(after|from|past|before|by|until|till)\s+${CLOCK}(?!\d)`));
  const edge = limit && clock(limit[2], limit[3], limit[4], isMorning);
  if (limit && edge !== null) return ['after', 'from', 'past'].includes(limit[1]) ? starting(edge!, 30) : starting(0, edge! - 1, edge!);
  const exact =
    text.match(new RegExp(String.raw`(?:\bat|\baround|\babout|@)\s*${CLOCK}(?!\d)`)) ??
    text.match(/\b(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/) ?? text.match(/\b(\d{1,2}):([0-5]\d)\b/);
  const at = exact && clock(exact[1], exact[2], exact[3], isMorning);
  if (exact && at !== null) return starting(Math.floor(at!), Math.ceil(at!));
  if (/\bmidnight\b/.test(text)) return starting(24, 24);
  if (/\bnoon\b/.test(text) && !/\bafternoon\b/.test(text)) return starting(12, 12);
  if (isMorning) return starting(5, 11);
  if (/\bafternoon\b/.test(text)) return starting(12, 16);
  if (/\bevening\b/.test(text)) return starting(17, 20);
  if (/\btonight\b/.test(text)) return starting(18, 27);
  if (/\b(?:late )?night\b/.test(text)) return starting(20, 27);
  return {};
}

export function readPlaces(message: string): Pick<SlotRequest, 'areas' | 'unknownPlace'> {
  const places = message.split(/\s+(?:or|and)\s+|[,;?]/i).map((part) => areaForAddress('lahore', part)).filter((place): place is Place => Boolean(place));
  if (places.length) return { areas: [...new Set(places.map((place) => place.subArea?.id ?? place.area.id))] };
  const city = message.toLowerCase().match(OTHER_CITIES);
  return city ? { unknownPlace: city[1][0].toUpperCase() + city[1].slice(1) } : {};
}
/** "DHA Phase 5 or Gulberg" */
export const areaNames = (ids: string[]): string =>
  ids.map((id) => placeName(findPlace('lahore', id) ?? {}) || id).join(' or ');

/** Reads sport, place, day, time, length and budget from a sentence, in Pakistan time. */
export function readSlotRequest(message: string, now = Date.now()): SlotRequest {
  const state = {
    text: message.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\b([ap])\.\s?m\.?/g, '$1m').replace(/[’]/g, "'"),
  };
  const places = readPlaces(message);
  // Area names hold numbers too, as in "DHA Phase 5" and "Block 3".
  state.text = state.text.replace(/\b(phase|block|sector|gulberg|askari|town)\s*-?\s*\d+\b/g, ' ; ');
  const budget = readBudget(state);
  const hours = readHours(state);
  const dates = readDates(state, pakistanDay(0, now));
  const time = readTime(state);
  const sport = findSport(message);
  return {
    ...(sport ? { sport } : {}),
    ...places,
    ...budget,
    ...dates,
    ...time,
    ...(hours ? { hours } : {}),
    ...(/\b(?:cheap(?:er|est)?|lowest price|least expensive)\b/.test(state.text) ? { cheapestFirst: true } : {}),
  };
}
