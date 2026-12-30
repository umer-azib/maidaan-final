import React from "react";
import { router } from "expo-router";
import { Text, View } from "../theme/Primitives";
import { ArenaBadge } from "../ui/ArenaBadge";
import { Action, Card, styles } from "../venues/VenueUI";
import { SUPPORT_STATUSES, SUPPORT_TYPES, type SupportListItem, type SupportStatus } from "../../services/supportService";
import { roleNames } from "../../utils/drawerLinks";
import { dateAndTime } from "../../utils/pakistanTime";

export const StatusBadge = ({ status }: { status: SupportStatus }) => (
  <ArenaBadge label={SUPPORT_STATUSES[status]} variant={status === "RESOLVED" ? "olive" : status === "NEW" ? "rust" : "stone"} />
);

export function QueryCard({ query }: { query: SupportListItem }) {
  return (
    <Card>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
        <Text style={[styles.heading, { flex: 1, textTransform: "none" }]}>{query.subject}</Text>
        <StatusBadge status={query.status} />
      </View>
      {query.senderName ? <Text style={styles.text}>{query.senderName} · {roleNames(query.roles)}</Text> : null}
      <Text style={styles.text}>
        {[SUPPORT_TYPES[query.type], dateAndTime(query.createdAt), query.replyCount ? `${query.replyCount} ${query.replyCount === 1 ? "reply" : "replies"}` : "No reply yet"].join(" · ")}
      </Text>
      <Action title="Open query" secondary onPress={() => router.push(`/support/${query.id}`)} />
    </Card>
  );
}
