import type { AgentState, AgentUpdate } from '../state.js';

/** Someone asked for another person's details. No data is read for this answer. */
export async function privateNode(_state: AgentState): Promise<AgentUpdate> {
  return {
    response: "I can only show your own bookings, matches and requests. Other people's bookings, contact details and account details are private.",
    toolResult: null,
  };
}
