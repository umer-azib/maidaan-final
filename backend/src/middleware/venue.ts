import type { NextFunction, Request, Response } from 'express';
import { SupabaseRepo, venueOwnerId } from '../models/supabaseRepo.js';

declare global {
  namespace Express {
    interface Request {
      venueId?: string;
    }
  }
}

/** The venue this owner is working on: the X-Venue-Id header, or their first venue. */
export const selectedVenue = (req: Request): string => req.venueId ?? req.auth!.userId;

/** Refuses a venue that belongs to someone else, so no controller has to repeat the check. */
export async function requireOwnVenue(req: Request, res: Response, next: NextFunction): Promise<void> {
  const requested = req.get('X-Venue-Id');
  if (!requested || requested === req.auth!.userId) return next();
  try {
    const venue = await SupabaseRepo.getHubOwnerProfile(requested);
    if (!venue || venueOwnerId(venue) !== req.auth!.userId) {
      res.status(404).json({ error: 'Venue not found.' });
      return;
    }
    req.venueId = requested;
    next();
  } catch (error) {
    console.error('[requireOwnVenue]', (error as Error).message);
    res.status(500).json({ error: 'Unable to load this venue. Please try again.' });
  }
}
