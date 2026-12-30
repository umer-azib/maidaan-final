import { Sport } from '../types';

export interface MatchSlotItem {
  id: string;
  title: string;
  sport: Sport;
  sportLabel: string;
  format?: string;
  date: string;
  time: string;
  groundName: string;
  area: string;
  slotsOpen: number;
  totalSlots: number;
  skillLevel: string;
  feePerPlayer?: string;
  captainName?: string;
  captainId?: string;
  teamName?: string;
  startTime?: string;
  durationMinutes?: number;
  description?: string;
  status?: 'OPEN' | 'FULL' | 'UPCOMING' | 'CANCELLED' | 'COMPLETED';
  /** Started, completed or cancelled. */
  isClosed?: boolean;
  coordinates: { x: number; y: number }; // Presentation percentage coordinates on circuit map
}

