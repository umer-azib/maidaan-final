import type { AssistantThreadState } from '../store/assistantHistoryCore';
import type { CoachSport } from '../types';
import type { SavedAssistantMessage } from '../types/assistantHistory';

export const COACH_SPORTS: CoachSport[] = ['cricket', 'football', 'padel', 'badminton'];
export type CoachThreads = Record<CoachSport, AssistantThreadState>;
export type ChatMessage = SavedAssistantMessage & { sport: CoachSport };
/** Where the newest chat starts. Everything up to `after`, and unsent questions in `hidden`, belong to earlier chats. */
export interface ChatStart { after: number; hidden: string[] }

const isSaved = (message: SavedAssistantMessage) => /^\d+$/.test(message.id);

/** The server keeps one history per sport. This shows them as one chat, in the order things were said. */
export function mergeCoachThreads(threads: CoachThreads): ChatMessage[] {
  const all = COACH_SPORTS.flatMap((sport) =>
    threads[sport].messages.filter((message) => !message.details.error).map((message) => ({ ...message, sport })));
  // Saved messages are numbered by the server. The device's clock may be wrong, so it is not used for them.
  const merged = all.filter(isSaved).sort((a, b) => Number(a.id) - Number(b.id));
  for (const message of all.filter((item) => !isSaved(item))) {
    const later = threads[message.sport].sending ? -1 : merged.findIndex((item) => item.createdAt > message.createdAt);
    merged.splice(later < 0 ? merged.length : later, 0, message);
  }
  // One history may reach further back than another. Older messages wait until no turn would be missing between them.
  const from = Math.max(0, ...COACH_SPORTS.filter((sport) => threads[sport].nextBefore).map((sport) => Number(threads[sport].nextBefore) || 0));
  return merged.filter((message) => !isSaved(message) || Number(message.id) >= from);
}

/** The histories that must load more before earlier messages can be shown. */
export function threadsToExtend(threads: CoachThreads): CoachSport[] {
  const open = COACH_SPORTS.filter((sport) => threads[sport].nextBefore);
  const from = Math.max(0, ...open.map((sport) => Number(threads[sport].nextBefore) || 0));
  return open.filter((sport) => Number(threads[sport].nextBefore) === from);
}

export const inNewestChat = (message: ChatMessage, start: ChatStart | null): boolean =>
  !start || (!start.hidden.includes(message.clientMessageId) && (!isSaved(message) || Number(message.id) > start.after));

/** Starting a new chat only hides the messages so far. Nothing is deleted. */
export const startAfter = (messages: ChatMessage[]): ChatStart => ({
  after: Math.max(0, ...messages.filter(isSaved).map((message) => Number(message.id))),
  hidden: messages.filter((message) => !isSaved(message)).map((message) => message.clientMessageId),
});

/** The question to offer again: only when it is the last thing in the chat. */
export function failedQuestion(messages: ChatMessage[], threads: CoachThreads) {
  const last = messages.at(-1);
  const failed = last && threads[last.sport].failedTurn;
  return last?.role === 'user' && failed?.clientMessageId === last.clientMessageId ? { ...failed, sport: last.sport } : null;
}

const ground = (sport: CoachSport) => (sport === 'cricket' || sport === 'football' ? 'ground' : 'court');
export const suggestions = (sport: CoachSport) => [
  { label: 'Find me a court', icon: 'location-outline', question: `Find me a ${sport} ${ground(sport)} tomorrow evening` },
  { label: 'Show my bookings', icon: 'calendar-outline', question: 'Show my bookings' },
  { label: 'Improve my game', icon: 'trending-up-outline', question: `How can I improve at ${sport}?` },
  { label: 'Find a match', icon: 'people-outline', question: `Find me a ${sport} match to join` },
] as const;
