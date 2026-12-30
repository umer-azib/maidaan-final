import React, { useEffect } from "react";
import { ActivityIndicator, Platform, Text } from "../../components/theme/Primitives";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { authService } from "../../services/authService";
import { completeSignIn, returnToLogin } from "../../services/completeSignIn";
import { supabase } from "../../lib/supabase";
import { ThemedScreen } from "../../components/ui/ThemedScreen";

export default function AuthCallbackScreen() {
  const callbackUrl = Linking.useLinkingURL();
  useEffect(() => {
    let active = true;
    const finish = async () => {
      try {
        const url =
          Platform.OS === "web"
            ? window.location.href
            : callbackUrl || (await Linking.getInitialURL());
        const result = url
          ? await authService.handleAuthCallbackUrl(url)
          : null;
        if (!result?.access_token) {
          const { data } = await supabase.auth.getSession();
          if (!data.session)
            throw new Error(
              "The sign-in link is missing or expired. Please sign in again.",
            );
        }
        if (!active) return;
        if (Platform.OS === "web")
          window.history.replaceState(null, "", window.location.pathname);
        if (result?.type === "recovery") {
          router.replace("/(auth)/reset-password");
        } else {
          const destination = await completeSignIn();
          if (active) router.replace(destination);
        }
      } catch (err) {
        if (active) returnToLogin(err);
      }
    };
    void finish();
    return () => {
      active = false;
    };
  }, [callbackUrl]);

  return (
    <ThemedScreen className="flex-1 items-center justify-center px-6">
      <ActivityIndicator color="#E85D26" />
      <Text className="text-white mt-4">Completing sign-in…</Text>
    </ThemedScreen>
  );
}
