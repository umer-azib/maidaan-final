import React, { useEffect, useState } from "react";
import { Keyboard } from "react-native";
import { router, useRootNavigationState, useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "../theme/Icons";
import { Platform, Pressable, Text, View, useWindowDimensions } from "../theme/Primitives";
import { useThemeColors } from "../theme/AppearanceControls";
import { useAuthStore } from "../../store/useAuthStore";
import { useUnsavedStore } from "../../store/useUnsavedStore";
import { useInboxStore } from "../../store/useInboxStore";
import { badgeLabel } from "../../utils/notificationRoute";
import { FOOTER_TABS, openTab, showsFooter, type NavState } from "../../utils/footer";

export const useSidebar = () => useWindowDimensions().width >= 1000 && Platform.OS === "web";

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") return;
    const ios = Platform.OS === "ios";
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setOpen(true));
    const hidden = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setOpen(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return open;
}

/** The main tabs. They stay on every signed-in page, so one tap leaves any page. */
export function AppFooter() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const sidebar = useSidebar();
  const keyboardOpen = useKeyboardOpen();
  const segments = useSegments() as string[];
  const state = useRootNavigationState() as NavState | undefined;
  const ready = useAuthStore((s) => s.authStatus === "READY");
  const unreadMessages = useInboxStore((s) => s.unreadMessages);
  if (keyboardOpen || !showsFooter(segments, ready)) return null;

  const { active, inStack } = openTab(state);
  const onTab = segments[0] === "(tabs)";
  const current = onTab ? segments[1] : active;
  const paddingBottom = Platform.OS === "ios" ? 26 : Math.max(12, insets.bottom);
  const open = (name: string) => {
    const href = `/(tabs)/${name}` as any;
    // Closes the pages opened on top of the tabs, instead of adding one more to go back through.
    if (!onTab && inStack) router.dismissTo(href);
    else router.navigate(href);
  };
  return (
    <View
      accessibilityRole="tablist"
      style={[
        { backgroundColor: colors.canvas, borderColor: colors.border },
        sidebar
          ? { width: 190, borderRightWidth: 1, paddingTop: 36, paddingHorizontal: 10 }
          : { flexDirection: "row", borderTopWidth: 1, height: (Platform.OS === "ios" ? 62 : 60) + paddingBottom, paddingTop: 6, paddingBottom },
      ]}
    >
      {FOOTER_TABS.map(({ name, title, icon }) => {
        const focused = current === name;
        const color = focused ? "#E85D26" : colors.secondary;
        const badge = name === "chat" ? badgeLabel(unreadMessages) : undefined;
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={badge ? `${title}, ${unreadMessages} unread` : title}
            onPress={() => useUnsavedStore.getState().ask(() => open(name))}
            style={
              sidebar
                ? { height: 56, marginVertical: 5, borderRadius: 12, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 16, backgroundColor: focused ? "rgba(232,93,38,0.12)" : "transparent" }
                : { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 }
            }
          >
            <View>
              <Ionicons name={(focused ? icon : `${icon}-outline`) as any} size={22} color={color} />
              {badge ? (
                <View style={{ position: "absolute", left: 13, top: -6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", backgroundColor: "#E85D26" }}>
                  <Text maxFontSizeMultiplier={1} style={{ color: "#0C0D0E", fontSize: 11, lineHeight: 14, fontWeight: "800" }}>{badge}</Text>
                </View>
              ) : null}
            </View>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color, fontSize: 11, fontWeight: "700", letterSpacing: 0.2 }}>
              {title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
