import type { SkillLevel, Sport } from '../models/supabaseRepo.js';

export const SPORTS: Sport[] = ['cricket', 'badminton', 'padel', 'football'];
export const SKILL_LEVELS: SkillLevel[] = ['beginner', 'intermediate', 'advanced'];
export type SportSkills = Partial<Record<Sport, SkillLevel>>;

/** Requires one valid level for every selected sport and ignores levels for other sports. */
export function parseSportSkills(
  sports: Sport[],
  submitted: unknown,
  legacyLevel?: unknown,
): { skills: SportSkills } | { error: string } {
  const isMap = typeof submitted === 'object' && submitted !== null && !Array.isArray(submitted);
  if (submitted !== undefined && !isMap) return { error: 'Skill levels must be given per sport.' };
  const skills: SportSkills = {};
  for (const sport of sports) {
    // Clients that predate per-sport levels send a single level for all sports.
    const level = isMap ? (submitted as Record<string, unknown>)[sport] : legacyLevel;
    if (!SKILL_LEVELS.includes(level as SkillLevel)) {
      return { error: `Choose a skill level for ${sport}. Skill level must be one of: ${SKILL_LEVELS.join(', ')}.` };
    }
    skills[sport] = level as SkillLevel;
  }
  return { skills };
}
