import type { SkillLevel } from '../models/supabaseRepo.js';

const SKILL_LEVELS: SkillLevel[] = ['beginner', 'intermediate', 'advanced'];

export interface MatchDetails {
  title: string;
  format: string | null;
  skillLevel: SkillLevel;
  totalCapacity: number;
  openSlots: number;
  contributionPerPlayer: number | null;
  notes: string | null;
}

/** Checks the match fields a captain types. Date, time and venue are checked separately. */
export function parseMatchDetails(body: any): { error: string } | { details: MatchDetails } {
  const { title, format, skillLevel, totalCapacity, openSlots, contributionPerPlayer, notes } = body || {};
  if (typeof title !== 'string' || title.trim().length < 4 || title.trim().length > 100)
    return { error: 'Match title is required and must be between 4 and 100 characters.' };
  if (!SKILL_LEVELS.includes(skillLevel)) return { error: `Invalid skill level. Allowed: ${SKILL_LEVELS.join(', ')}.` };
  const capacity = Number(totalCapacity);
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 30)
    return { error: 'Total capacity must be a number between 2 and 30.' };
  const open = Number(openSlots);
  if (!Number.isInteger(open) || open < 0 || open >= capacity)
    return { error: 'Open slots must be fewer than the total, because the captain takes one place.' };
  const isEmpty = contributionPerPlayer === undefined || contributionPerPlayer === null || contributionPerPlayer === '';
  const contribution = isEmpty ? null : Number(contributionPerPlayer);
  if (contribution !== null && !(Number.isFinite(contribution) && contribution >= 0))
    return { error: 'Contribution per player must be a non-negative number.' };
  if (format && (typeof format !== 'string' || format.length > 100)) return { error: 'Format must be at most 100 characters.' };
  if (notes && (typeof notes !== 'string' || notes.length > 300)) return { error: 'Notes cannot exceed 300 characters.' };
  return {
    details: {
      title: title.trim(),
      format: format?.trim() || null,
      skillLevel,
      totalCapacity: capacity,
      openSlots: open,
      contributionPerPlayer: contribution,
      notes: notes?.trim() || null,
    },
  };
}
