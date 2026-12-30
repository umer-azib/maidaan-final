import type { AgentState, AgentUpdate } from '../state.js';
import { myMatchesTool, type PlayPart } from '../tools/myPlayTools.js';

const NAMES: Record<PlayPart, string> = { UPCOMING: 'upcoming matches', PAST: 'past matches', REQUESTS: 'join requests waiting for an answer', INVITES: 'open invites' };

/** Written without AI, from this person's own matches, requests and invites. */
export async function myMatchesNode(state: AgentState): Promise<AgentUpdate> {
  const text = state.message.toLowerCase();
  const parts: PlayPart[] = [];
  if (/\bmatch(?:es)?\b|\bgames?\b|\bfixtures?\b|\bplay(?:ing|ed)?\b/.test(text)) parts.push(/\b(?:past|previous|old|last|history|played|completed)\b/.test(text) ? 'PAST' : 'UPCOMING');
  if (/\brequest/.test(text)) parts.push('REQUESTS');
  if (/\binvit/.test(text)) parts.push('INVITES');
  // "My matches" on its own also shows what is waiting for an answer.
  if (!parts.length || (parts.length === 1 && parts[0] === 'UPCOMING')) parts.splice(0, parts.length, 'UPCOMING', 'REQUESTS', 'INVITES');
  const result = await myMatchesTool(state.userId, parts);
  if (!result.items.length) {
    const names = parts.map((part) => NAMES[part]);
    return { response: `You have no ${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]}.`, toolResult: result };
  }
  const count = (kind: string, one: string, many: string) => {
    const number = result.items.filter((item) => item.kind === kind).length;
    return number ? `${number} ${number === 1 ? one : many}` : '';
  };
  const isPast = parts.includes('PAST');
  const counts = [
    count('INVITE', 'invite waiting for your answer', 'invites waiting for your answer'),
    count('REQUEST', 'join request waiting for the captain', 'join requests waiting for the captain'),
    count('MATCH', isPast ? 'past match' : 'upcoming match', isPast ? 'past matches' : 'upcoming matches'),
  ].filter(Boolean);
  const more = result.total > result.items.length ? ` Here are ${result.items.length} of ${result.total}. My Matches has the rest.` : '';
  return { response: `You have ${counts.join(', ')}.${more}`, toolResult: result };
}
