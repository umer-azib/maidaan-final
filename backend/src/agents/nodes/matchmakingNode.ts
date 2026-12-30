import { dayName, matchWhen } from '../../utils/matchTime.js';
import { AgentState, AgentUpdate } from '../state.js';
import { searchMatchesTool } from '../tools/searchMatchesTool.js';
import { sharedRAGEngine } from '../../rag/ragEngine.js';

export async function matchmakingNode(state: AgentState): Promise<AgentUpdate> {
  const { sport, area, skillLevel, message } = state;

  // 1. Execute deterministic tool
  const searchResult = await searchMatchesTool({
    sport,
    area,
    skillLevel,
    date: state.request.dateFrom,
    dateTo: state.request.dateTo,
  });

  const { matches, totalFound } = searchResult;

  // 2. Supplement with RAG join-request guidance if user asks about joining
  let joinSources: { source: string; section: string }[] = [];
  let joinGuidance = '';
  const normalizedMsg = (message || '').toLowerCase();
  if (normalizedMsg.includes('join') || normalizedMsg.includes('how') || normalizedMsg.includes('request')) {
    try {
      const ragResults = sharedRAGEngine.retrieve(message, { filterSource: 'join-requests.md', topK: 1 });
      if (ragResults.length > 0) {
        joinSources = [{ source: ragResults[0].source, section: ragResults[0].section }];
        joinGuidance = '\n\n📌 **How to Join**: Tap any open fixture on the Discover tab to inspect squad details and tap "Request to Join". The team captain will review your application.';
      }
    } catch {
      // Non-fatal
    }
  }

  // If zero matches found: enforce strict anti-hallucination rule
  if (totalFound === 0) {
    const filtersMentioned = [
      sport ? `sport: ${sport}` : null,
      area ? `area: ${area}` : null,
      skillLevel ? `skill: ${skillLevel}` : null,
      state.request.dateFrom ? `day: ${[...new Set([state.request.dateFrom, state.request.dateTo!])].map(dayName).join(' to ')}` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const noMatchText = (filtersMentioned
      ? `No open matches found matching your criteria (${filtersMentioned}) right now. Check back soon or broaden your search on the Discover tab!`
      : 'No open matches are currently scheduled. Check the Discover tab for newly listed games!') + joinGuidance;

    return {
      response: noMatchText,
      sources: joinSources.length > 0 ? joinSources : undefined,
      toolResult: searchResult,
    };
  }

  // 3. The text is built from the database, so every date, time and fee is the saved one.
  const topMatches = matches.slice(0, 3);
  const matchLines = topMatches.map(
    (m, i) =>
      `${i + 1}. **${m.title}** (${m.sport.toUpperCase()})\n   📍 ${m.venueName}, ${m.area}\n   📅 ${matchWhen(m.date, m.startTime)}\n   👥 ${m.openSlots} open slot${m.openSlots > 1 ? 's' : ''} left | Fee: ${m.contributionPerPlayer ? 'PKR ' + m.contributionPerPlayer : 'Free'}`
  );

  const fallbackText = `Found ${totalFound} matching fixture${totalFound > 1 ? 's' : ''}:\n\n${matchLines.join('\n\n')}\n\nYou can view the full squad and join directly from the Discover tab.${joinGuidance}`;

  return {
    response: fallbackText,
    sources: joinSources.length > 0 ? joinSources : undefined,
    toolResult: searchResult,
  };
}
