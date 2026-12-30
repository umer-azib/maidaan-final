import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useStore } from 'zustand';
import type { CaptainActionSummary } from '../services/agentService';
import type { CoachSport } from '../types';
import { COACH_SPORTS, failedQuestion, inNewestChat, mergeCoachThreads, startAfter, threadsToExtend, type ChatMessage, type ChatStart } from '../utils/coachChat';
import { useAuthStore } from './useAuthStore';
import { assistantHistory, useAssistantThread } from './useAssistantHistory';

// Logging out deletes every key that starts with "maidaan.assistant-".
const startKey = (userId: string) => 'maidaan.assistant-chat-start.v1:' + userId;

/** One chat for all sports. The chosen sport decides where the next question is saved. */
export function useCoachChat() {
  const { currentUser, playerProfile } = useAuthStore();
  const userId = currentUser?.id;
  const threads = {
    cricket: useAssistantThread(userId, 'coach', 'cricket'),
    football: useAssistantThread(userId, 'coach', 'football'),
    padel: useAssistantThread(userId, 'coach', 'padel'),
    badminton: useAssistantThread(userId, 'coach', 'badminton'),
  };
  const mainSport = COACH_SPORTS.find((item) => item === playerProfile?.preferredSports?.[0]) ?? 'cricket';
  const sport = useStore(assistantHistory.store, (state) => (userId && state.sports[userId]) || mainSport);

  const [saved, setSaved] = useState<{ userId: string; start: ChatStart | null } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    AsyncStorage.getItem(startKey(userId))
      .then((raw) => {
        const start = raw ? JSON.parse(raw) : null;
        return typeof start?.after === 'number' && Array.isArray(start.hidden) ? (start as ChatStart) : null;
      })
      .catch(() => null)
      .then((start) => { if (active) setSaved({ userId, start }); });
    return () => { active = false; };
  }, [userId]);
  const isStartKnown = Boolean(saved && saved.userId === userId);
  const start = isStartKnown ? saved!.start : null;
  const setStart = (next: ChatStart | null) => {
    if (!userId) return;
    setSaved({ userId, start: next });
    void (next ? AsyncStorage.setItem(startKey(userId), JSON.stringify(next)) : AsyncStorage.removeItem(startKey(userId))).catch(() => {});
  };

  const all = Object.values(threads);
  const everything = mergeCoachThreads(threads);
  const messages = everything.filter((message) => inNewestChat(message, start));
  const isSending = all.some((thread) => thread.sending);
  const isClearing = all.some((thread) => thread.clearing);
  // A history that is still loading would be missed by New chat and by Delete.
  const isSettled = isStartKnown && !isSending && !isClearing && all.every((thread) => thread.conversationId && !thread.loading);
  const failed = isSending ? null : failedQuestion(messages, threads);
  const current = threads[sport];
  const isReady = Boolean(current.conversationId) && !current.loading && !isSending && !isClearing;

  const send = (text: string) => {
    if (userId && isReady) void assistantHistory.send(userId, 'coach', sport, text);
  };
  return {
    messages, sport, failed, isSending, isReady,
    firstName: currentUser?.name?.trim().split(/\s+/)[0] || 'there',
    draft: current.draft,
    canType: current.hydrated,
    isOpening: !isStartKnown || all.some((thread) => !thread.hydrated || (thread.loading && !thread.conversationId)),
    canStartNew: isSettled && messages.length > 0,
    /** Why a reply or the saved chats did not arrive. */
    error: failed ? threads[failed.sport].error : (all.find((thread) => thread.error && !thread.failedTurn)?.error ?? null),
    hasEarlierChats: Boolean(start) && everything.length > messages.length,
    hasOlderMessages: !start && threadsToExtend(threads).length > 0,
    canDelete: isSettled && !start && everything.length > 0,
    send,
    setDraft(text: string) {
      if (userId) assistantHistory.setDraft(userId, 'coach', sport, text);
    },
    chooseSport(next: CoachSport) {
      if (!userId || next === sport) return;
      if (current.draft) {
        assistantHistory.setDraft(userId, 'coach', next, current.draft);
        assistantHistory.setDraft(userId, 'coach', sport, '');
      }
      assistantHistory.setSport(userId, next);
    },
    tryAgain() {
      if (!userId) return;
      if (failed) void assistantHistory.send(userId, 'coach', failed.sport, failed.text, failed.clientMessageId);
      else for (const item of COACH_SPORTS) void assistantHistory.load(userId, 'coach', item);
    },
    newChat() { setStart(startAfter(everything)); },
    showEarlierChats() { setStart(null); },
    loadOlder() {
      if (userId) for (const item of threadsToExtend(threads)) void assistantHistory.load(userId, 'coach', item, true);
    },
    deleteAll() {
      if (userId) for (const item of COACH_SPORTS) if (threads[item].messages.length) void assistantHistory.reset(userId, 'coach', item);
    },
    updateAction(message: ChatMessage, action: CaptainActionSummary) {
      if (userId) assistantHistory.updateAction(userId, 'coach', message.sport, message.id, action);
    },
  };
}
