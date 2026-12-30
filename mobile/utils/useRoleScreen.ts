import { useEffect } from 'react';
import { authService } from '../services/authService';
import { useAuthStore } from '../store/useAuthStore';

/**
 * For screens that belong to one role. Opening one, for example from a notification,
 * switches the app to that role when the account has it. False means the account does not.
 */
export function useRoleScreen(role: 'TEAM_CAPTAIN' | 'HUB_OWNER'): boolean {
  const { roles, activeMode, onboarding, setActiveMode, addCaptainAccess } = useAuthStore();
  const allowed = roles.includes(role);
  const isSetUp = role === 'TEAM_CAPTAIN' ? onboarding.captain : onboarding.hubOwner;
  useEffect(() => {
    if (allowed && isSetUp && activeMode !== role) void setActiveMode(role);
  }, [allowed, isSetUp, activeMode, role, setActiveMode]);
  // The role may have been added on another device since this one signed in.
  useEffect(() => {
    if (allowed || role !== 'TEAM_CAPTAIN') return;
    authService
      .me()
      .then(({ roles: current, captainProfile }) => {
        if (current?.includes('TEAM_CAPTAIN') && captainProfile) addCaptainAccess(current, captainProfile);
      })
      .catch(() => {});
  }, [allowed, role, addCaptainAccess]);
  return allowed;
}
