import "../global.css";
import React, { useEffect } from "react";
import { AppState, Platform, View } from "../components/theme/Primitives";
import { Stack, router, useRootNavigationState, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { enableScreens } from "react-native-screens";
import * as Linking from "expo-linking";
import { useAuthStore } from "../store/useAuthStore";
import { useAreaStore } from "../store/useAreaStore";
import { showsFooter } from "../utils/footer";
import { AppDrawer } from "../components/navigation/AppDrawer";
import { authService } from "../services/authService";
import { supabase } from "../lib/supabase";
import {AppGuide} from '../components/guide/AppGuide';
import {AppearanceSync,useThemeColors} from '../components/theme/AppearanceControls';
import {InvitePopup} from '../components/invites/InvitePopup';
import {InboxBanner} from '../components/notifications/InboxBanner';
import {ScreenLoading} from '../components/ui/ScreenLoading';
import {DiscardDialog} from '../components/ui/DiscardDialog';
import {AppFooter,useSidebar} from '../components/navigation/AppFooter';

// Disable experimental native screen transitions in Expo Go to avoid makeMutable crash
enableScreens(false);

export default function RootLayout() {
  const colors=useThemeColors();
  const sidebar=useSidebar();
  const { initializeAuth } = useAuthStore();
  const signedOut = useAuthStore((state) => state.authStatus === "SIGNED_OUT");
  // A link to a page that needs an account opens the login page instead of a page full of errors.
  const needsLogin = showsFooter(useSegments(), signedOut);
  const navigationReady = Boolean(useRootNavigationState()?.key);
  useEffect(() => {
    if (needsLogin && navigationReady) router.replace("/(auth)/login");
  }, [needsLogin, navigationReady]);
  useEffect(() => void useAreaStore.getState().hydrate(), []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const updateRefresh = (state: string) => {
      if (state === 'active') void supabase.auth.startAutoRefresh();
      else void supabase.auth.stopAutoRefresh();
    };
    updateRefresh(AppState.currentState);
    const subscription = AppState.addEventListener('change', updateRefresh);
    return () => {
      subscription.remove();
      void supabase.auth.stopAutoRefresh();
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    const init = async () => {
      if (isMounted) {
        await initializeAuth();
      }
    };
    init();

    // OAuth callbacks have their own route; handle password recovery links here.
    const handleUrl = async (event: { url: string }) => {
      if (!event.url || !event.url.includes('reset-password')) return;
      try {
        const result = await authService.handleAuthCallbackUrl(event.url);
        if (result && isMounted) router.push('/(auth)/reset-password');
      } catch {
        if (!isMounted) return;
        useAuthStore.getState().setErrorMessage('The password reset link is invalid or expired.');
        router.push('/(auth)/forgot-password');
      }
    };

    const sub = Linking.addEventListener("url", handleUrl);

    Linking.getInitialURL().then((initialUrl) => {
      if (initialUrl && isMounted) {
        handleUrl({ url: initialUrl });
      }
    });

    return () => {
      isMounted = false;
      sub.remove();
    };
  }, [initializeAuth]);

  return (
    <SafeAreaProvider>
      <AppearanceSync />
      <StatusBar style={colors.canvas==='#0C0D0E'?'light':'dark'} />
      <View style={{flex:1}}>
      <View style={{flex:1,flexDirection:sidebar?'row-reverse':'column'}}>
        <View style={{flex:1}}>
          {/* Its own provider: pages above the footer need no extra space for the phone's bottom bar. */}
          <SafeAreaProvider>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.canvas },
                animation: "none",
                gestureEnabled: false,
              }}
            />
          </SafeAreaProvider>
          <ScreenLoading />
        </View>
        <AppFooter />
      </View>
      <AppDrawer />
      <AppGuide />
      <DiscardDialog />
      <InboxBanner />
      <InvitePopup />
      </View>
    </SafeAreaProvider>
  );
}
