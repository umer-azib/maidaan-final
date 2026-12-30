import React, { useCallback, useMemo, useState } from "react";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Pressable, Text, View } from "../../components/theme/Primitives";
import { ArenaBadge } from "../../components/ui/ArenaBadge";
import { Action, Busy, Card, Notice, Page, styles } from "../../components/venues/VenueUI";
import { joinRequestService, type JoinRequest } from "../../services/joinRequestService";
import { matchLifecycleService, type MatchInvite, type MyMatch } from "../../services/matchLifecycleService";
import { useAuthStore } from "../../store/useAuthStore";
import { useInviteStore } from "../../store/useInviteStore";
import { formatMatchWhen } from "../../utils/matchSchedule";
import { sortMyMatches, type MyMatchRow, type MyMatchTab } from "../../utils/myMatches";
import { useMatchEvents } from "../../utils/useMatchEvents";

const TABS: { id: MyMatchTab; title: string; empty: string }[] = [
  { id: "upcoming", title: "Upcoming", empty: "No upcoming matches." },
  { id: "requests", title: "Requests and invites", empty: "No requests or invites waiting for an answer." },
  { id: "history", title: "History", empty: "No past matches yet." },
];
const CONFIRM = {
  LEAVE: { question: "Leave this match? Your spot opens for someone else.", keep: "Stay", go: "Leave" },
  CANCEL_REQUEST: { question: "Cancel your request to join this match?", keep: "Keep request", go: "Cancel request" },
};

/** My Matches for everyone, and Matches I Manage (?scope=captain) for captains. */
export default function MyMatches() {
  const { scope } = useLocalSearchParams<{ scope?: string }>();
  const managed = scope === "captain";
  const isPlayer = useAuthStore((state) => state.roles.includes("PLAYER"));
  const [tab, setTab] = useState<MyMatchTab>("upcoming");
  const [data, setData] = useState<{ matches: MyMatch[]; requests: JoinRequest[]; invites: MatchInvite[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const asksToJoin = isPlayer && !managed;
      const [matches, requests, active] = await Promise.all([
        matchLifecycleService.myMatches(),
        asksToJoin ? joinRequestService.getMyJoinRequests() : [],
        asksToJoin ? matchLifecycleService.activeInvites() : null,
      ]);
      setData({ matches: managed ? matches.filter((match) => match.isCaptain) : matches, requests, invites: active?.invites ?? [] });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [isPlayer, managed]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useMatchEvents(() => void load());

  const tabs = useMemo(() => data && sortMyMatches(data, Date.now()), [data]);
  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    let problem: string | null = null;
    try {
      await action();
    } catch (e) {
      problem = (e as Error).message;
    }
    await load();
    if (problem) setError(problem);
    setConfirming(null);
    setBusy(false);
  };
  const answer = (send: () => Promise<unknown>) =>
    run(async () => {
      await send();
      // The invite pop-up reads the same list.
      await useInviteStore.getState().load();
    });

  const actions = (row: MyMatchRow) => {
    const view = <Action title="View match" secondary onPress={() => router.push(`/match/${row.matchId}`)} />;
    if (row.action === "ANSWER_INVITE")
      return (
        <>
          <Action title="Join" disabled={busy} onPress={() => void answer(() => matchLifecycleService.joinInvite(row.actionId!))} />
          <Action title="Decline" secondary disabled={busy} onPress={() => void answer(() => matchLifecycleService.declineInvite(row.actionId!, false))} />
          {view}
        </>
      );
    if (row.action === "SEE_REQUESTS")
      return (
        <>
          <Action title="Join requests" onPress={() => router.push(`/captain/join-requests?matchId=${row.matchId}`)} />
          {view}
        </>
      );
    if (row.action === "LEAVE" || row.action === "CANCEL_REQUEST") {
      const { question, keep, go } = CONFIRM[row.action];
      if (confirming !== row.matchId)
        return (
          <>
            {view}
            <Action title={go} danger disabled={busy} onPress={() => setConfirming(row.matchId)} />
          </>
        );
      const send = () => (row.action === "LEAVE" ? matchLifecycleService.leave(row.matchId) : joinRequestService.cancelJoinRequest(row.actionId!));
      return (
        <>
          <Text accessibilityRole="alert" style={[styles.text, { width: "100%" }]}>{question}</Text>
          <Action title={keep} secondary disabled={busy} onPress={() => setConfirming(null)} />
          <Action title={go} danger disabled={busy} onPress={() => void run(send)} />
        </>
      );
    }
    return view;
  };

  // A captain's own matches have no requests or invites to answer as a player.
  const shownTabs = managed ? TABS.filter(({ id }) => id !== "requests") : TABS;
  return (
    <Page title={managed ? "Matches I manage" : "My matches"} artwork="venues">
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 6 }}>
        {shownTabs.map(({ id, title }) => (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: id === tab }}
            onPress={() => {
              setTab(id);
              setConfirming(null);
            }}
            style={[styles.button, id !== tab && styles.secondary, { flex: id === "requests" ? 1.3 : 1, minHeight: 48, paddingHorizontal: 4, paddingVertical: 6 }]}
          >
            <Text style={[styles.buttonText, { fontSize: 11, letterSpacing: 0 }]}>
              {title}{tabs && id === "requests" && tabs.requests.length ? ` (${tabs.requests.length})` : ""}
            </Text>
          </Pressable>
        ))}
      </View>
      <Notice error={error} />
      {error ? <Action title="Try again" secondary onPress={() => void load()} /> : null}
      {!tabs && !error ? <Busy /> : null}
      {tabs && !tabs[tab].length ? <Text style={styles.text}>{TABS.find(({ id }) => id === tab)!.empty}</Text> : null}
      {tabs?.[tab].map((row) => (
        <Card key={row.matchId}>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
            <Text style={[styles.heading, { flex: 1 }]}>{row.title}</Text>
            <ArenaBadge label={row.status} variant={row.action ? "olive" : "stone"} />
          </View>
          <Text style={styles.text}>{[formatMatchWhen(row.date, row.startTime), row.venueName].filter(Boolean).join(" · ")}</Text>
          {row.isCaptain && !managed ? <Text style={styles.text}>You are the captain.</Text> : null}
          <View style={styles.row}>{actions(row)}</View>
        </Card>
      ))}
    </Page>
  );
}
