import { formatMatchWhen } from "../../utils/matchSchedule";
import React, { useCallback, useEffect, useState } from "react";
import { router } from "expo-router";
import { AppState, Modal, Pressable, Text, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";
import { PrimaryButton } from "../ui/PrimaryButton";
import { useAuthStore } from "../../store/useAuthStore";
import { useInviteStore } from "../../store/useInviteStore";
import { useMatchEvents } from "../../utils/useMatchEvents";
import {
  matchLifecycleService,
  RuleError,
  type MatchInvite,
} from "../../services/matchLifecycleService";

type Result = { title: string; message: string; joined?: boolean; expired?: boolean };

const RESULTS: Partial<Record<string, Result>> = {
  JOINED: { title: "You're in", message: "Your spot is confirmed.", joined: true },
  DECLINED: { title: "Invite declined", message: "The captain has been told." },
  EXPIRED: { title: "Invite expired", message: "The time to answer ran out. The captain can invite you again.", expired: true },
  CANCELLED: { title: "Match cancelled", message: "The captain cancelled this match." },
};
const CODE_RESULTS: Record<string, string> = {
  INVITE_EXPIRED: "EXPIRED",
  INVITE_DECLINED: "DECLINED",
  ALREADY_PARTICIPANT: "JOINED",
  MATCH_CANCELLED: "CANCELLED",
};

/** Shows a captain's re-invite over any screen. Showing it is what starts the 90 seconds. */
export function InvitePopup() {
  const userId = useAuthStore((s) => s.currentUser?.id);
  const isPlayer = useAuthStore((s) => s.roles.includes("PLAYER"));
  const { invites, hidden, clockOffset, load, sync, hide, clear } = useInviteStore();
  const [appActive, setAppActive] = useState(AppState.currentState !== "background");
  const [invite, setInvite] = useState<MatchInvite | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dontInviteAgain, setDontInviteAgain] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const reload = useCallback(() => {
    if (userId && isPlayer) load().catch(() => {});
  }, [userId, isPlayer, load]);

  useMatchEvents(reload);
  useEffect(() => {
    clear();
    setInvite(null);
    reload();
  }, [userId, reload, clear]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setAppActive(state === "active");
      if (state === "active") reload();
    });
    return () => subscription.remove();
  }, [reload]);

  // Show the next waiting invite, one at a time. A new invite replaces an old "declined" or
  // "expired" message, but never an unanswered invite or the "You're in" confirmation.
  const next = invites.find((item) => !hidden.includes(item.id));
  useEffect(() => {
    if (!next || !appActive) return;
    if (invite && (!result || result.joined || next.id === invite.id)) return;
    setInvite(next);
    setResult(null);
    setError(null);
    setDontInviteAgain(false);
    setSecondsLeft(null);
  }, [invite, result, next, appActive]);

  const finish = useCallback((status: string) => {
    setResult(RESULTS[status] ?? { title: "Invite closed", message: "This invite is no longer available." });
  }, []);

  // Tell the server it is open. Repeating this never restarts the countdown.
  const inviteId = invite?.id;
  const stillListed = !inviteId || invites.some((item) => item.id === inviteId);
  useEffect(() => {
    if (!inviteId || result || busy || !appActive) return;
    let cancelled = false;
    matchLifecycleService
      .openInvite(inviteId)
      .then(({ invite: fresh, serverNow }) => {
        if (cancelled) return;
        sync(fresh, serverNow);
        if (fresh.status === "OPENED") setInvite(fresh);
        else finish(fresh.status);
      })
      .catch((e) => !cancelled && setError((e as Error).message));
    return () => {
      cancelled = true;
    };
    // Runs again when the invite disappears from the server's list, to learn why.
  }, [inviteId, stillListed, appActive]);

  const expiresAt = invite?.expiresAt;
  useEffect(() => {
    if (!expiresAt || result) return;
    const tick = () => {
      const left = Math.ceil((Date.parse(expiresAt) - Date.now() - clockOffset) / 1000);
      setSecondsLeft(Math.max(0, left));
      if (left <= 0 && !busy) finish("EXPIRED");
    };
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [expiresAt, clockOffset, result, busy, finish]);

  if (!invite) return null;

  const answer = async (run: () => Promise<{ invite: MatchInvite }>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      finish((await run()).invite.status);
    } catch (e) {
      const status = e instanceof RuleError && e.code ? CODE_RESULTS[e.code] : undefined;
      if (status) finish(status);
      else setError((e as Error).message);
    } finally {
      setBusy(false);
      reload();
    }
  };
  const close = () => {
    hide(invite.id);
    setInvite(null);
  };
  const block = async () => {
    await matchLifecycleService.declineInvite(invite.id, true).catch(() => {});
    close();
  };

  const optOut = "Don't invite me again for this match";
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View className="flex-1 bg-black/80 items-center justify-center p-5">
        <View
          accessibilityRole="alert"
          accessibilityLabel="Match invite"
          style={{ backgroundColor: "#141518" }}
          className="w-full max-w-sm rounded-2xl p-5 border border-white/[0.12]"
        >
          <View className="flex-row flex-wrap gap-2 items-center justify-between">
            <Text style={{ color: "#E85D26" }} className="text-xs font-bold">
              {result ? "Match invite" : `${invite.captainName} invited you`}
            </Text>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close invite" className="w-11 h-11 items-end justify-center">
              <Ionicons name="close" size={20} color="#A0A5AD" />
            </Pressable>
          </View>
          <Text style={{ color: "#FFFFFF" }} className="text-xl font-bold">
            {result ? result.title : invite.matchTitle}
          </Text>
          <Text style={{ color: "#A0A5AD" }} className="text-sm mt-1 leading-5">
            {result ? result.message : `${invite.venueName}, ${formatMatchWhen(invite.date, invite.startTime)}`}
          </Text>

          {result ? (
            <View className="mt-5" style={{ gap: 10 }}>
              {result.joined ? (
                <PrimaryButton
                  title="View match"
                  onPress={() => {
                    close();
                    router.push(`/match/${invite.matchId}`);
                  }}
                />
              ) : (
                <PrimaryButton title="Close" onPress={close} />
              )}
              {result.expired ? <PrimaryButton title={optOut} variant="ghost" size="sm" onPress={block} /> : null}
            </View>
          ) : (
            <>
              <View className="mt-4 items-center">
                <Text accessibilityLiveRegion="polite" style={{ color: "#FFFFFF" }} className="text-4xl font-bold">
                  {secondsLeft === null ? "–" : `${secondsLeft}s`}
                </Text>
                <Text style={{ color: "#A0A5AD" }} className="text-xs mt-1 text-center">
                  left to answer. This invite does not hold a spot.
                </Text>
              </View>
              {error ? (
                <Text style={{ color: "#EF4444" }} className="text-sm mt-3 text-center">{error}</Text>
              ) : null}
              <View className="mt-4" style={{ gap: 10 }}>
                <PrimaryButton title={busy ? "Please wait..." : "Join"} disabled={busy} onPress={() => answer(() => matchLifecycleService.joinInvite(invite.id))} />
                <PrimaryButton title="Decline" variant="outline" disabled={busy} onPress={() => answer(() => matchLifecycleService.declineInvite(invite.id, dontInviteAgain))} />
                <Pressable
                  onPress={() => setDontInviteAgain((value) => !value)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: dontInviteAgain }}
                  accessibilityLabel={optOut}
                  className="flex-row items-center justify-center min-h-[44px]"
                >
                  <Ionicons name={dontInviteAgain ? "checkbox" : "square-outline"} size={18} color="#E85D26" />
                  <Text style={{ color: "#A0A5AD" }} className="text-sm ml-2">{optOut} if I decline</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}
