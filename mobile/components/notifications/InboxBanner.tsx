import React, { useCallback, useEffect, useRef } from "react";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppState, Pressable, Text, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";
import { useAuthStore } from "../../store/useAuthStore";
import { useInboxStore } from "../../store/useInboxStore";
import { notificationService, type InAppNotification } from "../../services/notificationService";
import { socketService } from "../../services/socketService";
import { useMatchEvents } from "../../utils/useMatchEvents";
import { notificationRoute } from "../../utils/notificationRoute";
import { showAlert } from "../../utils/browserAlerts";

const SHOW_FOR = 6000;
const isVisible = () => (typeof document === "undefined" ? AppState.currentState === "active" : !document.hidden);

function open(item: InAppNotification) {
  useInboxStore.getState().hideBanner();
  // Opening a chat marks it read by itself.
  if (item.type !== "CHAT_MESSAGE") void notificationService.markAsRead(item.id).catch(() => {});
  router.push(notificationRoute(item) as never);
}

/** Keeps every unread number live, and shows new notifications over any screen. */
export function InboxBanner() {
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((s) => s.currentUser?.id);
  const { banner, load, clear, hideBanner } = useInboxStore();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Several updates that arrive together need only one request.
  const reload = useCallback(() => {
    if (!userId) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      load(isVisible())
        .then((fresh) => fresh.slice(0, 3).forEach((item) => void showAlert(item, () => open(item))))
        .catch(() => {});
    }, 150);
  }, [userId, load]);

  useEffect(() => {
    clear();
    reload();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [userId, clear, reload]);
  useMatchEvents(reload);
  useEffect(() => socketService.onInboxChange(reload), [reload]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") reload();
    });
    return () => subscription.remove();
  }, [reload]);
  useEffect(() => {
    if (!banner) return;
    const hide = setTimeout(hideBanner, SHOW_FOR);
    return () => clearTimeout(hide);
  }, [banner, hideBanner]);

  if (!banner || !userId) return null;
  const count = banner.messageCount ?? 1;
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", top: insets.top + 8, left: 12, right: 12, alignItems: "center", zIndex: 60 }}
    >
      <View
        accessibilityRole="alert"
        style={{
          width: "100%", maxWidth: 460, flexDirection: "row", alignItems: "center", borderRadius: 16, borderWidth: 1,
          borderColor: "#E85D26", backgroundColor: "#1B1D22", shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 12, elevation: 12,
        }}
      >
        <Pressable
          onPress={() => open(banner)}
          accessibilityRole="button"
          accessibilityLabel={`Open notification: ${banner.title}`}
          style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}
        >
          <Ionicons name={banner.type === "CHAT_MESSAGE" ? "chatbubbles" : "notifications"} size={20} color="#E85D26" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "800" }}>
              {banner.title}{count > 1 ? ` · ${count} new messages` : ""}
            </Text>
            <Text numberOfLines={2} style={{ color: "#D4D7DC", fontSize: 12, marginTop: 2 }}>{banner.message}</Text>
          </View>
        </Pressable>
        <Pressable onPress={hideBanner} accessibilityRole="button" accessibilityLabel="Dismiss notification" style={{ padding: 14 }}>
          <Ionicons name="close" size={18} color="#A0A5AD" />
        </Pressable>
      </View>
    </View>
  );
}
