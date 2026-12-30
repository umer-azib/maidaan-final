import React, { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Pressable, Text, View } from "../../components/theme/Primitives";
import { ApprovalBadge } from "../../components/venues/ApprovalBadge";
import { ReviewVenue } from "../../components/venues/ReviewVenue";
import { Action, Busy, Card, Choices, Notice, Page, styles } from "../../components/venues/VenueUI";
import { adminService } from "../../services/adminService";
import { useAuthStore } from "../../store/useAuthStore";
import type { HubVerificationRequest, HubVerificationStatus } from "../../types";
import { APPROVAL_LABELS } from "../../types/venue";
import { fullDate } from "../../utils/pakistanTime";

const FILTERS: HubVerificationStatus[] = ["PENDING", "APPROVED", "CHANGES_NEEDED", "REJECTED"];

/** Venues and courts waiting for approval, and the earlier decisions. */
export default function VenueApprovalScreen() {
  const isAdmin = useAuthStore((state) => state.roles.includes("ADMIN"));
  const [requests, setRequests] = useState<HubVerificationRequest[] | null>(null);
  const [filter, setFilter] = useState<HubVerificationStatus>("PENDING");
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scroll, setScroll] = useState(0);

  const load = useCallback(async () => {
    const result = await adminService.getHubVerifications();
    setError(result.data ? null : result.error || "The requests could not be loaded.");
    if (result.data) setRequests(result.data.requests);
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (isAdmin) void load();
    }, [isAdmin, load]),
  );
  const open = (id: string | null) => {
    setOpenId(id);
    setScroll((n) => n + 1);
  };

  if (!isAdmin)
    return (
      <Page title="Venue approval">
        <Text style={styles.text}>Admin access is required.</Text>
      </Page>
    );
  if (openId)
    return (
      <Page title="Venue approval" scrollSignal={scroll}>
        <Action title="Back to requests" secondary onPress={() => open(null)} />
        <ReviewVenue
          key={openId}
          requestId={openId}
          onDone={() => {
            open(null);
            void load();
          }}
        />
      </Page>
    );
  const shown = requests?.filter((request) => request.status === filter);
  return (
    <Page title="Venue approval" scrollSignal={scroll}>
      <Choices
        label="Requests"
        options={FILTERS.map((status) => `${APPROVAL_LABELS[status]} (${requests?.filter((request) => request.status === status).length ?? 0})`)}
        value={`${APPROVAL_LABELS[filter]} (${shown?.length ?? 0})`}
        onChange={(title) => setFilter(FILTERS.find((status) => title.startsWith(`${APPROVAL_LABELS[status]} (`))!)}
      />
      <Notice error={error} />
      {error ? <Action title="Try again" secondary onPress={() => void load()} /> : null}
      {!requests && !error ? <Busy /> : null}
      {shown && !shown.length ? <Text style={styles.text}>No {APPROVAL_LABELS[filter].toLowerCase()} requests.</Text> : null}
      {shown?.map((request) => (
        <Pressable key={request.id} accessibilityRole="button" accessibilityLabel={`Open request for ${request.hubName}`} onPress={() => open(request.id)}>
          <Card>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
              <Text style={[styles.heading, { flex: 1 }]}>{request.hubName}</Text>
              <ApprovalBadge status={request.status} />
            </View>
            <Text style={styles.text}>{request.location}</Text>
            <Text style={styles.text}>{request.isVerified && request.status === "PENDING" ? "New or changed courts at an approved venue" : request.sports.join(", ")}</Text>
            <Text style={styles.text}>Sent {fullDate(request.submittedAt)}</Text>
            {request.adminNote ? <Text style={styles.text}>Reason: {request.adminNote}</Text> : null}
          </Card>
        </Pressable>
      ))}
    </Page>
  );
}
