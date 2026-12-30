import React, { useState } from "react";
import { router } from "expo-router";
import { Text, View } from "../theme/Primitives";
import { venueService } from "../../services/venueService";
import { APPROVAL_LABELS, type SetupStep, type Venue, type VenueSetup } from "../../types/venue";
import { rupees } from "../../utils/venueCalendar";
import { ApprovalBadge } from "./ApprovalBadge";
import { Action, Card, Notice, styles } from "./VenueUI";

const STATUS_TEXT: Record<VenueSetup["status"], string> = {
  DRAFT: "Players cannot see this venue yet.",
  PENDING: "An admin is checking your venue. You will get a notification with the decision.",
  CHANGES_NEEDED: "Fix what the admin asked for, then submit again.",
  APPROVED: "Players can see and book this venue.",
  REJECTED: "The admin did not approve this venue. You can correct it and submit again.",
};
interface Props {
  venue: Venue;
  setup: VenueSetup;
  onGo: (step: SetupStep) => void;
  onSubmitted: () => Promise<void>;
}

/** Step 4: what is still missing, the approval status and the submit button. */
export function SetupReview({ venue, setup, onGo, onSubmitted }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { missing } = setup;
  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await venueService.submit();
      await onSubmitted();
    } catch (e) {
      setError((e as Error).message);
      await onSubmitted();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Card>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
          <Text style={[styles.heading, { flex: 1 }]}>{venue.name}</Text>
          <ApprovalBadge status={setup.status} />
        </View>
        <Text style={styles.text}>{STATUS_TEXT[setup.status]}</Text>
        {setup.note ? <Text style={styles.error}>Admin: {setup.note}</Text> : null}
        <Text style={styles.text}>{[venue.areaLabel, venue.location].filter(Boolean).join(" · ") || "No address yet"}</Text>
        {setup.courts.map((court) => (
          <View key={court.id} style={styles.slotDivider}>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
              <Text style={[styles.text, { flex: 1 }]}>
                {court.name} · {court.sport}
                {(() => {
                  const price = venue.spaces.find((space) => space.id === court.id)?.price;
                  return price == null ? "" : ` · ${rupees(price)} an hour`;
                })()}
              </Text>
              <ApprovalBadge status={court.status} />
            </View>
            {court.note ? <Text style={styles.error}>Admin: {court.note}</Text> : null}
          </View>
        ))}
      </Card>
      {missing.length ? (
        <Card heading={`${missing.length} ${missing.length === 1 ? "thing" : "things"} missing`}>
          {(["DETAILS", "COURTS", "HOURS"] as const).map((step) => {
            const items = missing.filter((item) => item.step === step);
            if (!items.length) return null;
            const title = { DETAILS: "details", COURTS: "courts", HOURS: "opening hours" }[step];
            return (
              <View key={step} style={{ gap: 6 }}>
                {items.map((item) => <Text key={item.message} style={styles.text}>• {item.message}</Text>)}
                <Action title={`Go to ${title}`} secondary onPress={() => onGo(step)} />
              </View>
            );
          })}
        </Card>
      ) : null}
      <Notice error={error} />
      {setup.needsApproval ? (
        <>
          <Action title={busy ? "Submitting…" : "Submit for approval"} disabled={busy || missing.length > 0} onPress={() => void submit()} />
          <Text style={styles.text}>
            {missing.length
              ? "You can submit once nothing is missing. Everything so far is saved."
              : "The admin receives your details, map pin, courts, prices, photos and opening hours."}
          </Text>
        </>
      ) : (
        <Text style={styles.text}>Status: {APPROVAL_LABELS[setup.status]}. There is nothing to submit right now.</Text>
      )}
      {venue.isVerified ? <Action title="See the page players see" secondary onPress={() => router.push(`/hubs/${venue.id}`)} /> : null}
    </>
  );
}
