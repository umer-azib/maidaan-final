import React from "react";
import { Text, View } from "../theme/Primitives";
import { APPROVAL_LABELS, type ApprovalStatus } from "../../types/venue";

const COLORS_BY_STATUS: Record<ApprovalStatus, string> = {
  DRAFT: "#A0A5AD",
  PENDING: "#EAB308",
  CHANGES_NEEDED: "#F59E0B",
  APPROVED: "#22C55E",
  REJECTED: "#EF4444",
};

export function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  const color = COLORS_BY_STATUS[status];
  return (
    <View style={{ alignSelf: "flex-start", flexShrink: 0, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: `${color}66`, backgroundColor: `${color}1F` }}>
      <Text numberOfLines={1} style={{ color, fontSize: 11, fontWeight: "800" }}>{APPROVAL_LABELS[status]}</Text>
    </View>
  );
}
