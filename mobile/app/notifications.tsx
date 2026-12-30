import { fullDate } from "../utils/pakistanTime";
import { ArtworkScrollView as ThemedScroll } from "../components/ui/Artwork";
import { ThemedScreen } from "../components/ui/ThemedScreen";
import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  RefreshControl,
} from "../components/theme/Primitives";

import { router, useFocusEffect } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "../components/theme/Icons";
import { ArenaHeader } from "../components/ui/ArenaHeader";
import { ArenaBadge } from "../components/ui/ArenaBadge";
import { useMatchEvents } from "../utils/useMatchEvents";
import { useInviteStore } from "../store/useInviteStore";
import { useInboxStore } from "../store/useInboxStore";
import { notificationRoute } from "../utils/notificationRoute";
import { BrowserAlertsCard } from "../components/notifications/BrowserAlertsCard";
import {
  notificationService,
  InAppNotification,
  NotificationType,
} from "../services/notificationService";

const REQUEST_TYPES: NotificationType[] = [
  "JOIN_REQUEST_RECEIVED",
  "JOIN_REQUEST_ACCEPTED",
  "JOIN_REQUEST_REJECTED",
  "MATCH_INVITE",
  "MATCH_INVITE_JOINED",
  "MATCH_INVITE_DECLINED",
  "MATCH_INVITE_EXPIRED",
];

type NotificationFilter = "ALL" | "REQUESTS" | "MATCHES" | "MESSAGES";

