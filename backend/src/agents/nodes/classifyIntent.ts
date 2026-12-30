import { generateAIText, isAIConfigured } from '../../ai/providerFactory.js';
import { AgentState, AgentUpdate } from '../state.js';
import { AgentClassificationResult, AgentIntent } from '../types.js';
import { supervisorPrompt } from '../prompts/supervisor.js';
import { Sport, SkillLevel } from '../../models/supabaseRepo.js';
import { actionStore } from '../actions/actionStore.js';
import { asksAboutSomeoneElse } from '../understand/privacy.js';
import { areaNames, findSport, readPlaces, readSlotRequest, type SlotRequest } from '../understand/slotRequest.js';
import { pakistanDay } from '../../utils/matchTime.js';

const VALID_INTENTS: Set<AgentIntent> = new Set([
  'MATCHMAKING',
  'COACHING',
  'WEATHER',
  'GENERAL',
  'HUB_DISCOVERY',
  'CAPTAIN',
  'MY_BOOKINGS',
  'MY_MATCHES',
  'SLOT_SEARCH',
]);

const VALID_SPORTS: Set<Sport> = new Set(['cricket', 'football', 'badminton', 'padel']);
const VALID_SKILLS: Set<SkillLevel> = new Set(['beginner', 'intermediate', 'advanced']);

/**
 * Deterministic fallback classifier based on keyword heuristic rules.
 * Runs whenever LLM is unavailable, times out, or returns invalid JSON.
 */
