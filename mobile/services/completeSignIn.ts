import { router } from 'expo-router';
import { supabase } from '../lib/supabase';
import { useAuthStore } from '../store/useAuthStore';
import { useSignInNotice } from '../store/useSignInNotice';

/** Where an account that still has setup to do continues. */
export async function setupRoute() {
  const { activeMode, playerProfile, captainProfile, hubOwnerProfile } = useAuthStore.getState();
  if (!playerProfile && !captainProfile && !hubOwnerProfile) {
    // A new Google account skipped the sign-up form, so it picks its role first.
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.app_metadata?.provider === 'google') return '/(auth)/role-selection' as const;
  }
  if (activeMode === 'TEAM_CAPTAIN') return '/onboarding/captain-setup' as const;
  if (activeMode === 'HUB_OWNER') return '/onboarding/hub-setup' as const;
  return '/onboarding/player-setup' as const;
}

// Read the updated store after loading; React event handlers may hold older state.
export async function completeSignIn() {
  const loaded = await useAuthStore.getState().loadProfile();
  const state = useAuthStore.getState();
  if (!loaded || !state.currentUser || state.authStatus === 'ERROR') {
    throw new Error(state.errorMessage || 'Unable to load your account. Please try again.');
  }
  useSignInNotice.setState({ message: null });
  if (state.authStatus === 'ONBOARDING_REQUIRED') return setupRoute();
  if (state.activeMode === 'ADMIN') return '/admin/dashboard' as const;
  if (state.activeMode === 'HUB_OWNER') return '/hub/dashboard' as const;
  return '/(tabs)/discover' as const;
}

/** A sign-in that was cancelled or failed goes back to the login page, which says why. */
export function returnToLogin(error: unknown) {
  useSignInNotice.setState({ message: error instanceof Error && error.message ? error.message : 'Sign-in failed. Please try again.' });
  router.replace('/(auth)/login');
}
