import React from "react";
import { Text, View } from "../theme/Primitives";
import { badgeLabel } from "../../utils/notificationRoute";

/** A small round number. Nothing is shown when there is nothing unread. */
export function UnreadBadge({ count, corner = false }: { count: number; corner?: boolean }) {
  const label = badgeLabel(count);
  if (!label) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: "#E85D26",
        alignItems: "center", justifyContent: "center",
        ...(corner ? { position: "absolute", top: -6, right: -6 } : {}),
      }}
    >
      <Text style={{ color: "#0C0D0E", fontSize: 11, fontWeight: "800", lineHeight: 14 }}>{label}</Text>
    </View>
  );
}
