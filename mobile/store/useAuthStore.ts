import { create } from 'zustand';
import type { StateCreator } from 'zustand/vanilla';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Role, User, PlayerProfile, CaptainProfile, HubOwnerProfile, AppMode, OnboardingStatus } from '../types';
import { authService } from '../services/authService';
import { AuthStorage } from '../services/storage';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { clearAssistantCopies } from '../services/assistantCopies';
import { socketService } from '../services/socketService';
import { withTimeLimit } from '../utils/timeLimit';

import { defaultMode, resolveActiveMode } from '../utils/capabilities';

const SLOW_START = 'Maidaan is taking too long to start. Check your internet connection and try again.';
const START_LIMIT_MS = 20_000;
const ACTIVE_MODE_KEY = 'maidaan_active_mode';

export type AuthStatus =
  | 'BOOTING'
  | 'SIGNED_OUT'
  | 'AUTHENTICATING'
  | 'PROFILE_LOADING'
  | 'ONBOARDING_REQUIRED'
  | 'READY'
  | 'ERROR';

export interface AuthState {
  authStatus: AuthStatus;
  roles: Role[];
  activeMode: AppMode;
  selectedRole: Role | null; // legacy compatibility
  currentUser: User | null;
  playerProfile: PlayerProfile | null;
  captainProfile: CaptainProfile | null;
  hubOwnerProfile: HubOwnerProfile | null;
  onboarding: OnboardingStatus;
  onboardingCompleted: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  isAuthInitialized: boolean;
  isAuthenticated: boolean;
  isLoadingProfile: boolean;
  errorMessage: string | null;

  setAuthStatus: (status: AuthStatus) => void;
  setActiveMode: (mode: AppMode) => Promise<void>;
  setSelectedRole: (role: Role) => void;
  setCurrentUser: (user: User | null) => void;
  setPlayerProfile: (profile: PlayerProfile | null) => void;
  setCaptainProfile: (profile: CaptainProfile | null) => void;
  /** Shows new captain access at once, without reloading the screen that is open. */
  addCaptainAccess: (roles: Role[], profile: CaptainProfile) => void;
  setHubOwnerProfile: (profile: HubOwnerProfile | null) => void;
  setOnboardingCompleted: (completed: boolean) => void;
  setErrorMessage: (msg: string | null) => void;

  initializeAuth: () => Promise<void>;
  loadProfile: () => Promise<boolean>;
  logout: () => Promise<void>;
  reset: () => void;
}

let authSubscriptionInitialized = false;

