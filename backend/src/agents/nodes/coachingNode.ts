import { AgentState, AgentUpdate } from '../state.js';
import { getAIProvider } from '../../ai/providerFactory.js';
import { CoachSport, type ConversationMessage } from '../../ai/types.js';
import { SupabaseRepo, type SkillLevel } from '../../models/supabaseRepo.js';
import type { PreviousTurn } from '../../services/assistantHistory.js';

/** Earlier coaching turns only. Answers about bookings, matches or requests never go to the AI. */
function coachingTurns(previous: PreviousTurn[]): ConversationMessage[] {
  return previous
    .filter(({ toolResult, action }) => !action && (!toolResult || toolResult.tool === 'coachingProvider'))
    .slice(-4)
    .flatMap(({ question, answer }): ConversationMessage[] => [
      { role: 'user', content: question.slice(0, 1500) },
      { role: 'assistant', content: answer.slice(0, 1500) },
    ]);
}

async function savedLevel(userId: string, sport: CoachSport): Promise<SkillLevel | undefined> {
  try {
    return (await SupabaseRepo.getPlayerProfile(userId))?.sport_skills?.[sport];
  } catch {
    // Tips still work without the level.
    return undefined;
  }
}

export async function coachingNode(state: AgentState): Promise<AgentUpdate> {
  const { userId, message, sport, skillLevel } = state;

  const resolvedSport: CoachSport = (sport && ['cricket', 'football', 'badminton', 'padel'].includes(sport))
    ? (sport as CoachSport)
    : 'cricket';

  try {
    const provider = getAIProvider();
    const conversation = coachingTurns(state.previous);
    const level = skillLevel ?? (await savedLevel(userId, resolvedSport));
    const coachResponse = await provider.generateCoachResponse({
      sport: resolvedSport,
      message,
      ...(conversation.length ? { conversation } : {}),
      ...(level ? { skillLevel: level } : {}),
    });

    return {
      response: coachResponse.message,
      synthesis: {provider: coachResponse.provider, usedBackup: coachResponse.usedBackup ?? false},
      toolResult: {
        tool: 'coachingProvider',
        sport: coachResponse.sport,
        provider: coachResponse.provider,
        usedBackup: coachResponse.usedBackup ?? false,
        isFallback: false,
        requestId: coachResponse.requestId,
      },
    };
  } catch (error: any) {
    // The coach screen shows the problem with a Retry button.
    if (state.assistant === 'coach') throw error;
    // Deterministic fallback drill if coach provider throws
    const fallbackDrills: Record<CoachSport, string> = {
      cricket: 'Focus on balance during your stance. Keep your eyes level and practice 20 stationary ball front foot drives.',
      football: 'Work on your first touch using both the inside and outside of your foot against a wall for 3 sets of 20 touches.',
      badminton: 'Execute the split-step as your opponent strikes the shuttlecock. Perform 4-corner shadow footwork for 3 sets of 45 seconds.',
      padel: 'Keep your racket head up and take short, compact preparation steps. Practice 15 cross-court wall rebound drives.',
    };

    const drill = fallbackDrills[resolvedSport] || fallbackDrills.cricket;

    return {
      response: `[Offline coaching guidance - ${resolvedSport.toUpperCase()}]\nLive AI is currently unavailable.\n\n${drill}\n\n*Tip: Stop immediately and consult a doctor if you feel sharp pain or injury.*`,
      toolResult: {
        tool: 'coachingProvider',
        sport: resolvedSport,
        provider: 'offline',
        isFallback: true,
      },
    };
  }
}
