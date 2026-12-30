import { api } from './api';
import { Sport, SkillLevel } from '../types';

export interface TeamModel {
  id: string;
  captainId: string;
  name: string;
  sport: Sport;
  skillLevel: SkillLevel;
  area: string;
  createdAt: string;
  updatedAt: string;
}

export const teamService = {
  /**
   * GET /api/captain/team
   * Retrieve the authenticated captain's team. Returns null if not found.
   */
  async getMyTeam(): Promise<TeamModel | null> {
    const res = await api.get<{ team: TeamModel }>('/api/captain/team');
    if (res.status === 404) {
      return null;
    }
    if (res.error || !res.data) {
      throw new Error(res.error || 'Failed to fetch team profile.');
    }
    return res.data.team;
  },
};