const formatTimestamp = (dateStr: string): string => {
  try {
    const diff = Date.now() - new Date(dateStr).getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return "JUST NOW";
    if (minutes < 60) return `${minutes} MIN AGO`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} HR AGO`;
    const days = Math.floor(hours / 24);
    if (days === 1) return "YESTERDAY";
    if (days < 7) return `${days} DAYS AGO`;
    return fullDate(dateStr);
  } catch {
    return dateStr;
  }
};

const getNotificationKicker = (type: NotificationType | string): string => {
  switch (type) {
    case "JOIN_REQUEST_RECEIVED":
    case "MATCH_INVITE_JOINED":
    case "MATCH_INVITE_DECLINED":
    case "MATCH_INVITE_EXPIRED":
    case "MATCH_PLAYER_LEFT":
      return "Your match";
    case "CHAT_MESSAGE":
      return "Chat";
    case "BOOKING_CREATED":
    case "BOOKING_CONFIRMED":
    case "BOOKING_CANCELLED":
      return "Booking";
    case "VENUE_APPROVED":
    case "VENUE_REJECTED":
      return "Your venue";
    case "CAPTAIN_ACCESS":
      return "Your account";
    case "SUPPORT_QUERY":
    case "SUPPORT_REPLY":
      return "Support";
    default:
      return "Match update";
  }
};

const getNotificationIcon = (type: NotificationType | string) => {
  switch (type) {
    case "JOIN_REQUEST_RECEIVED":
      return <Ionicons name="person-add" size={18} color="#3D4438" />;
    case "CHAT_MESSAGE":
      return <Ionicons name="chatbubbles" size={18} color="#E85D26" />;
    case "SUPPORT_QUERY":
    case "SUPPORT_REPLY":
      return <Ionicons name="chatbox-ellipses" size={18} color="#E85D26" />;
    case "BOOKING_CREATED":
    case "BOOKING_CONFIRMED":
      return <Ionicons name="calendar" size={18} color="#E85D26" />;
    case "MATCH_INVITE":
      return <Ionicons name="mail-open" size={18} color="#E85D26" />;
    case "MATCH_INVITE_EXPIRED":
      return <Ionicons name="time" size={18} color="#875646" />;
    case "MATCH_INVITE_JOINED":
    case "JOIN_REQUEST_ACCEPTED":
      return (
        <Ionicons name="checkmark-done-circle" size={18} color="#3D4438" />
      );
    case "MATCH_INVITE_DECLINED":
    case "MATCH_PLAYER_LEFT":
    case "MATCH_CANCELLED":
    case "BOOKING_CANCELLED":
    case "VENUE_REJECTED":
    case "JOIN_REQUEST_REJECTED":
      return <Ionicons name="close-circle" size={18} color="#875646" />;
    default:
      return (
        <MaterialCommunityIcons name="shield-check" size={18} color="#666B60" />
      );
  }
};

export default function NotificationsScreen() {
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [activeFilter, setActiveFilter] = useState<NotificationFilter>("ALL");
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const isMountedRef = React.useRef(true);

  const loadNotifications = async (isPullRefresh = false, quiet = false) => {
    try {
      if (isPullRefresh) {
        setRefreshing(true);
      } else if (!quiet) {
        setLoading(true);
      }
      setError(null);
      const items = await notificationService.getNotifications(quiet);
      if (isMountedRef.current) {
        setNotifications(items || []);
      }
    } catch (err: any) {
      if (isMountedRef.current) {
        console.warn("[Notifications] Failed to load notifications:", err);
        setError(err?.message || "Could not load notifications from server.");
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useFocusEffect(
    useCallback(() => {
      isMountedRef.current = true;
      loadNotifications();
      return () => {
        isMountedRef.current = false;
      };
    }, []),
  );

  useMatchEvents(() => void loadNotifications(false, true));
  // The bell and this list change together.
  const newest = useInboxStore((s) => s.seenUntil);
  const unreadOnServer = useInboxStore((s) => s.unreadNotifications);
  React.useEffect(() => {
    if (newest !== null) void loadNotifications(false, true);
  }, [newest, unreadOnServer]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkAllRead = async () => {
    // Optimistic update
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await notificationService.markAllAsRead();
    } catch (err: any) {
      console.warn("[Notifications] Failed to mark all read:", err);
    }
  };

  const handleNotificationPress = async (notification: InAppNotification) => {
    // Optimistic read update
    if (!notification.isRead) {
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === notification.id ? { ...n, isRead: true } : n,
        ),
      );
      try {
        await notificationService.markAsRead(notification.id);
      } catch (err: any) {
        console.warn("[Notifications] Failed to mark read:", err);
      }
    }

    if (
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }

    // A live invite opens as the pop-up; an old one shows its result on the match page.
    if (notification.type === "MATCH_INVITE" && notification.inviteId) {
      useInviteStore.getState().show(notification.inviteId);
      void useInviteStore.getState().load().catch(() => {});
    }
    router.push(notificationRoute(notification) as never);
  };

  const filteredNotifications = notifications.filter((n) => {
    if (activeFilter === "ALL") return true;
    if (activeFilter === "REQUESTS") {
      return REQUEST_TYPES.includes(n.type);
    }
    if (activeFilter === "MATCHES") return n.type.startsWith("MATCH_") && !REQUEST_TYPES.includes(n.type);
    if (activeFilter === "MESSAGES") return n.type === "CHAT_MESSAGE";
    return true;
  });

  return (
    <ThemedScreen className="flex-1 bg-transparent" edges={["top", "bottom"]}>
      {/* Modern Header */}
      <ArenaHeader
        title="Notifications"
        subtitle="Activity feed"
        showBack
        fallbackRoute="/(tabs)/discover"
        onBack={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace("/(tabs)/discover");
          }
        }}
        rightAction={
          unreadCount > 0 ? (
            <Pressable
              onPress={handleMarkAllRead}
              accessibilityRole="button"
              accessibilityLabel="Mark all notices as read"
              className="w-10 h-10 items-center justify-center rounded-xl bg-[#1B1D22] border border-white/[0.08] active:bg-white/10"
            >
              <Ionicons name="checkmark-done" size={20} color="#E85D26" />
            </Pressable>
          ) : undefined
        }
      />

      {/* Control Strip: Activity Category Filters */}
      <View className="px-4 py-3 bg-[#0C0D0E] border-b border-white/[0.08]">
        <View className="flex-col items-start gap-3 sm:flex-row flex-wrap sm:items-center sm:justify-between">
          <View className="flex-row flex-wrap gap-1.5">
            {(
              [
                { key: "ALL", label: "All Notices" },
                { key: "REQUESTS", label: "Requests" },
                { key: "MATCHES", label: "Matches" },
                { key: "MESSAGES", label: "Messages" },
              ] as const
            ).map((filter) => {
              const isSelected = activeFilter === filter.key;
              return (
                <Pressable
                  key={filter.key}
                  onPress={() => setActiveFilter(filter.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`Filter ${filter.label}`}
                  className={`px-3 py-1.5 rounded-lg border ${
                    isSelected
                      ? "bg-[#E85D26] border-[#E85D26]"
                      : "bg-[#141518]/25 border-white/[0.08] active:bg-[#1B1D22]"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold uppercase tracking-wider ${
                      isSelected ? "text-[#0C0D0E]" : "text-[#A0A5AD]"
                    }`}
                  >
                    {filter.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Unread Counter Pill */}
          <View className="flex-row items-center">
            {unreadCount > 0 ? (
              <View className="flex-row items-center bg-[#E85D26]/15 border border-[#E85D26]/40 px-2 py-0.5 rounded-full">
                <View className="w-1.5 h-1.5 rounded-full bg-[#E85D26] mr-1.5" />
                <Text className="text-[#E85D26] text-[10px] font-bold uppercase tracking-wider">
                  {unreadCount} NEW
                </Text>
              </View>
            ) : (
              <Text className="text-[#5C616A] text-[10px] font-bold uppercase tracking-wider">
                ALL CAUGHT UP
              </Text>
            )}
          </View>
        </View>
      </View>

      <BrowserAlertsCard />

      {/* Main Notification Bulletin Feed */}
      {loading ? (
        <View className="flex-1 items-center justify-center p-8">
          <ActivityIndicator size="large" color="#E85D26" />
          <Text className="text-[#A0A5AD] text-xs font-bold uppercase tracking-wider mt-3">
            SYNCING NOTIFICATION FEED...
          </Text>
        </View>
      ) : error ? (
        <View className="flex-1 items-center justify-center p-8">
          <View className="p-8 mx-4 rounded-2xl bg-[#141518]/25 border border-white/[0.08] items-center justify-center">
            <View className="w-14 h-14 rounded-full bg-[#F4A261]/10 border border-[#F4A261]/30 items-center justify-center mb-3">
              <Ionicons name="alert-circle-outline" size={26} color="#F4A261" />
            </View>
            <Text className="text-[#FFFFFF] text-base font-bold uppercase tracking-tight text-center">
              FEED UNAVAILABLE
            </Text>
            <Text className="text-[#A0A5AD] text-xs text-center mt-1.5 max-w-[260px] leading-4">
              {error}
            </Text>
            <Pressable
              onPress={() => loadNotifications()}
              className="mt-4 px-4 py-2 rounded-lg bg-[#E85D26] active:opacity-90"
            >
              <Text className="text-[#0C0D0E] text-xs font-black uppercase tracking-wider">
                RETRY SYNC
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <ThemedScroll
          kind="form"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 40 }}
          className="flex-1"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadNotifications(true)}
              tintColor="#E85D26"
            />
          }
        >
          {filteredNotifications.length === 0 ? (
            /* Empty State */
            <View className="p-8 mx-4 mt-8 rounded-2xl bg-[#141518]/25 border border-white/[0.08] items-center justify-center">
              <View className="w-14 h-14 rounded-full bg-[#1B1D22] border border-white/[0.08] items-center justify-center mb-3">
                <Ionicons
                  name="notifications-off-outline"
                  size={26}
                  color="#E85D26"
                />
              </View>
              <Text className="text-[#FFFFFF] text-base font-bold uppercase tracking-tight text-center">
                NO NEW NOTICES
              </Text>
              <Text className="text-[#A0A5AD] text-xs text-center mt-1.5 max-w-[260px] leading-4">
                Match requests, captain decisions and activity updates will
                appear here.
              </Text>
              {activeFilter !== "ALL" && (
                <Pressable
                  onPress={() => setActiveFilter("ALL")}
                  className="mt-4 px-4 py-2 rounded-lg bg-[#E85D26] active:opacity-90"
                >
                  <Text className="text-[#0C0D0E] text-xs font-black uppercase tracking-wider">
                    VIEW ALL NOTICES
                  </Text>
                </Pressable>
              )}
            </View>
          ) : (
            /* Notice Slips List */
            <View className="px-4 pt-4 gap-2.5">
              {filteredNotifications.map((notif) => {
                const isActionable = notificationRoute(notif) !== "/notifications";

                return (
                  <Pressable
                    key={notif.id}
                    onPress={() => handleNotificationPress(notif)}
                    accessibilityRole="button"
                    accessibilityLabel={`${notif.isRead ? "Read" : "Unread"} notice: ${notif.title}. ${notif.message}. ${formatTimestamp(notif.createdAt)}`}
                    className={`w-full p-4 rounded-2xl border mb-2.5 active:scale-[0.99] ${
                      notif.isRead
                        ? "bg-[#141518]/60 border-white/[0.08]"
                        : "bg-[#141518]/25 border-white/[0.08] shadow-sm"
                    }`}
                  >
                    {/* Top Header Row: Category Kicker + Timestamp + Unread Indicator */}
                    <View className="flex-row flex-wrap gap-2 items-center justify-between mb-2">
                      <View className="flex-row items-center">
                        <View className="mr-2">
                          {getNotificationIcon(notif.type)}
                        </View>
                        <Text className="text-[#5C616A] text-[10px] font-bold uppercase tracking-widest">
                          {getNotificationKicker(notif.type)}
                        </Text>
                      </View>

                      <View className="flex-row items-center">
                        <Text className="text-[#5C616A] text-[10px] font-bold uppercase tracking-wider mr-2">
                          {formatTimestamp(notif.createdAt)}
                        </Text>
                        {!notif.isRead && (
                          <View className="w-2 h-2 rounded-full bg-[#E85D26]" />
                        )}
                      </View>
                    </View>

                    {/* Notice Title */}
                    <View className="flex-row flex-wrap gap-2 items-center justify-between">
                      <Text
                        className={`text-sm font-bold uppercase tracking-tight ${
                          notif.isRead ? "text-[#A0A5AD]" : "text-[#FFFFFF]"
                        }`}
                      >
                        {notif.title}
                        {(notif.messageCount ?? 1) > 1 ? ` · ${notif.messageCount} messages` : ""}
                      </Text>

                      {/* Specific Action Tags */}
                      {notif.type === "JOIN_REQUEST_RECEIVED" && (
                        <ArenaBadge label="NEW REQUEST" variant="olive" />
                      )}
                      {notif.type === "JOIN_REQUEST_ACCEPTED" && (
                        <ArenaBadge label="SPOT CONFIRMED" variant="olive" />
                      )}
                      {notif.type === "JOIN_REQUEST_REJECTED" && (
                        <ArenaBadge label="NOT ACCEPTED" variant="rust" />
                      )}
                    </View>

                    {/* Notice Body Copy */}
                    <Text
                      className={`text-xs mt-1.5 leading-5 ${
                        notif.isRead
                          ? "text-[#5C616A]"
                          : "text-[#A0A5AD] font-medium"
                      }`}
                    >
                      {notif.message}
                    </Text>

                    {/* Action Link Footer (Only If Actionable) */}
                    {isActionable && (
                      <View className="flex-row flex-wrap gap-2 items-center justify-between mt-3 pt-2 border-t border-white/[0.08]">
                        <Text className="text-[#E85D26] text-[11px] font-bold uppercase tracking-wider">
                          {notif.type === "JOIN_REQUEST_RECEIVED"
                            ? "REVIEW REQUEST →"
                            : notif.type === "JOIN_REQUEST_ACCEPTED"
                              ? "VIEW CONFIRMED SPOT →"
                              : notif.type === "JOIN_REQUEST_REJECTED"
                                ? "VIEW FIXTURE STATUS →"
                                : "VIEW DETAILS →"}
                        </Text>

                        <Ionicons
                          name="chevron-forward"
                          size={14}
                          color={notif.isRead ? "#5C616A" : "#E85D26"}
                        />
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
        </ThemedScroll>
      )}
    </ThemedScreen>
  );
}