export function deterministicFallbackClassifier(message: string): AgentClassificationResult {
  const normalized = message.toLowerCase();

  // Extract Sport
  let extractedSport: Sport | undefined;
  for (const s of ['cricket', 'football', 'badminton', 'padel'] as Sport[]) {
    if (normalized.includes(s)) {
      extractedSport = s;
      break;
    }
  }

  // Extract Area (common Lahore sports hubs)
  let extractedArea: string | undefined;
  const commonAreas = ['gulberg', 'dha', 'model town', 'johar town', 'cantt', 'bahria', 'lahore'];
  for (const a of commonAreas) {
    if (normalized.includes(a)) {
      extractedArea = a.charAt(0).toUpperCase() + a.slice(1);
      break;
    }
  }

  // If no common area matched, look for "in <area>" or "near <area>"
  if (!extractedArea) {
    const areaMatch = normalized.match(/(?:in|near|around)\s+([a-z0-9_-]+)(?:$|\s)/i);
    if (areaMatch && areaMatch[1]) {
      const candidate = areaMatch[1].trim();
      const nonAreaWords = ['my', 'a', 'the', 'an', 'some', 'any', 'verified', 'open', 'outdoor', 'indoor'];
      if (!nonAreaWords.includes(candidate)) {
        extractedArea = candidate.charAt(0).toUpperCase() + candidate.slice(1);
      }
    }
  }

  // Extract Skill Level
  let extractedSkill: SkillLevel | undefined;
  if (normalized.includes('beginner') || normalized.includes('novice')) {
    extractedSkill = 'beginner';
  } else if (normalized.includes('intermediate') || normalized.includes('mid-level') || normalized.includes('medium')) {
    extractedSkill = 'intermediate';
  } else if (/\b(?:advanced|expert|pro)\b/.test(normalized)) {
    extractedSkill = 'advanced';
  }

  // 1. Captain Assistant Keywords (Possessive match/fixture queries or join request inquiries)
  const captainPatterns = [
    'my match',
    'my matches',
    'my fixture',
    'my fixtures',
    'my open slot',
    'open slots in my',
    'slots in my match',
    'which of my matches',
    'which fixture needs more players',
    'needs more players',
    'join request',
    'join requests',
    'pending request',
    'pending requests',
    'who requested to join',
    'requests for my',
    'requests sent to my',
    'captain dashboard',
    'as a captain',
    'my team',
    'create match',
    'create a match',
    'schedule match',
    'schedule a match',
    'host a match',
    'host match',
    'organize a match',
    'organize match',
    'accept request',
    'accept join request',
    'reject request',
    'reject join request',
    'decline request',
    'decline join request',
    'confirm action',
    'confirm match',
  ];

  const isMatchCreation =
    /\b(?:create|schedule|host|organize)\s+(?:a\s+)?(?:(?:cricket|football|badminton|padel)\s+)?(?:match|fixture|game)\b/i.test(normalized) ||
    normalized.includes('create match') ||
    normalized.includes('schedule match') ||
    normalized.includes('host match') ||
    normalized.includes('organize match');

  const isRequestAction =
    /\b(?:accept|approve|reject|decline)\s+(?:the\s+|this\s+|a\s+)?(?:join\s+|pending\s+)?request\b/i.test(normalized) ||
    /\b(?:accept|approve|reject|decline)\s+.*?\s+(?:request|applicant)\b/i.test(normalized);

  const isConfirmation =
    normalized === 'confirm' ||
    normalized.startsWith('confirm ') ||
    normalized === 'yes create it' ||
    normalized === 'yes reject it' ||
    normalized === 'yes' ||
    normalized === 'cancel action';

  if (isMatchCreation || isRequestAction || isConfirmation || captainPatterns.some((p) => normalized.includes(p))) {
    return {
      intent: 'CAPTAIN',
      sport: extractedSport,
      area: extractedArea,
      skillLevel: extractedSkill,
      confidence: 0.95,
      reasoning: 'Deterministic fallback matched captain management query.',
    };
  }

  // 2. Weather Intent Keywords
  const weatherKeywords = [
    'weather',
    'rain',
    'raining',
    'temperature',
    'forecast',
    'outdoor',
    'indoor',
    'outside',
    'inside',
    'wind',
    'storm',
    'humidity',
    'sunny',
    'hot',
    'cold',
  ];
  if (weatherKeywords.some((kw) => normalized.includes(kw))) {
    return {
      intent: 'WEATHER',
      sport: extractedSport,
      area: extractedArea,
      skillLevel: extractedSkill,
      confidence: 0.9,
      reasoning: 'Deterministic fallback matched weather keywords.',
    };
  }

  // 3. Coaching Intent Keywords
  const coachingKeywords = [
    'coach',
    'drill',
    'training',
    'improve',
    'technique',
    'practice',
    'how to play',
    'teach',
    'tips',
    'skills',
    'learn',
    'batting',
    'bowling',
    'bowl',
    'bat',
    'footwork',
    'smash',
    'serve',
    'backhand',
    'forehand',
    'bandeja',
    'stamina',
    'tactics',
    'form',
    'stance',
  ];
  if (coachingKeywords.some((kw) => normalized.includes(kw))) {
    return {
      intent: 'COACHING',
      sport: extractedSport || 'cricket',
      area: extractedArea,
      skillLevel: extractedSkill,
      confidence: 0.9,
      reasoning: 'Deterministic fallback matched coaching keywords.',
    };
  }

  // 4. Hub Discovery Keywords (Venues, courts, complexes, sports grounds)
  // Concept definition queries like "What does verified hub mean?" or "What is a verified hub?" route to GENERAL
  const isDefinitionQuery =
    (normalized.includes('what does') || normalized.includes('what is') || normalized.includes('explain')) &&
    (normalized.includes('mean') || normalized.includes('concept') || normalized.includes('definition'));

  const hubKeywords = [
    'hub',
    'hubs',
    'venue',
    'venues',
    'court',
    'courts',
    'facility',
    'facilities',
    'sports ground',
    'sports complex',
    'verified hub',
  ];
  if (!isDefinitionQuery && hubKeywords.some((kw) => normalized.includes(kw))) {
    return {
      intent: 'HUB_DISCOVERY',
      sport: extractedSport,
      area: extractedArea,
      skillLevel: extractedSkill,
      confidence: 0.9,
      reasoning: 'Deterministic fallback matched hub discovery keywords.',
    };
  }

  // 5. Matchmaking Intent Keywords
  const matchKeywords = [
    'match',
    'game',
    'open slot',
    'player needed',
    'find game',
    'find match',
    'join match',
    'squad',
    'fixture',
    'looking for team',
    'play tonight',
    'play tomorrow',
    'need a player',
  ];
  if (matchKeywords.some((kw) => normalized.includes(kw))) {
    return {
      intent: 'MATCHMAKING',
      sport: extractedSport,
      area: extractedArea,
      skillLevel: extractedSkill,
      confidence: 0.85,
      reasoning: 'Deterministic fallback matched matchmaking keywords.',
    };
  }

  // Default to GENERAL
  return {
    intent: 'GENERAL',
    sport: extractedSport,
    area: extractedArea,
    skillLevel: extractedSkill,
    confidence: 0.7,
    reasoning: 'Default fallback route for general platform query.',
  };
}

