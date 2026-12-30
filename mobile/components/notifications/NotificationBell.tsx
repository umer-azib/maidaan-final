import React from "react";
import { router } from "expo-router";
import { Pressable, type ViewStyle } from "react-native";
import { Ionicons } from "../theme/Icons";
import { useInboxStore } from "../../store/useInboxStore";
import { UnreadBadge } from "./UnreadBadge";

/** The bell with its live unread number. */
export function NotificationBell({ style }: { style?: ViewStyle }) {
  const count = useInboxStore((s) => s.unreadNotifications);
  return (
    <Pressable
      onPress={() => {
        if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) document.activeElement.blur();
        router.push("/notifications");
      }}
      accessibilityRole="button"
      accessibilityLabel={count ? `Notifications, ${count} unread` : "Notifications"}
      style={{
        width: 40, height: 40, borderRadius: 12, backgroundColor: "rgba(20,21,24,.5)", borderWidth: 1,
        borderColor: "rgba(255,255,255,.12)", alignItems: "center", justifyContent: "center", ...style,
      }}
    >
      <Ionicons name={count ? "notifications" : "notifications-outline"} size={19} color="#FFFFFF" />
      <UnreadBadge count={count} corner />
    </Pressable>
  );
}
