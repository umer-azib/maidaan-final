import type { SkillLevel, Sport } from '../types';

export type SportSkills = Partial<Record<Sport, SkillLevel>>;

export interface SportSelection {
  /** Selected sports, in the order they were chosen. */
  sports: Sport[];
  skills: SportSkills;
  /** The sport whose skill options are showing. */
  openSport: Sport | null;
}

/** Unselected: select and open. Selected: open. Already open: deselect. */
export function tapSport(state: SportSelection, sport: Sport): SportSelection {
  if (!state.sports.includes(sport)) {
    return { ...state, sports: [...state.sports, sport], openSport: sport };
  }
  if (state.openSport !== sport) return { ...state, openSport: sport };
  const sports = state.sports.filter((item) => item !== sport);
  const skills = { ...state.skills };
  delete skills[sport];
  return { sports, skills, openSport: sports[sports.length - 1] ?? null };
}

export function setSportLevel(state: SportSelection, level: SkillLevel): SportSelection {
  if (!state.openSport) return state;
  return { ...state, skills: { ...state.skills, [state.openSport]: level } };
}

export function sportsMissingLevel(state: SportSelection): Sport[] {
  return state.sports.filter((sport) => !state.skills[sport]);
}

export function initialSelection(sports: Sport[] = [], skills: SportSkills = {}, fallback?: SkillLevel): SportSelection {
  const filled: SportSkills = {};
  for (const sport of sports) {
    const level = skills[sport] ?? fallback;
    if (level) filled[sport] = level;
  }
  return { sports, skills: filled, openSport: sports[0] ?? null };
}
