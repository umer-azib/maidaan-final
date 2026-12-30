import React, { useEffect } from "react";
import { Modal, View, Text, ScrollView, Pressable } from "../theme/Primitives";
import { router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "../theme/Icons";
import { useAuthStore } from "../../store/useAuthStore";
import { useGuideStore } from "../../store/useGuideStore";

const COMMON_CHAPTERS = [
  {
    title: "Welcome to Maidaan",
    steps: [
      "Find nearby games, explore sports venues and improve your game in one place. Maidaan currently focuses on Lahore.",
      "Use Discover for matches, Venues for courts and slots, AI Coach for training, Chat for conversations and Profile for your account.",
      "You can close this guide at any time and reopen it from the help icon or your profile.",
    ],
  },
  {
    title: "Set up your account",
    steps: [
      "Create an account with a strong password and verify your email using the link in your inbox.",
      "Complete your name, phone number, home address, sports and skill level. Add a profile photo if you like.",
      "Use Profile to update your details, become a captain or register a sports venue. You keep one account and switch between its roles.",
    ],
  },
  {
    title: "Find and join a match",
    steps: [
      "Open Discover and choose a sport. Open a match to check the date, time, skill level, fee and open spots.",
      "Tap the venue or location to view the match address on a map. Weather is advisory; check with the host if conditions change.",
      "Tap Request to Join. Your spot is confirmed only after the captain accepts. Check Notifications and your match chat for updates.",
    ],
  },
  {
    title: "Invites, fees and leaving",
    steps: [
      "A captain who turned you down can still invite you later. Open the invite within 30 minutes, then choose Join or Decline within 90 seconds. An invite does not hold a spot.",
      "A match can have a fee per player. Settle it with the captain; the app does not collect it.",
      "You can cancel a request while it waits, or leave a match before it starts.",
    ],
  },
  {
    title: "Explore venues and slots",
    steps: [
      "Open Venues, select Lahore and search by venue name, address or area. Switch between the list and map.",
      "Open a venue to view its photos, courts, hourly prices and free slots. An admin approves every venue and court before players can see it.",
      "Listings marked as demo are examples. Their prices and times are for demonstration.",
    ],
  },
  {
    title: "Bookings and cancellation",
    steps: [
      "Choose a date up to 60 days ahead. Slots start on the hour and last one hour. Tap one or more in a row on the same court to see the total.",
      "Tap Just book, or Create a match to book the slot and find players for it. Your booking is confirmed at once. Nothing is paid online: you pay at the venue.",
      "See your bookings under My Bookings in the menu. You can cancel for free until the slot starts. If the slot has a match, cancelling the booking also cancels the match. If the venue cancels, you get a notification with the reason.",
    ],
  },
  {
    title: "Chat and notifications",
    steps: [
      "Chat shows your direct and match-group conversations. Use the correct match group to coordinate with your squad.",
      "Notifications show updates such as join-request decisions, invites, bookings and support replies. Tap one to open it.",
      "Keep conversations respectful. Report inappropriate conduct through the reporting controls where available.",
    ],
  },
  {
    title: "Your AI tools",
    steps: [
      "Use AI Coach for short tips on technique, tactics and drills at your skill level. Choose your sport in the message box, then type your question. New chat starts fresh, and Show earlier chats brings the old ones back.",
      "Ask AI Coach or Your Assistant for your bookings, your matches or a free court, for example: padel tomorrow evening under Rs. 3,000. Book opens the slot picker. The AI never books or cancels for you.",
      "Your Assistant can prepare a new match or an answer to a join request for captains. Nothing changes until you confirm it. AI answers can be wrong, and coaching is not medical advice.",
    ],
  },
  {
    title: "Help and support",
    steps: [
      "Open Help from the menu on Discover, then tap Contact support. Choose what it is about, write your message and add a screenshot if it helps.",
      "Follow your query under My queries. You get a notification when an admin replies.",
      "Never send passwords or card numbers. You can send up to 3 queries an hour and 10 a day.",
    ],
  },
];
const ROLE_CHAPTERS = {
  TEAM_CAPTAIN: {
    title: "Captain workspace",
    steps: [
      "Create your team, then create a match with its sport, venue, time, number of players and fee. Choosing a free slot also books the court; you pay at the venue.",
      "Accept or decline each join request. Accepting a player you turned down before sends a timed invite instead, and they join only if they accept it.",
      "Use Captain Desk to manage open spots and open the squad chat. When you cancel a match, you choose whether to keep or release its booked slot.",
    ],
  },
  HUB_OWNER: {
    title: "Venue owner workspace",
    steps: [
      "Set up your venue in four steps: Details, Courts, Opening hours, then Review and submit. Every step is saved, and the last one lists anything missing.",
      "Give each court its sport, photos and price per hour. One-hour slots are made from your opening hours, and you can close single dates.",
      "An admin approves the venue and each court, or tells you what to fix. A new court, or a changed sport, hides only that court until it is approved. A changed name, area, address or pin hides the whole venue. Prices and hours need no approval.",
      "Bookings are confirmed at once and players pay you at the venue. See them in Venue Bookings. If you must cancel one, give the player a reason.",
    ],
  },
  ADMIN: {
    title: "Admin control center",
    steps: [
      "In Venue Approvals, check the details, pin, photos, prices and hours, then decide on the venue and on each court. Give a reason when something must change.",
      "Answer queries in the Support Inbox and check Reports. Suspend rule-breaking accounts or listings when necessary. Suspensions preserve history and allow reinstatement.",
      "Super-user access is restricted. Grant it only to trusted people; role selection and public signup never grant administrator permissions.",
    ],
  },
};

export function GuideButton({ compact = false }: { compact?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Open Maidaan guide"
      onPress={useGuideStore.getState().open}
      className={
        compact
          ? "w-11 h-11 items-center justify-center"
          : "min-h-[44px] flex-row items-center justify-center gap-2"
      }
    >
      <Ionicons name="help-circle-outline" size={22} color="#E85D26" />
      {!compact ? (
        <Text className="text-[#E85D26] text-sm font-semibold">
          How Maidaan works
        </Text>
      ) : null}
    </Pressable>
  );
}

export function AppGuide() {
  const { visible, chapter, select, close, open } = useGuideStore();
  const userId = useAuthStore((state) => state.currentUser?.id);
  const status = useAuthStore((state) => state.authStatus);
  const mode = useAuthStore((state) => state.activeMode);
  const roles = useAuthStore((state) => state.roles);
  const key = userId ? `maidaan.guide.seen.v1:${userId}` : null;
  useEffect(() => {
    close();
  }, [userId, close]);
  useEffect(() => {
    let active = true;
    if (key && status === "READY")
      void AsyncStorage.getItem(key)
        .then((seen) => {
          if (active && !seen) open();
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [key, status, open]);
  const dismiss = () => {
    close();
    if (key) void AsyncStorage.setItem(key, "1").catch(() => {});
  };
  const openSupport = (href: "/support" | "/support?tab=mine") => {
    dismiss();
    router.push(href);
  };
  // Admins answer queries, so only the other roles can send them.
  const canAsk = status === "READY" && roles.some((role) => role !== "ADMIN");
  const extra =
    mode in ROLE_CHAPTERS
      ? ROLE_CHAPTERS[mode as keyof typeof ROLE_CHAPTERS]
      : null;
  const chapters = extra ? [...COMMON_CHAPTERS, extra] : COMMON_CHAPTERS;
  const index = Math.min(chapter, chapters.length - 1),
    current = chapters[index];
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={dismiss}
    >
      <View className="flex-1 bg-black/70 justify-center items-center px-4 py-8">
        <View
          accessibilityViewIsModal
          className="w-full max-w-[640px] max-h-[88%] rounded-3xl bg-[#141518] border border-white/[0.12] overflow-hidden"
        >
          <View className="px-5 pt-4 flex-row flex-wrap gap-2 justify-between items-center">
            <Text className="text-[#E85D26] text-xs font-bold uppercase tracking-wider">
              Your Maidaan guide
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close Maidaan guide"
              onPress={dismiss}
              className="w-11 h-11 items-center justify-center"
            >
              <Ionicons name="close" size={22} color="#A0A5AD" />
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 20,
              gap: 8,
              paddingBottom: 12,
            }}
          >
            {chapters.map((item, i) => (
              <Pressable
                key={item.title}
                accessibilityRole="button"
                accessibilityLabel={`Guide chapter ${i + 1}: ${item.title}`}
                accessibilityState={{ selected: index === i }}
                onPress={() => select(i)}
                className={`min-h-[44px] px-3 rounded-full justify-center border ${index === i ? "bg-[#E85D26]/15 border-[#E85D26]" : "border-white/[0.08]"}`}
              >
                <Text
                  className={
                    index === i
                      ? "text-[#E85D26] text-xs"
                      : "text-[#A0A5AD] text-xs"
                  }
                >
                  {i + 1}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <ScrollView
            key={current.title}
            contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 20 }}
          >
            <Text
              accessibilityRole="header"
              className="text-white text-2xl font-bold mb-4"
            >
              {current.title}
            </Text>
            {current.steps.map((step, i) => (
              <View key={step} className="flex-row gap-3 mb-4">
                <Text className="text-[#E85D26] text-sm font-bold">
                  {i + 1}.
                </Text>
                <Text className="text-[#A0A5AD] text-sm leading-6 flex-1">
                  {step}
                </Text>
              </View>
            ))}
          </ScrollView>
          {canAsk ? (
            <View className="px-5 pt-3 flex-row gap-2 border-t border-white/[0.08]">
              {([["Contact support", "/support"], ["My queries", "/support?tab=mine"]] as const).map(([title, href]) => (
                <Pressable
                  key={title}
                  accessibilityRole="button"
                  onPress={() => openSupport(href)}
                  className="flex-1 min-h-[44px] px-2 rounded-full items-center justify-center border border-[#E85D26]/40 bg-[#E85D26]/10"
                >
                  <Text className="text-[#E85D26] text-xs font-bold">{title}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View className="px-5 py-4 border-t border-white/[0.08] flex-row flex-wrap items-center justify-between gap-3">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous guide chapter"
              disabled={index === 0}
              onPress={() => select(index - 1)}
              className="min-h-[44px] px-3 justify-center"
            >
              <Text
                className={
                  index === 0
                    ? "text-[#5C616A] text-sm"
                    : "text-[#A0A5AD] text-sm"
                }
              >
                Back
              </Text>
            </Pressable>
            <Text className="text-[#A0A5AD] text-xs">
              {index + 1} / {chapters.length}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                index === chapters.length - 1
                  ? "Finish Maidaan guide"
                  : "Next guide chapter"
              }
              onPress={() =>
                index === chapters.length - 1 ? dismiss() : select(index + 1)
              }
              className="min-h-[44px] px-5 bg-[#E85D26] rounded-full justify-center"
            >
              <Text className="text-white text-sm font-bold">
                {index === chapters.length - 1 ? "Got it" : "Next"}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
