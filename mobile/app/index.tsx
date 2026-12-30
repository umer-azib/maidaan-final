import React, { useEffect, useRef } from "react";
import { ThemedScreen } from "../components/ui/ThemedScreen";
import { Platform, View, Text, Pressable, SafeAreaView, ActivityIndicator } from "../components/theme/Primitives";
import { router } from "expo-router";
import { useAuthStore } from "../store/useAuthStore";

// Every website visit starts here, so the web skips the 1.8 MB background picture for this short wait.
const Screen = Platform.OS === "web" ? SafeAreaView : ThemedScreen;

export default function Index() {
  const {
    isInitialized,
    currentUser,
    authStatus,
    activeMode,
    initializeAuth,
    errorMessage,
  } = useAuthStore();
  const hasNavigated = useRef(false);

  useEffect(() => {
    if (
      !isInitialized ||
      authStatus === "BOOTING" ||
      authStatus === "PROFILE_LOADING"
    ) {
      return;
    }

    if (hasNavigated.current) return;

    if (authStatus === "SIGNED_OUT") {
      hasNavigated.current = true;
      router.replace("/(auth)/welcome");
      return;
    }

    if (authStatus === "ONBOARDING_REQUIRED") {
      hasNavigated.current = true;
      switch (activeMode) {
        case "PLAYER":
          router.replace("/onboarding/player-setup");
          break;
        case "TEAM_CAPTAIN":
          router.replace("/onboarding/captain-setup");
          break;
        case "HUB_OWNER":
          router.replace("/onboarding/hub-setup");
          break;
        default:
          router.replace("/onboarding/player-setup");
          break;
      }
      return;
    }

    if (authStatus === "READY" && currentUser) {
      hasNavigated.current = true;
      if (activeMode === "ADMIN") {
        router.replace("/admin/dashboard");
      } else if (activeMode === "HUB_OWNER") {
        router.replace("/hub/dashboard");
      } else {
        router.replace("/(tabs)/discover");
      }
      return;
    }
  }, [isInitialized, authStatus, currentUser, activeMode]);

  return (
    <Screen
      style={{
        flex: 1,
        backgroundColor: "transparent",
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      {authStatus === "ERROR" ? (
        <View className="px-6 items-center">
          <Text
            accessibilityRole="alert"
            className="text-white text-center mb-4"
          >
            {errorMessage ||
              "Unable to restore your session. Please try again."}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void initializeAuth()}
            className="bg-[#E85D26] rounded-xl p-4"
          >
            <Text className="text-white font-bold">Try Again</Text>
          </Pressable>
        </View>
      ) : (
        <ActivityIndicator size="large" color="#E85D26" />
      )}
    </Screen>
  );
}