const COACHING_WORDS = /\b(?:improve|better|tips?|drills?|techniques?|practi[cs]e|training|train|warm(?:ing)?[ -]?up|stretch|prepare|coach me|teach|learn|injur(?:y|ed)|pain|hurts?|sore)\b/;
const WEATHER_WORDS = /\b(?:weather|rain(?:ing|y)?|forecast|temperature|wind(?:y)?|humidity|storm)\b/;
const RULE_QUESTION = /\b(?:how (?:do|does|can|to|long|much notice)|what (?:is|are|does|happens)|polic(?:y|ies)|rules?|explain)\b/;
/** Things a captain does with their own matches, which the captain tools answer. */
const CAPTAIN_WORK = /\b(?:create|schedule|host|organi[sz]e|accept|approve|reject|decline|confirm|open (?:slots?|spots?)|(?:slots?|spots?) in|needs? (?:more )?players?|applicants?|applied|who (?:requested|wants)|requests? (?:for|to|sent to|on) my|pending (?:join )?requests?|join requests?)\b/;
const PLAY_WORDS = /\b(?:match(?:es)?|games|fixtures|(?:join )?requests?|invites?|invitations?)\b/;
const COURT_WORDS = /\b(?:courts?|slots?|pitch(?:es)?|grounds?|turfs?|venues?|nets)\b/;
const FREE_WORDS = /\b(?:book|reserve|free|available|availability|vacant|empty)\b/;

