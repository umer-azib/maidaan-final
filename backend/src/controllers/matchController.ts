import { parseMatchDetails } from '../utils/matchDetails.js';
import { announceSlots } from '../socket/socketServer.js';
import { validateFutureSchedule } from '../utils/schedule.js';
import { Request, Response } from 'express';
import { parseAreas } from '../utils/search.js';
import { SupabaseRepo, Sport, SkillLevel } from '../models/supabaseRepo.js';
import { MatchLifecycleRepo, usesSqlRules } from '../models/matchLifecycleRepo.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const VALID_SPORTS: Sport[] = ['cricket', 'badminton', 'padel', 'football'];
const VALID_SKILL_LEVELS: SkillLevel[] = ['beginner', 'intermediate', 'advanced'];

export const MatchController = {
  /**
   * POST /api/matches
   * Only TEAM_CAPTAIN can create matches.
   * Captain identity strictly extracted from req.auth.userId.
   */
  async createMatch(req: Request, res: Response): Promise<void> {
    try {
      if (!req.auth || !req.auth.userId) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const captainId = req.auth.userId;
      const {
        sport,
        date,
        startTime,
        venueName,
        area,
        mapPosition,
        schematicMapPosition,
      } = req.body;

      // 1. Validate sport
      if (!sport || !VALID_SPORTS.includes(sport as Sport)) {
        res.status(400).json({
          error: `Invalid sport "${sport}". Allowed: cricket, badminton, padel, football.`,
        });
        return;
      }

      // 2. Validate the match details
      const parsed = parseMatchDetails(req.body);
      if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      // 3. Validate venue name & area
      if (!venueName || typeof venueName !== 'string' || venueName.trim().length < 2) {
        res.status(400).json({ error: 'Venue name is required.' });
        return;
      }

      if (!area || typeof area !== 'string' || area.trim().length < 2) {
        res.status(400).json({ error: 'Area/neighborhood is required.' });
        return;
      }

      // 4. Validate date and time
      if (!date || typeof date !== 'string' || !date.trim()) {
        res.status(400).json({ error: 'Match date is required.' });
        return;
      }

      if (!startTime || typeof startTime !== 'string' || !startTime.trim()) {
        res.status(400).json({ error: 'Start time is required.' });
        return;
      }

      const scheduleError = validateFutureSchedule(date, startTime);
      if (scheduleError) { res.status(400).json({error: scheduleError}); return; }

      // 5. Validate schematic map position
      const pos = schematicMapPosition || mapPosition;
      let normalizedPos: { x: number; y: number } | undefined = undefined;
      if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
        const x = Math.max(0, Math.min(100, pos.x));
        const y = Math.max(0, Math.min(100, pos.y));
        normalizedPos = { x, y };
      }

      // Validate team ownership if teamId is provided
      let validatedTeamId: string | undefined = undefined;
      if (req.body.teamId) {
        const teamIdToVerify = String(req.body.teamId).trim();
        const team = await SupabaseRepo.getTeamById(teamIdToVerify);
        if (!team || team.captainId !== captainId) {
          res.status(403).json({
            error: 'Specified team does not exist or does not belong to the authenticated captain.',
          });
          return;
        }
        validatedTeamId = teamIdToVerify;
      }

      // Create match in repository
      const match = await SupabaseRepo.createMatch({
        captainId,
        teamId: validatedTeamId,
        sport: sport as Sport,
        title: parsed.details.title,
        format: parsed.details.format || undefined,
        date: date.trim(),
        startTime: startTime.trim(),
        venueName: venueName.trim(),
        area: area.trim(),
        skillLevel: parsed.details.skillLevel,
        totalCapacity: parsed.details.totalCapacity,
        openSlots: parsed.details.openSlots,
        contributionPerPlayer: parsed.details.contributionPerPlayer,
        notes: parsed.details.notes || undefined,
        mapPosition: normalizedPos,
      });

      res.status(201).json(match);
    } catch (error) {
      console.error('[MatchController.createMatch] Error:', error);
      res.status(500).json({ error: 'Failed to create match fixture.' });
    }
  },

  /**
   * GET /api/matches
   * Discover fixtures with optional filters.
   */
  async getMatches(req: Request, res: Response): Promise<void> {
    try {
      const sport = req.query.sport as Sport | undefined;
      const area = req.query.area as string | undefined;
      const skillLevel = req.query.skillLevel as SkillLevel | undefined;

      const filters: any = {};
      if (sport && VALID_SPORTS.includes(sport)) {
        filters.sport = sport;
      }
      if (area && typeof area === 'string') {
        filters.area = area.trim();
      }
      if (skillLevel && VALID_SKILL_LEVELS.includes(skillLevel)) {
        filters.skillLevel = skillLevel;
      }
      const { q, date, openSlots } = req.query;
      if (req.query.areas !== undefined) {
        const areas = parseAreas(req.query.areas);
        if (!areas) {
          res.status(400).json({ error: 'Choose up to 100 areas.' });
          return;
        }
        filters.areas = areas;
      }
      if (q !== undefined) {
        if (typeof q !== 'string' || q.length > 100) {
          res.status(400).json({ error: 'Search with at most 100 characters.' });
          return;
        }
        filters.search = q.trim();
      }
      if (date !== undefined) {
        if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
          res.status(400).json({ error: 'Use YYYY-MM-DD for the date.' });
          return;
        }
        filters.date = date;
        const { dateTo } = req.query;
        if (dateTo !== undefined) {
          if (typeof dateTo !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo) || Number.isNaN(Date.parse(dateTo)) || dateTo < date) {
            res.status(400).json({ error: 'The last day must be a date after the first day.' });
            return;
          }
          filters.dateTo = dateTo;
        }
      }
      if (openSlots !== undefined) {
        const spots = Number(openSlots);
        if (!Number.isInteger(spots) || spots < 0 || spots > 30) {
          res.status(400).json({ error: 'Open spots must be a number from 0 to 30.' });
          return;
        }
        filters.minOpenSlots = spots;
      }

      const matches = await SupabaseRepo.getMatches(filters);
      res.status(200).json({ matches });
    } catch (error) {
      console.error('[MatchController.getMatches] Error:', error);
      res.status(500).json({ error: 'Failed to load matches.' });
    }
  },

  /**
   * GET /api/matches/:id
   * Get single fixture details. Returns 404 if not found.
   */
  async getMatchById(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      if (!id) {
        res.status(400).json({ error: 'Match ID is required.' });
        return;
      }

      let match = await SupabaseRepo.getDiscoverableMatchById(id);
      if (!match && usesSqlRules() && UUID.test(id) && req.auth) {
        // Started, completed or cancelled: still visible to the people involved.
        const state = await MatchLifecycleRepo.matchState(id, req.auth.userId);
        if (state && (state.isCaptain || state.isParticipant || state.request)) {
          match = await SupabaseRepo.getMatchById(id);
        }
      }
      if (!match) {
        res.status(404).json({ error: 'Match fixture not found.' });
        return;
      }

      res.status(200).json(match);
    } catch (error) {
      console.error('[MatchController.getMatchById] Error:', error);
      res.status(500).json({ error: 'Failed to load match details.' });
    }
  },

  /**
   * GET /api/captain/matches
   * Retrieve matches owned by the authenticated team captain.
   * IDOR protected: strictly uses req.auth.userId.
   */
  async getCaptainMatches(req: Request, res: Response): Promise<void> {
    try {
      if (!req.auth || !req.auth.userId) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const captainId = req.auth.userId;
      const matches = await SupabaseRepo.getCaptainMatches(captainId);
      res.status(200).json({ matches });
    } catch (error) {
      console.error('[MatchController.getCaptainMatches] Error:', error);
      res.status(500).json({ error: 'Failed to load captain matches.' });
    }
  },

  /**
   * PATCH /api/captain/matches/:id/recruitment
   * Only TEAM_CAPTAIN who owns the match can update recruitment.
   */
  async updateRecruitment(req: Request, res: Response): Promise<void> {
    try {
      if (!req.auth || !req.auth.userId) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const captainId = req.auth.userId;
      const matchId = req.params.id;
      const { openSlots } = req.body;

      const openSlotsNumber = Number(openSlots);
      if (
        openSlots === undefined ||
        openSlots === null ||
        !Number.isInteger(openSlotsNumber) ||
        openSlotsNumber < 0
      ) {
        res.status(400).json({ error: 'openSlots is required and must be a non-negative integer.' });
        return;
      }

      const match = await SupabaseRepo.updateMatchRecruitment(matchId, captainId, openSlotsNumber);
      announceSlots({ matchId });
      res.status(200).json({
        match,
        message: openSlotsNumber === 0 ? 'Recruitment closed.' : `Recruitment updated to ${openSlotsNumber} open slot(s).`,
      });
    } catch (err: any) {
      const msg = err?.message || 'Failed to update match recruitment.';
      if (msg.includes('not found')) {
        res.status(404).json({ error: msg });
        return;
      }
      if (msg.includes('Only the match captain')) {
        res.status(403).json({ error: msg });
        return;
      }
      res.status(400).json({ error: msg });
    }
  },
};
