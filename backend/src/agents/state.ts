import { Annotation } from '@langchain/langgraph';
import { Role, Sport, SkillLevel } from '../models/supabaseRepo.js';
import { AgentIntent, AgentToolResult, CaptainActionSummary } from './types.js';
import type { AssistantKind, PreviousTurn } from '../services/assistantHistory.js';
import type { SlotRequest } from './understand/slotRequest.js';
import { RetrievedKnowledge, SourceMetadata } from '../rag/types.js';

export const AgentStateAnnotation = Annotation.Root({
  userId: Annotation<string>(),
  role: Annotation<Role | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
  message: Annotation<string>(),
  roles: Annotation<Role[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  /** Which screen asked. The coach's open sport tab is used when no sport is named. */
  assistant: Annotation<AssistantKind>({
    reducer: (_, next) => next,
    default: () => 'concierge',
  }),
  defaultSport: Annotation<Sport | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
  /** Earlier turns of this person's own conversation, oldest first. */
  previous: Annotation<PreviousTurn[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  request: Annotation<SlotRequest>({
    reducer: (_, next) => next,
    default: () => ({}),
  }),
  intent: Annotation<AgentIntent>({
    reducer: (_, next) => next,
    default: () => 'GENERAL',
  }),
  sport: Annotation<Sport | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
  area: Annotation<string | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
  skillLevel: Annotation<SkillLevel | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
  toolResult: Annotation<AgentToolResult | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
  response: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  synthesis: Annotation<{provider: string; usedBackup: boolean} | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
  action: Annotation<CaptainActionSummary | null>({
    reducer: (_, next) => (next !== undefined ? next : null),
    default: () => null,
  }),
  error: Annotation<string | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
  retrievedKnowledge: Annotation<RetrievedKnowledge[] | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
  sources: Annotation<SourceMetadata[] | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
  requestId: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  startTime: Annotation<number>({
    reducer: (_, next) => next,
    default: () => Date.now(),
  }),
});

export type AgentState = typeof AgentStateAnnotation.State;
export type AgentUpdate = typeof AgentStateAnnotation.Update;