const authStoreCreator: StateCreator<AuthState> = (set, get) => ({
  authStatus: 'BOOTING',
  roles: ['PLAYER'],
  activeMode: 'PLAYER',
  selectedRole: 'PLAYER',
  currentUser: null,
  playerProfile: null,
  captainProfile: null,
  hubOwnerProfile: null,
  onboarding: {
    player: false,
    captain: false,
    hubOwner: false,
  },
  onboardingCompleted: false,
  isLoading: false,
  isInitialized: false,
  isAuthInitialized: false,
  isAuthenticated: false,
  isLoadingProfile: false,
  errorMessage: null,

  setAuthStatus: (status: AuthStatus) => set({ authStatus: status }),

  setActiveMode: async (mode: AppMode) => {
    const userRoles = get().roles;
    // Validate activeMode strictly against granted server roles
    const validatedMode = resolveActiveMode(userRoles, mode);

    try {
      await AsyncStorage.setItem(ACTIVE_MODE_KEY, validatedMode);
    } catch {
      // Safe fallback
    }

    const onboarding = get().onboarding;
    let needsOnboarding = false;
    if (validatedMode === 'PLAYER' && !onboarding.player) {
      needsOnboarding = true;
    } else if (validatedMode === 'TEAM_CAPTAIN' && !onboarding.captain) {
      needsOnboarding = true;
    } else if (validatedMode === 'HUB_OWNER' && !onboarding.hubOwner) {
      needsOnboarding = true;
    }

    set({
      activeMode: validatedMode,
      selectedRole: validatedMode,
      authStatus: needsOnboarding ? 'ONBOARDING_REQUIRED' : 'READY',
    });
  },

  // Compatibility alias; selecting a role never grants its capability.
  setSelectedRole: (role: Role) => { void get().setActiveMode(role); },
  setCurrentUser: (user: User | null) =>
    set({
      currentUser: user,
      isAuthenticated: Boolean(user),
    }),
  setPlayerProfile: (profile: PlayerProfile | null) =>
    set((state: AuthState) => ({
      playerProfile: profile,
      onboarding: { ...state.onboarding, player: Boolean(profile) },
    })),
  setCaptainProfile: (profile: CaptainProfile | null) =>
    set((state: AuthState) => ({
      captainProfile: profile,
      onboarding: { ...state.onboarding, captain: Boolean(profile) },
    })),
  addCaptainAccess: (roles: Role[], profile: CaptainProfile) => {
    set((state: AuthState) => ({
      roles,
      captainProfile: profile,
      onboarding: { ...state.onboarding, captain: true },
      activeMode: 'TEAM_CAPTAIN',
      selectedRole: 'TEAM_CAPTAIN',
    }));
    AsyncStorage.setItem(ACTIVE_MODE_KEY, 'TEAM_CAPTAIN').catch(() => {});
  },
  setHubOwnerProfile: (profile: HubOwnerProfile | null) =>
    set((state: AuthState) => ({
      hubOwnerProfile: profile,
      onboarding: { ...state.onboarding, hubOwner: Boolean(profile) },
    })),
  setOnboardingCompleted: (completed: boolean) =>
    set((state: AuthState) => ({
      onboardingCompleted: completed,
      authStatus: completed && state.isAuthenticated ? 'READY' : state.authStatus,
    })),
  setErrorMessage: (msg: string | null) => set({ errorMessage: msg }),

  loadProfile: async (): Promise<boolean> => {
    try {
      set({ isLoadingProfile: true, errorMessage: null });
      const meData = await authService.me();

      // Extract server-authoritative capabilities
      const roles: Role[] = meData.roles ?? meData.user.roles ?? [];
      if (roles.length === 0) throw new Error('Your account has no active permissions. Please contact support.');

      const onboarding: OnboardingStatus = meData.onboarding || {
        player: Boolean(meData.playerProfile),
        captain: Boolean(meData.captainProfile),
        hubOwner: Boolean(meData.hubOwnerProfile),
      };

      // Retrieve locally persisted activeMode preference
      let resolvedMode: AppMode = 'PLAYER';
      try {
        const storedMode = await AsyncStorage.getItem(ACTIVE_MODE_KEY);
        if (storedMode && roles.includes(storedMode as Role)) {
          resolvedMode = storedMode as AppMode;
        } else {
          resolvedMode = defaultMode(roles, meData.user.role, onboarding);
        }
      } catch {
        resolvedMode = defaultMode(roles, meData.user.role, onboarding);
      }

      // Check whether the active mode's onboarding is complete
      let isModeOnboardingComplete = false;
      if (resolvedMode === 'PLAYER') {
        isModeOnboardingComplete = onboarding.player;
      } else if (resolvedMode === 'TEAM_CAPTAIN') {
        isModeOnboardingComplete = onboarding.captain;
      } else if (resolvedMode === 'HUB_OWNER') {
        isModeOnboardingComplete = onboarding.hubOwner;
      } else {
        isModeOnboardingComplete = true;
      }

      set({
        currentUser: meData.user,
        roles,
        activeMode: resolvedMode,
        selectedRole: resolvedMode,
        playerProfile: meData.playerProfile || null,
        captainProfile: meData.captainProfile || null,
        hubOwnerProfile: meData.hubOwnerProfile || null,
        onboarding,
        onboardingCompleted: isModeOnboardingComplete,
        isAuthenticated: true,
        isLoadingProfile: false,
        isLoading: false,
        isInitialized: true,
        isAuthInitialized: true,
        authStatus: isModeOnboardingComplete ? 'READY' : 'ONBOARDING_REQUIRED',
        errorMessage: null,
      });

      // Maintain live socket connection when authenticated
      socketService.connect().catch(() => {});

      return true;
    } catch (err: any) {
      // An admin account opened with Google or an email link is refused. A reset link may still set the password.
      const adminRefused = err?.code === 'ADMIN_PASSWORD_LOGIN' && !authService.isResettingPassword();
      if (err?.status === 401 || adminRefused) {
        // Stale or invalid session
        try {
          await supabase.auth.signOut(adminRefused ? { scope: 'local' } : undefined);
        } catch {
          // ignore
        }
        await AuthStorage.removeToken();
        try {
          await AsyncStorage.removeItem(ACTIVE_MODE_KEY);
        } catch {
          // ignore
        }
        set({
          currentUser: null,
          roles: ['PLAYER'],
          activeMode: 'PLAYER',
          selectedRole: 'PLAYER',
          playerProfile: null,
          captainProfile: null,
          hubOwnerProfile: null,
          onboarding: { player: false, captain: false, hubOwner: false },
          onboardingCompleted: false,
          isAuthenticated: false,
          isLoadingProfile: false,
          isLoading: false,
          isInitialized: true,
          isAuthInitialized: true,
          authStatus: 'SIGNED_OUT',
          errorMessage: adminRefused ? err.message : null,
        });
        return false;
      }

      // Network or unexpected failure must not expose a partially loaded account.
      set({
        currentUser: null,
        isAuthenticated: false,
        roles: [],
        isLoadingProfile: false,
        isLoading: false,
        isInitialized: true,
        isAuthInitialized: true,
        authStatus: 'ERROR',
        errorMessage: err?.message || 'Unable to load profile. Please check connection.',
      });
      return false;
    }
  },

  initializeAuth: async () => {
    if (get().isLoading && get().authStatus !== 'BOOTING') return;

    try {
      set({ authStatus: 'BOOTING', isLoading: true, isLoadingProfile: true, errorMessage: null });

      // Step 1: Subscribe to Supabase auth state changes once
      if (!authSubscriptionInitialized) {
        authSubscriptionInitialized = true;
        try {
          supabase.auth.onAuthStateChange((event, session) => {
            // Step 2 below reads the first session itself, so a slow connection does not sign anyone out.
            if (event === 'INITIAL_SESSION') return;
            // Do not await Supabase calls inside its auth lock.
            setTimeout(() => {
              void (async () => {
                if (event === 'SIGNED_OUT' || !session) {
                  socketService.disconnect();
                  await AuthStorage.removeToken();
                  try {
                    await AsyncStorage.removeItem(ACTIVE_MODE_KEY);
                  } catch {
                    // ignore
                  }
                  set({
                    authStatus: 'SIGNED_OUT',
                    currentUser: null,
                    roles: ['PLAYER'],
                    activeMode: 'PLAYER',
                    selectedRole: 'PLAYER',
                    playerProfile: null,
                    captainProfile: null,
                    hubOwnerProfile: null,
                    onboarding: { player: false, captain: false, hubOwner: false },
                    onboardingCompleted: false,
                    isAuthenticated: false,
                    isLoading: false,
                    isLoadingProfile: false,
                    isInitialized: true,
                    isAuthInitialized: true,
                  });
                } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
                  await AuthStorage.setToken(session.access_token);
                  if (event === 'TOKEN_REFRESHED') await socketService.reconnect();
                  if (event === 'SIGNED_IN' && get().authStatus !== 'BOOTING') {
                    await get().loadProfile();
                  }
                }
              })().catch(() => set({ authStatus: 'ERROR', errorMessage: 'Unable to restore your session.' }));
            }, 0);
          });
        } catch {
          // Safe fallback
        }
      }

      // Step 2: Check current Supabase session
      let token: string | null = null;
      if (isSupabaseConfigured) {
        const { data, error } = await withTimeLimit(supabase.auth.getSession(), START_LIMIT_MS, SLOW_START);
        // No connection is not the same as being signed out. Any other error means the session is no longer valid.
        if (isAuthRetryableFetchError(error)) throw new Error(SLOW_START);
        token = data?.session?.access_token ?? null;
      } else {
        token = await AuthStorage.getToken();
      }

      // Step 3: If no valid session exists, mark as SIGNED_OUT
      if (!token) {
        await AuthStorage.removeToken();
        set({
          authStatus: 'SIGNED_OUT',
          currentUser: null,
          roles: ['PLAYER'],
          activeMode: 'PLAYER',
          selectedRole: 'PLAYER',
          playerProfile: null,
          captainProfile: null,
          hubOwnerProfile: null,
          onboarding: { player: false, captain: false, hubOwner: false },
          onboardingCompleted: false,
          isLoading: false,
          isLoadingProfile: false,
          isInitialized: true,
          isAuthInitialized: true,
          isAuthenticated: false,
          errorMessage: null,
        });
        return;
      }

      // Step 4: Session exists -> load profile from backend
      set({ authStatus: 'PROFILE_LOADING' });
      await get().loadProfile();
    } catch (err: any) {
      set({
        authStatus: 'ERROR',
        currentUser: null,
        playerProfile: null,
        captainProfile: null,
        hubOwnerProfile: null,
        onboardingCompleted: false,
        isLoading: false,
        isLoadingProfile: false,
        isInitialized: true,
        isAuthInitialized: true,
        isAuthenticated: false,
        errorMessage: err?.message || 'Authentication initialization encountered an error.',
      });
    }
  },

  logout: async () => {
    try {
      set({ isLoading: true, authStatus: 'SIGNED_OUT' });
      socketService.disconnect();
      await authService.logout();
    } finally {
      try {
        await AsyncStorage.removeItem(ACTIVE_MODE_KEY);
      } catch {
        // ignore
      }
      set({
        authStatus: 'SIGNED_OUT',
        roles: ['PLAYER'],
        activeMode: 'PLAYER',
        selectedRole: 'PLAYER',
        currentUser: null,
        playerProfile: null,
        captainProfile: null,
        hubOwnerProfile: null,
        onboarding: { player: false, captain: false, hubOwner: false },
        onboardingCompleted: false,
        isLoading: false,
        isLoadingProfile: false,
        isInitialized: true,
        isAuthInitialized: true,
        isAuthenticated: false,
        errorMessage: null,
      });
    }
  },

  reset: () => {
    socketService.disconnect();
    AsyncStorage.removeItem(ACTIVE_MODE_KEY).catch(() => {});
    set({
      authStatus: 'SIGNED_OUT',
      roles: ['PLAYER'],
      activeMode: 'PLAYER',
      selectedRole: 'PLAYER',
      currentUser: null,
      playerProfile: null,
      captainProfile: null,
      hubOwnerProfile: null,
      onboarding: { player: false, captain: false, hubOwner: false },
      onboardingCompleted: false,
      isLoading: false,
      isLoadingProfile: false,
      isInitialized: true,
      isAuthInitialized: true,
      isAuthenticated: false,
      errorMessage: null,
    });
  },
});

export const useAuthStore = create(authStoreCreator);

// Every way of signing out ends here, including an expired session.
useAuthStore.subscribe((next, previous) => {
  const out = (state: AuthState) => state.authStatus === 'SIGNED_OUT' && !state.currentUser;
  if (out(next) && !out(previous)) void clearAssistantCopies().catch(() => {});
});

