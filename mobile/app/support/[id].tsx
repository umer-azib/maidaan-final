import React, { useCallback, useState } from "react";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { Image, Text, View } from "../../components/theme/Primitives";
import { StatusBadge } from "../../components/support/QueryCard";
import { FormInput } from "../../components/ui/FormInput";
import { Action, Busy, Card, Choices, Notice, Page, styles } from "../../components/venues/VenueUI";
import { SUPPORT_STATUSES, SUPPORT_TYPES, supportService, type SupportDetails, type SupportStatus } from "../../services/supportService";
import { useAuthStore } from "../../store/useAuthStore";
import { roleNames } from "../../utils/drawerLinks";
import { dateAndTime } from "../../utils/pakistanTime";

const STATUSES = Object.entries(SUPPORT_STATUSES) as [SupportStatus, string][];

/** One query. Its sender reads the replies here, and an admin answers it. */
export default function SupportQueryPage() {
  const { id, sent } = useLocalSearchParams<{ id: string; sent?: string }>();
  const isAdmin = useAuthStore((state) => state.roles.includes("ADMIN"));
  const [query, setQuery] = useState<SupportDetails | null>(null);
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setQuery(await supportService.details(id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useFocusEffect(useCallback(() => void load(), [load]));

  async function answer(change: { status?: SupportStatus; reply?: string }) {
    setBusy(true);
    try {
      await supportService.answer(id, change);
      if (change.reply) setReply("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page title="Support query">
      {sent && query ? <Text accessibilityRole="alert" style={[styles.text, { color: "#22C55E" }]}>Sent. We will notify you when an admin replies.</Text> : null}
      <Notice error={error} />
      {error ? <Action title="Reload" secondary onPress={() => void load()} /> : null}
      {!query && !error ? <Busy /> : null}
      {query ? (
        <>
          <Card>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
              <Text style={[styles.heading, { flex: 1, textTransform: "none" }]}>{query.subject}</Text>
              <StatusBadge status={query.status} />
            </View>
            {query.isMine ? null : <Text style={styles.text}>{query.senderName} · {roleNames(query.roles)}</Text>}
            <Text style={styles.text}>{SUPPORT_TYPES[query.type]} · {dateAndTime(query.createdAt)}</Text>
            <Text style={[styles.text, { color: "#FFFFFF" }]}>{query.message}</Text>
            {query.screenshotUrl ? (
              <Image source={{ uri: query.screenshotUrl }} resizeMode="contain" accessibilityLabel="Screenshot sent with this query" style={{ width: "100%", height: 320, borderRadius: 12 }} />
            ) : query.hasScreenshot ? (
              <Text style={styles.text}>The screenshot could not be loaded. Reload the page to try again.</Text>
            ) : null}
          </Card>
          <Text style={styles.heading}>Replies</Text>
          {query.replies.length ? null : <Text style={styles.text}>No reply yet.</Text>}
          {query.replies.map((item) => (
            <Card key={item.id}>
              <Text style={styles.label}>Maidaan support · {dateAndTime(item.createdAt)}</Text>
              <Text style={[styles.text, { color: "#FFFFFF" }]}>{item.body}</Text>
            </Card>
          ))}
          {isAdmin && !query.isMine ? (
            <Card heading="Answer">
              <Choices label="Status" options={STATUSES.map(([, title]) => title)} value={SUPPORT_STATUSES[query.status]}
                onChange={(title) => { if (!busy) void answer({ status: STATUSES.find((item) => item[1] === title)![0] }); }} />
              <FormInput label="Reply" value={reply} onChangeText={(text) => setReply(text.slice(0, 2000))} autoCapitalize="sentences" multiline numberOfLines={4} editable={!busy} />
              <Action title={busy ? "Saving…" : "Send reply"} disabled={busy || !reply.trim()} onPress={() => void answer({ reply: reply.trim() })} />
            </Card>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
