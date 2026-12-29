import { formatMatchWhen } from "../../utils/matchSchedule";
import React from "react";
import { Text, View } from "../theme/Primitives";
import { MaterialCommunityIcons } from "../theme/Icons";
import { ArenaBadge, type BadgeVariant } from "../ui/ArenaBadge";
import { PrimaryButton } from "../ui/PrimaryButton";
import type { MatchSlotItem } from "../../constants/matches";
import type { CaptainJoinRequest } from "../../services/joinRequestService";
import { requestAction } from "../../utils/requestFilters";
import { placeLabel } from "../../utils/areaLabel";

const STATUS: Record<CaptainJoinRequest["status"], { label: string; variant: BadgeVariant }> = {
  PENDING: { label: "Pending", variant: "warm" },
  INVITED: { label: "Invited", variant: "accent" },
  ACCEPTED: { label: "Joined", variant: "olive" },
  LEFT: { label: "Left", variant: "stone" },
  REJECTED: { label: "Rejected", variant: "stone" },
  DECLINED: { label: "Declined invite", variant: "stone" },
  EXPIRED: { label: "Expired", variant: "stone" },
};
const SPORT_ICONS = { football: "soccer", cricket: "cricket", padel: "tennis", badminton: "badminton" } as const;

interface Props {
  request: CaptainJoinRequest;
  match?: MatchSlotItem;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
}

export function CaptainRequestRow({ request, match, busy, onApprove, onReject }: Props) {
  const status = STATUS[request.status];
  const action = requestAction(request, match);
  const details = [
    placeLabel(request.primaryLocation),
    new Date(request.createdAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
    request.attempt > 1 ? `request ${request.attempt}` : null,
  ].filter(Boolean);
  return (
    <View className="bg-[#141518]/25 rounded-2xl border border-white/[0.08] p-4 mb-3">
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-2">
          <Text numberOfLines={1} style={{ color: "#FFFFFF" }} className="text-base font-bold">{request.playerName}</Text>
          <Text style={{ color: "#A0A5AD" }} className="text-xs mt-1">{details.join(" · ")}</Text>
        </View>
        <ArenaBadge label={status.label} variant={status.variant} />
      </View>

      {match ? (
        <View className="flex-row items-center mt-3">
          <MaterialCommunityIcons name={SPORT_ICONS[match.sport]} size={16} color="#E85D26" />
          <Text style={{ color: "#FFFFFF" }} className="text-sm font-semibold ml-2">
            {match.sportLabel}: <Text className="capitalize">{request.skillLevel ?? "level not set"}</Text>
          </Text>
        </View>
      ) : null}
      {match ? (
        <Text style={{ color: "#A0A5AD" }} className="text-xs mt-1 leading-5">
          {match.title}, {formatMatchWhen(match.date, match.time)}. {match.slotsOpen} of {match.totalSlots} spots open.
        </Text>
      ) : null}
      {request.message ? <Text style={{ color: "#FFFFFF" }} className="text-sm mt-2 leading-5">“{request.message}”</Text> : null}

      {"blocked" in action ? (
        <Text style={{ color: "#A0A5AD" }} className="text-sm mt-3 leading-5">{action.blocked}</Text>
      ) : null}
      {request.status === "PENDING" || !("blocked" in action) ? (
        <View className="flex-row mt-3" style={{ gap: 10 }}>
          {request.status === "PENDING" ? (
            <View className="flex-1"><PrimaryButton title="Reject" variant="outline" size="sm" disabled={busy} onPress={onReject} /></View>
          ) : null}
          {"blocked" in action ? null : (
            <View className="flex-1"><PrimaryButton title={busy ? "Please wait..." : action.label} size="sm" disabled={busy} onPress={onApprove} /></View>
          )}
        </View>
      ) : null}
    </View>
  );
}
