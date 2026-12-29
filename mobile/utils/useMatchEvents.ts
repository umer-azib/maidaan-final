import { useEffect, useRef } from 'react';
import { socketService, type MatchEvent } from '../services/socketService';

/**
 * Runs `reload` on every live match update, and after each reconnect because
 * updates sent while offline are not replayed.
 */
export function useMatchEvents(reload: (event?: MatchEvent) => void, matchId?: string): void {
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => {
    let wasConnected = socketService.isConnected();
    const stopEvents = socketService.onMatchEvent((event) => {
      if (!matchId || event.matchId === matchId) latest.current(event);
    });
    const stopConnection = socketService.onConnectionChange((connected) => {
      if (connected && !wasConnected) latest.current();
      wasConnected = connected;
    });
    return () => {
      stopEvents();
      stopConnection();
    };
  }, [matchId]);
}
