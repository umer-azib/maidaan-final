import React, { useEffect, useRef, useState } from "react";
import { Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View,
} from "../../components/theme/Primitives";
import { Ionicons, MaterialCommunityIcons } from "../../components/theme/Icons";
import { AssistantResults } from "../../components/concierge/AssistantResults";
import { AssistantMarkdownText } from "../../components/ui/AssistantMarkdownText";
import { useCoachChat } from "../../store/useCoachChat";
import type { CoachSport } from "../../types";
import { COACH_SPORTS, suggestions, type ChatMessage } from "../../utils/coachChat";
import { useKeyboardShown } from "../../utils/useKeyboardShown";

const SPORT_ICONS = { cricket: "cricket", football: "soccer", padel: "tennis", badminton: "badminton" } as const;
const sportName = (sport: CoachSport) => sport[0].toUpperCase() + sport.slice(1);

export default function AICoachScreen() {
  const insets = useSafeAreaInsets();
  const chat = useCoachChat();
  const [isChoosing, setIsChoosing] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const scroll = useRef<ScrollView>(null);
  // Follows the newest message, until the reader scrolls up or asks for older ones.
  const follow = useRef(true);
  const toEnd = () => scroll.current?.scrollToEnd({ animated: true });
  useKeyboardShown(toEnd);

  const lastId = chat.messages.at(-1)?.id;
  const hasFailed = Boolean(chat.failed || chat.error);
  useEffect(() => {
    follow.current = true;
    const timer = setTimeout(toEnd, 100);
    return () => clearTimeout(timer);
  }, [lastId, chat.isSending, hasFailed]);

  const isEmpty = chat.messages.length === 0 && !chat.isSending;
  const canSend = chat.isReady && Boolean(chat.draft.trim());
  const send = (text: string) => {
    setIsChoosing(false);
    chat.send(text);
  };
  const newChat = () => {
    setIsDeleting(false);
    chat.newChat();
  };

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.header}>
        <Text accessibilityRole="header" style={s.title}>AI Coach</Text>
        <Pressable
          onPress={newChat}
          disabled={!chat.canStartNew}
          accessibilityRole="button"
          accessibilityLabel="New chat"
          accessibilityState={{ disabled: !chat.canStartNew }}
          style={[s.newChat, !chat.canStartNew && { opacity: 0.45 }]}
        >
          <Ionicons name="create-outline" size={18} color="#E85D26" />
          <Text style={s.link}>New chat</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0} style={{ flex: 1 }}>
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={() => { follow.current = false; }}
          onContentSizeChange={() => { if (follow.current) toEnd(); }}
        >
          <View style={[s.column, isEmpty && { flexGrow: 1, justifyContent: "center" }]}>
            {isEmpty && chat.isOpening && !chat.error ? <ActivityIndicator color="#E85D26" accessibilityLabel="Loading your chats" /> : null}
            {isEmpty && (!chat.isOpening || chat.error) ? (
              <Welcome name={chat.firstName} sport={chat.sport} disabled={!chat.isReady} onAsk={send} />
            ) : null}
            {chat.hasEarlierChats ? (
              <TextButton label="Show earlier chats" onPress={chat.showEarlierChats} />
            ) : null}
            {!isEmpty && chat.hasOlderMessages ? (
              <TextButton label="Load older messages" onPress={() => { follow.current = false; chat.loadOlder(); }} />
            ) : null}
            {chat.canDelete && !isEmpty ? (
              isDeleting ? (
                <View style={s.confirm}>
                  <Text style={s.small}>Delete all your AI Coach chats for good?</Text>
                  <TextButton label="Delete" onPress={() => { setIsDeleting(false); chat.deleteAll(); }} />
                  <TextButton label="Keep" onPress={() => setIsDeleting(false)} />
                </View>
              ) : (
                <TextButton label="Delete chat history" quiet onPress={() => setIsDeleting(true)} />
              )
            ) : null}

            {chat.messages.map((message) => (
              <Message key={`${message.clientMessageId}:${message.role}`} message={message} onActionComplete={(action) => chat.updateAction(message, action)} />
            ))}
            {chat.isSending ? <Typing /> : null}
            {hasFailed && !chat.isSending ? (
              <View accessibilityRole="alert" style={s.failed}>
                <Ionicons name="alert-circle-outline" size={20} color="#EF4444" />
                <Text style={s.failedText}>
                  {chat.failed ? "No reply arrived. " : "Your chats could not be loaded. "}
                  {chat.error}
                </Text>
                <Pressable onPress={chat.tryAgain} accessibilityRole="button" accessibilityLabel="Try again" style={s.tryAgain}>
                  <Text style={s.onOrange}>Try again</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </ScrollView>

        <View style={[s.bottom, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          <View style={[s.box, isTyping && { borderColor: "#E85D26" }]}>
            {isChoosing ? (
              <View accessibilityRole="radiogroup" accessibilityLabel="Sport" style={s.sports}>
                {COACH_SPORTS.map((sport) => {
                  const isChosen = sport === chat.sport;
                  return (
                    <Pressable
                      key={sport}
                      onPress={() => { chat.chooseSport(sport); setIsChoosing(false); }}
                      accessibilityRole="radio"
                      accessibilityLabel={sportName(sport)}
                      accessibilityState={{ checked: isChosen }}
                      style={[s.sport, isChosen && { borderColor: "#E85D26" }]}
                    >
                      <MaterialCommunityIcons name={SPORT_ICONS[sport]} size={16} color={isChosen ? "#E85D26" : "#A0A5AD"} />
                      <Text style={s.sportText}>{sportName(sport)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            <TextInput
              value={chat.draft}
              onChangeText={chat.setDraft}
              editable={chat.canType}
              maxLength={1500}
              placeholder="Ask about courts, bookings or tips"
              placeholderTextColor="#A0A5AD"
              accessibilityLabel="Your question"
              returnKeyType="send"
              submitBehavior="submit"
              onSubmitEditing={() => { if (canSend) send(chat.draft); }}
              onFocus={() => setIsTyping(true)}
              onBlur={() => setIsTyping(false)}
              // The whole box is highlighted instead.
              style={[s.input, Platform.OS === "web" && ({ outlineStyle: "none" } as object)]}
            />
            <View style={s.tools}>
              <Pressable
                onPress={() => setIsChoosing((open) => !open)}
                accessibilityRole="button"
                accessibilityLabel={`Sport: ${sportName(chat.sport)}. Change`}
                accessibilityState={{ expanded: isChoosing }}
                style={s.chosen}
              >
                <MaterialCommunityIcons name={SPORT_ICONS[chat.sport]} size={18} color="#E85D26" />
                <Text style={s.sportText}>{sportName(chat.sport)}</Text>
                <Ionicons name={isChoosing ? "chevron-down" : "chevron-up"} size={14} color="#A0A5AD" />
              </Pressable>
              <Pressable
                onPress={() => send(chat.draft)}
                disabled={!canSend}
                accessibilityRole="button"
                accessibilityLabel="Send"
                accessibilityState={{ disabled: !canSend }}
                style={[s.send, { backgroundColor: canSend ? "#E85D26" : "#22252B" }]}
              >
                <Ionicons name="arrow-up" size={20} color={canSend ? "#FFFFFF" : "#A0A5AD"} />
              </Pressable>
            </View>
          </View>
          <Text style={s.note}>AI can make mistakes. Not medical advice.</Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Welcome({ name, sport, disabled, onAsk }: { name: string; sport: CoachSport; disabled: boolean; onAsk: (question: string) => void }) {
  return (
    <View style={{ gap: 24, paddingVertical: 16 }}>
      <Text accessibilityRole="header" style={s.hello}>Hi {name}, what do you need today?</Text>
      <View style={s.suggestions}>
        {suggestions(sport).map(({ label, icon, question }) => (
          <Pressable key={label} onPress={() => onAsk(question)} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={s.suggestion}>
            <Ionicons name={icon} size={20} color="#E85D26" />
            <Text style={s.suggestionText}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Message({ message, onActionComplete }: { message: ChatMessage; onActionComplete: React.ComponentProps<typeof AssistantResults>["onActionComplete"] }) {
  if (message.role === "user")
    return (
      <View style={s.bubble}>
        <Text style={s.text}>{message.text}</Text>
      </View>
    );
  return (
    <View style={{ alignSelf: "stretch" }}>
      <AssistantMarkdownText text={message.text} fontSize={16} />
      <AssistantResults {...message.details} onActionComplete={onActionComplete} />
    </View>
  );
}

function Typing() {
  const [glow] = useState(() => new Animated.Value(0.3));
  useEffect(() => {
    const step = (toValue: number) => Animated.timing(glow, { toValue, duration: 500, useNativeDriver: Platform.OS !== "web" });
    const loop = Animated.loop(Animated.sequence([step(1), step(0.3)]));
    loop.start();
    return () => loop.stop();
  }, [glow]);
  return (
    <View accessible accessibilityLiveRegion="polite" accessibilityLabel="AI Coach is typing" style={s.typing}>
      {[0, 1, 2].map((dot) => <Animated.View key={dot} style={[s.dot, { opacity: glow }]} />)}
    </View>
  );
}

function TextButton({ label, quiet, onPress }: { label: string; quiet?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={s.textButton}>
      <Text style={quiet ? s.small : s.link}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0C0D0E" },
  header: { minHeight: 56, paddingLeft: 16, paddingRight: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  newChat: { minHeight: 44, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 6 },
  link: { color: "#E85D26", fontSize: 14, fontWeight: "600" },
  small: { color: "#A0A5AD", fontSize: 13 },
  scroll: { flexGrow: 1, padding: 16 },
  column: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 20 },
  hello: { color: "#FFFFFF", fontSize: 26, lineHeight: 34, fontWeight: "700", textAlign: "center" },
  suggestions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  suggestion: { flexGrow: 1, flexBasis: "45%", minHeight: 76, padding: 14, gap: 8, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#141518" },
  suggestionText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  bubble: { alignSelf: "flex-end", maxWidth: "85%", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, borderBottomRightRadius: 6, backgroundColor: "#22252B" },
  text: { color: "#FFFFFF", fontSize: 16, lineHeight: 24 },
  typing: { flexDirection: "row", gap: 6, paddingVertical: 10, alignSelf: "flex-start" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#E85D26" },
  failed: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: "rgba(239,68,68,0.45)" },
  failedText: { color: "#FFFFFF", fontSize: 14, lineHeight: 20, flexGrow: 1, flexShrink: 1, flexBasis: 180 },
  tryAgain: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: "center", backgroundColor: "#E85D26" },
  onOrange: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  textButton: { minHeight: 44, paddingHorizontal: 12, alignSelf: "center", justifyContent: "center" },
  confirm: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center" },
  bottom: { paddingHorizontal: 12, paddingTop: 4 },
  box: { width: "100%", maxWidth: 744, alignSelf: "center", padding: 6, borderRadius: 24, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "#141518" },
  sports: { flexDirection: "row", flexWrap: "wrap", gap: 6, padding: 4 },
  sport: { minHeight: 44, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 22, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  sportText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  input: { minHeight: 44, paddingHorizontal: 12, color: "#FFFFFF", fontSize: 16 },
  tools: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  chosen: { minHeight: 44, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  note: { color: "#A0A5AD", fontSize: 12, textAlign: "center", paddingTop: 6 },
});
