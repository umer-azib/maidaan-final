import { dayName, rupees } from '../../utils/matchTime.js';
import type { AgentState, AgentUpdate } from '../state.js';
import { findSlotsTool } from '../tools/findSlotsTool.js';
import type { SlotSearchResult } from '../types.js';
import { areaNames, type SlotRequest } from '../understand/slotRequest.js';

const QUESTIONS = {
  SPORT: 'Which sport: cricket, badminton, padel or football?',
  DAY: 'Which day would you like to play?',
  SPORT_AND_DAY: 'Which sport and which day? For example: padel tomorrow evening.',
};

/** 19 becomes "7 PM", and 25 becomes "1 AM". */
const hourName = (hour: number): string => `${hour % 12 || 12} ${hour % 24 < 12 ? 'AM' : 'PM'}`;
function wishes({ sport, areas, dateFrom, dateTo, time, hours = 1, budget, budgetIsHourly }: SlotRequest): string {
  const when = time && (time.from === 0 ? `ending by ${hourName(Math.floor(time.endBy))}` : time.from === time.to ? `at ${hourName(time.from)}`
    : time.to >= 30 ? `from ${hourName(Math.ceil(time.from))}` : `starting between ${hourName(Math.ceil(time.from))} and ${hourName(Math.floor(time.to))}`);
  return [
    `${sport} for ${hours} ${hours === 1 ? 'hour' : 'hours'}`,
    areas?.length ? `in ${areaNames(areas)}` : 'in Lahore',
    dateFrom === dateTo || !dateTo ? `on ${dayName(dateFrom!)}` : `from ${dayName(dateFrom!)} to ${dayName(dateTo)}`,
    when, budget ? `up to ${rupees(budget)}${budgetIsHourly ? ' an hour' : ''}` : '',
  ].filter(Boolean).join(', ').replace(', in ', ' in ').replace(', on ', ' on ');
}

/** The headline. The cards below it show each venue, court, time and total. */
export function slotAnswer({ criteria, options, totalFound, question, problem }: SlotSearchResult): string {
  if (problem === 'OUTSIDE_LAHORE') return `Maidaan covers Lahore only for now, so I have no courts in ${criteria.unknownPlace}. Which area of Lahore suits you?`;
  if (problem === 'DATE_PASSED') return 'That day has passed. Which day would you like to play?';
  if (problem === 'DATE_TOO_FAR') return 'Courts can be booked up to 60 days ahead. Which earlier day suits you?';
  if (question) return QUESTIONS[question];
  const asked = wishes(criteria);
  if (!options.length) return `No court is free for ${asked}, and I found nothing close to it in the week after. Try another day or sport.`;
  if (!totalFound) return `No court is free for ${asked}. Here is the closest I found. Tap Book to open the slot picker. Nothing is booked yet.`;
  const more = totalFound > options.length ? ` Here are ${options.length} of them.` : '';
  return `${totalFound} ${totalFound === 1 ? 'court is' : 'courts are'} free for ${asked}.${more} Tap Book to open the slot picker. Nothing is booked yet.`;
}

/** Written without AI: every venue, price and time is the database's own. */
export async function slotSearchNode(state: AgentState): Promise<AgentUpdate> {
  const result = await findSlotsTool(state.userId, state.request);
  return { response: slotAnswer(result), toolResult: result };
}
