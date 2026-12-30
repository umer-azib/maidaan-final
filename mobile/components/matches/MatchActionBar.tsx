import React, { useState } from "react";
import { router } from "expo-router";
import { Text, View } from "../theme/Primitives";
import { PrimaryButton } from "../ui/PrimaryButton";
import { chatService } from "../../services/chatService";
import { joinRequestService } from "../../services/joinRequestService";
import { matchLifecycleService, type MatchState } from "../../services/matchLifecycleService";
import { useInviteStore } from "../../store/useInviteStore";

const LAST_REQUEST: Partial<Record<string, string>> = {
  REJECTED: "The captain did not accept your last request.",
  DECLINED: "You declined the captain's invite.",
  EXPIRED: "Your last request or invite has ended.",
  LEFT: "You left this match.",
};

interface Props {
  matchId: string;
  state: MatchState | null;
  /** The account has the player role. Captains keep it, so they can join other matches. */
  canPlay: boolean;
  onChanged: () => void;
}

/** One status line and the buttons that fit it. Everything comes from the server's match state. */
export function MatchActionBar({ matchId, state, canPlay, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<"leave" | "cancel" | null>(null);
  const showInvite = useInviteStore((s) => s.show);

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setConfirming(null);
      onChanged();
    }
  };
  const openChat = () =>
    run(async () => {
      const room = await chatService.openMatchGroupRoom(matchId);
      router.push({ pathname: "/chat/[id]", params: { id: room.id, type: room.type } });
    });
  const request = () =>
    run(async () => {
      const sent = await joinRequestService.createJoinRequest(matchId);
      router.push({ pathname: "/match/request-sent", params: { matchId, requestId: sent.id } });
    });

  const { note, buttons } = describe();
  return (
    <View style={{ gap: 10 }}>
      {error ? <Text accessibilityRole="alert" style={{ color: "#EF4444" }} className="text-sm text-center">{error}</Text> : null}
      {note ? <Text style={{ color: "#A0A5AD" }} className="text-sm text-center leading-5">{note}</Text> : null}
      {buttons}
    </View>
  );

  function row(...items: React.ReactElement[]) {
    return (
      <View className="flex-row" style={{ gap: 10 }}>
        {items.map((item, index) => <View key={index} className="flex-1">{item}</View>)}
      </View>
    );
  }

  function describe(): { note?: string; buttons?: React.ReactNode } {
    if (!state) return { note: "Checking your status for this match..." };
    const chat = <PrimaryButton title="Squad chat" disabled={busy} onPress={openChat} />;
    if (state.matchStatus === "CANCELLED") return { note: "This match was cancelled." };
    if (state.matchStatus === "COMPLETED") {
      return { note: "This match is complete.", buttons: state.isCaptain || state.isParticipant ? chat : undefined };
    }
    if (confirming) {
      const leaving = confirming === "leave";
      if (!leaving && state.bookingId) {
        return {
          note: "Cancel this match? Everyone in it will be told. Do you also want to release the booked slot?",
          buttons: (
            <>
              <PrimaryButton title="Cancel match and release slot" disabled={busy} onPress={() => run(() => matchLifecycleService.cancel(matchId, true))} />
              <PrimaryButton title="Cancel match, keep my booking" variant="outline" disabled={busy} onPress={() => run(() => matchLifecycleService.cancel(matchId))} />
              <PrimaryButton title="Keep match" variant="ghost" size="sm" disabled={busy} onPress={() => setConfirming(null)} />
            </>
          ),
        };
      }
      return {
        note: leaving ? "Leave this match? Your spot opens for someone else." : "Cancel this match? Everyone in it will be told.",
        buttons: row(
          <PrimaryButton title={leaving ? "Stay" : "Keep match"} variant="outline" disabled={busy} onPress={() => setConfirming(null)} />,
          <PrimaryButton
            title={leaving ? "Leave" : "Cancel match"}
            disabled={busy}
            onPress={() => run(() => (leaving ? matchLifecycleService.leave(matchId) : matchLifecycleService.cancel(matchId)))}
          />,
        ),
      };
    }
    if (state.isCaptain) {
      return {
        note: state.started ? "This match has started." : undefined,
        buttons: (
          <>
            {row(chat, <PrimaryButton title="Requests" variant="outline" disabled={busy} onPress={() => router.push({ pathname: "/captain/join-requests", params: { matchId } })} />)}
            {state.started
              ? <PrimaryButton title="Mark as completed" variant="outline" size="sm" disabled={busy} onPress={() => run(() => matchLifecycleService.complete(matchId))} />
              : <PrimaryButton title="Cancel match" variant="ghost" size="sm" disabled={busy} onPress={() => setConfirming("cancel")} />}
          </>
        ),
      };
    }
    if (state.isParticipant) {
      if (state.started) return { note: "You're in this match. It has started.", buttons: chat };
      return {
        note: "You're in this match.",
        buttons: row(chat, <PrimaryButton title="Leave match" variant="outline" disabled={busy} onPress={() => setConfirming("leave")} />),
      };
    }
    if (state.started) return { note: "This match has already started." };
    if (state.invite) {
      const id = state.invite.id;
      return { note: "The captain invited you to this match.", buttons: <PrimaryButton title="Open invite" onPress={() => showInvite(id)} /> };
    }
    if (state.request?.status === "PENDING") {
      return {
        note: state.request.isSpam
          ? "Request sent. You have asked several times, so the captain may not see it."
          : "Request sent. Waiting for the captain to answer.",
      };
    }
    const last = state.request ? LAST_REQUEST[state.request.status] : undefined;
    if (state.openSlots <= 0) return { note: [last, "This match is full."].filter(Boolean).join(" ") };
    if (!canPlay) return { note: "You need a player profile to request a spot." };
    const notes = [
      last,
      state.nextRequestIsSpam ? "You have asked 3 times. The captain may not see another request." : undefined,
      state.invitesBlocked ? "Asking again lets the captain invite you again." : undefined,
    ];
    return {
      note: notes.filter(Boolean).join(" ") || undefined,
      buttons: <PrimaryButton title={busy ? "Sending..." : last ? "Request again" : "Request to join"} disabled={busy} onPress={request} />,
    };
  }
}