/** The questions about someone's own data and about free courts that plain words settle, without asking the AI. */
export function classifyPersonal(message: string, roles: string[], request: SlotRequest): AgentIntent | null {
  const text = message.toLowerCase().replace(/[’]/g, "'");
  if (asksAboutSomeoneElse(message)) return 'PRIVATE';
  if (WEATHER_WORDS.test(text) || COACHING_WORDS.test(text)) return null;
  const isRuleQuestion = RULE_QUESTION.test(text);
  const wantsNew = /\b(?:make|need|want|new|get|do|place)\s+(?:(?:a|an|the|new|another|me)\s+)*(?:booking|reservation)\b/.test(text);
  if (/\b(?:bookings?|reservations?)\b/.test(text) && !wantsNew && (/\b(?:my|mine|our|i|i've|me)\b/.test(text) || !isRuleQuestion)) return 'MY_BOOKINGS';
  if (/\b(?:have i|did i|what i|i have|i've|who (?:has )?)\s*booked\b/.test(text)) return 'MY_BOOKINGS';
  const isMine = /\b(?:my|our|mine)\b/.test(text) || /\b(?:do|did|have|am|are|which|what)\b.*\bi\b/.test(text) || /^(?:show |list |any |see )?(?:pending |new |open )?(?:invites?|invitations?)\b/.test(text);
  const isCaptain = roles.includes('TEAM_CAPTAIN');
  if (isMine && PLAY_WORDS.test(text) && !isRuleQuestion) {
    const isCaptainWork = CAPTAIN_WORK.test(text);
    // Every captain is usually a player too, and My matches then covers both. A player's own requests are theirs to see.
    if (isCaptain ? !isCaptainWork && roles.includes('PLAYER') : !/\b(?:create|schedule|host|organi[sz]e|accept|approve|reject|decline|confirm|(?:open )?(?:slots?|spots?)|requests? (?:for|to|sent to|on) my)\b/.test(text)) return 'MY_MATCHES';
    return null;
  }
  const hasDetail = Boolean(request.dateFrom || request.time || request.budget || request.hours);
  const aboutMatch = /\b(?:match(?:es)?|games?|fixtures?|players?|squad|team)\b/.test(text);
  if (!isRuleQuestion || hasDetail) {
    if (wantsNew) return 'SLOT_SEARCH';
    if (/\b(?:book|reserve)\b/.test(text) && (COURT_WORDS.test(text) || request.sport || hasDetail)) return 'SLOT_SEARCH';
    if (COURT_WORDS.test(text) && !aboutMatch && (hasDetail || (FREE_WORDS.test(text) && /\bslots?\b|\bfree\b|\bavailab/.test(text)))) return 'SLOT_SEARCH';
    if (request.budget && request.sport && !aboutMatch) return 'SLOT_SEARCH';
  }
  return null;
}

/** "Padel", "in Gulberg" or "what about Sunday?" just after a court search changes that search. */
function continuedSearch(state: AgentState, request: SlotRequest): SlotRequest | null {
  const last = state.previous.at(-1);
  if (last?.toolResult?.tool !== 'findSlotsTool' || Date.now() - Date.parse(last.at) > 30 * 60_000) return null;
  if (!Object.keys(request).length || state.message.trim().split(/\s+/).length > 12) return null;
  const { unknownPlace: _outside, ...before } = last.toolResult.criteria as SlotRequest;
  const { budgetIsHourly: _hourly, ...rest } = before;
  return { ...(request.budget ? rest : before), ...request };
}

const DAY = /^20\d{2}-\d{2}-\d{2}$/;
/** Keeps only valid values, and only where the words themselves gave none. */
function fillFromModel(request: SlotRequest, parsed: any): SlotRequest {
  const number = (value: unknown, min: number, max: number) => (typeof value === 'number' && value >= min && value <= max ? value : undefined);
  const day = (value: unknown) => (typeof value === 'string' && DAY.test(value) && !Number.isNaN(Date.parse(value)) ? value : undefined);
  const dateFrom = day(parsed.dateFrom), dateTo = day(parsed.dateTo) ?? dateFrom;
  const from = number(parsed.startHourFrom, 0, 30), to = number(parsed.startHourTo, 0, 30) ?? from;
  const hours = number(parsed.hours, 1, 12), budget = number(parsed.maxBudgetRupees, 1, 1_000_000);
  return {
    ...(dateFrom && dateTo! >= dateFrom ? { dateFrom, dateTo } : {}),
    ...(from !== undefined && to! >= from ? { time: { from, to: to!, endBy: 48 } } : {}),
    ...(hours ? { hours: Math.ceil(hours) } : {}),
    ...(budget ? { budget } : {}),
    ...request,
  };
}

/** Works out what the person wants. Plain words come first, then the AI, then the keyword rules. */
export async function classifyIntentNode(state: AgentState): Promise<AgentUpdate> {
  const message = state.message || '';
  const isCoach = state.assistant === 'coach';
  const request = readSlotRequest(message);
  const fallback = deterministicFallbackClassifier(message);
  const slots = (found: SlotRequest): AgentUpdate => {
    const sport = found.sport ?? state.defaultSport;
    return { intent: 'SLOT_SEARCH', sport, request: { ...found, ...(sport ? { sport } : {}) } };
  };

  const personal = classifyPersonal(message, state.roles, request);
  if (personal === 'SLOT_SEARCH') return slots(request);
  if (personal) return { intent: personal, sport: request.sport, request };
  // An answer such as "Padel" may also be a word for another tool, so only plain replies continue the search.
  const continued = ['GENERAL', 'HUB_DISCOVERY', 'MATCHMAKING'].includes(fallback.intent) && !/\b(?:match(?:es)?|games?)\b/i.test(message) ? continuedSearch(state, request) : null;
  if (continued) return slots(continued);

  const answer = (found: Pick<AgentClassificationResult, 'intent' | 'sport' | 'area' | 'skillLevel'>, wanted = request): AgentUpdate => {
    if (found.intent === 'SLOT_SEARCH') return slots(wanted);
    let { intent } = found;
    // On the coach screen, "yes" with nothing to confirm and questions about no app feature are coaching.
    if (isCoach && intent === 'CAPTAIN' && /^(?:yes|confirm|cancel)\b/i.test(message.trim()) && !actionStore.getLatestPendingAction(state.userId)) intent = 'COACHING';
    if (isCoach && intent === 'GENERAL' && !/\b(?:maidaan|app|account|captain|verified|verification|refund|cancellation|join requests?|chat|notifications?|support)\b/i.test(message)) intent = 'COACHING';
    return { intent, sport: intent === 'COACHING' ? findSport(message) ?? state.defaultSport ?? found.sport : found.sport, area: found.area, skillLevel: found.skillLevel, request: wanted };
  };

  // In test mode or without a key, the keyword rules decide.
  if (process.env.NODE_ENV === 'test' || !isAIConfigured()) return answer(fallback);
  // On the coach screen a plain training question needs no classifying, which saves an AI request.
  if (isCoach && fallback.intent === 'COACHING' && !COURT_WORDS.test(message.toLowerCase())) return answer({ ...fallback, sport: request.sport });

  try {
    const result = await generateAIText({
      systemPrompt: supervisorPrompt(pakistanDay()),
      message,
      temperature: 0.1,
      maxTokens: 512,
      jsonMode: true,
      timeoutMs: 6000,
    });
    // Strip code fences if present
    const parsed = JSON.parse(result.message.replace(/^```json/i, '').replace(/```$/i, '').trim());
    const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
    const intent = VALID_INTENTS.has(parsed.intent) ? (parsed.intent as AgentIntent) : fallback.intent;
    const sport = text(parsed.sport).toLowerCase() as Sport, skillLevel = text(parsed.skillLevel).toLowerCase() as SkillLevel;
    const area = text(parsed.area) || undefined;
    const wanted = fillFromModel({ ...(VALID_SPORTS.has(sport) ? { sport } : {}), ...(area && !request.areas ? readPlaces(area) : {}), ...request }, parsed);
    return answer({
      intent,
      sport: VALID_SPORTS.has(sport) ? sport : undefined,
      area: area ?? (request.areas && areaNames(request.areas)),
      skillLevel: VALID_SKILLS.has(skillLevel) ? skillLevel : undefined,
    }, wanted);
  } catch {
    return answer(fallback);
  }
}
