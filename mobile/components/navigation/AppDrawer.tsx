import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image, Modal, Pressable, ScrollView, Text, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";
import { useThemeColors } from "../theme/AppearanceControls";
import { UnreadBadge } from "../notifications/UnreadBadge";
import { Action, styles } from "../venues/VenueUI";
import { joinRequestService } from "../../services/joinRequestService";
import { useAuthStore } from "../../store/useAuthStore";
import { useDrawerStore } from "../../store/useDrawerStore";
import { useGuideStore } from "../../store/useGuideStore";
import { useInboxStore } from "../../store/useInboxStore";
import { drawerGroups, roleNames, type DrawerLink } from "../../utils/drawerLinks";
import { useMatchEvents } from "../../utils/useMatchEvents";

/** The menu opened from Discover. Tapping outside, the back button and every link close it. */
export function AppDrawer() {
  const visible = useDrawerStore((state) => state.visible);
  return visible ? <Drawer /> : null;
}

function Drawer() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const close = useDrawerStore((state) => state.close);
  const { currentUser, playerProfile, roles, logout } = useAuthStore();
  const notifications = useInboxStore((state) => state.unreadNotifications);
  const [requests, setRequests] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const isCaptain = roles.includes("TEAM_CAPTAIN");

  const countRequests = useCallback(() => {
    if (isCaptain) joinRequestService.countPending().then(setRequests).catch(() => {});
  }, [isCaptain]);
  useEffect(countRequests, [countRequests]);
  useMatchEvents(countRequests);

  const open = ({ href }: DrawerLink) => {
    close();
    if (href) router.push(href as any);
    else useGuideStore.getState().open();
  };
  const leave = async () => {
    close();
    await logout();
    router.replace("/(auth)/login");
  };

  const name = currentUser?.name || "Player";
  const initials = name.split(" ").filter(Boolean).map((word) => word[0]).join("").slice(0, 2).toUpperCase();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.6)" }]} />
        <View
          accessibilityViewIsModal
          style={{ width: "82%", maxWidth: 320, height: "100%", paddingTop: insets.top, backgroundColor: colors.canvas, borderRightWidth: 1, borderColor: colors.border }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 18, borderBottomWidth: 1, borderColor: colors.border }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: "#E85D26", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
              {playerProfile?.avatarUrl ? (
                <Image source={{ uri: playerProfile.avatarUrl }} accessibilityLabel="Your profile photo" style={{ width: 48, height: 48 }} />
              ) : (
                <Text style={{ color: "#E85D26", fontSize: 17, fontWeight: "800" }}>{initials}</Text>
              )}
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text numberOfLines={2} style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "700" }}>{name}</Text>
              <Text style={{ color: "#A0A5AD", fontSize: 12 }}>{roleNames(roles)}</Text>
            </View>
          </View>
          {confirming ? (
            <View accessibilityRole="alert" style={{ padding: 18, gap: 12 }}>
              <Text style={styles.heading}>Log out?</Text>
              <Text style={styles.text}>You need your email and password to sign in again.</Text>
              <Action title="Stay signed in" onPress={() => setConfirming(false)} />
              <Action title="Log out" danger onPress={() => void leave()} />
            </View>
          ) : (
            <ScrollView contentContainerStyle={{ paddingHorizontal: 10, paddingTop: 6, paddingBottom: insets.bottom + 18 }}>
              {drawerGroups(roles).map((group) => (
                <View key={group.title}>
                  <Text style={[styles.label, { paddingHorizontal: 8, paddingTop: 14, paddingBottom: 4 }]}>{group.title}</Text>
                  {group.links.map((link) => (
                    <Row
                      key={link.title}
                      title={link.title}
                      icon={link.icon}
                      count={link.count === "requests" ? requests : link.count === "notifications" ? notifications : 0}
                      onPress={() => open(link)}
                    />
                  ))}
                </View>
              ))}
              <Row title="Log out" icon="log-out-outline" onPress={() => setConfirming(true)} />
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

function Row({ title, icon, count = 0, onPress }: { title: string; icon: string; count?: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `${title}, ${count}` : title}
      onPress={onPress}
      style={{ minHeight: 46, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 8 }}
    >
      <Ionicons name={icon as any} size={20} color="#E85D26" />
      <Text style={{ flex: 1, color: "#FFFFFF", fontSize: 14, fontWeight: "600" }}>{title}</Text>
      <UnreadBadge count={count} />
    </Pressable>
  );
}
