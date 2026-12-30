import React, { useCallback, useEffect, useRef, useState } from "react";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Pressable, Text, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";
import { COLORS, RADIUS } from "../../constants/theme";
import { useAuthStore } from "../../store/useAuthStore";
import { useUnsavedStore } from "../../store/useUnsavedStore";
import { useVenueStore } from "../../store/useVenueStore";
import { venueService } from "../../services/venueService";
import type { SetupStep, Venue, VenueInput, VenueSetup as Setup } from "../../types/venue";
import { ScheduleEditor } from "./ScheduleEditor";
import { SetupCourts } from "./SetupCourts";
import { SetupDetails } from "./SetupDetails";
import { SetupReview } from "./SetupReview";
import { VenueSwitcher } from "./VenueSwitcher";
import { Action, Busy, Notice, Page, styles } from "./VenueUI";

const STEPS: { id: SetupStep; title: string }[] = [
  { id: "DETAILS", title: "Details" },
  { id: "COURTS", title: "Courts" },
  { id: "HOURS", title: "Opening hours" },
  { id: "REVIEW", title: "Review and submit" },
];
const blank: VenueInput = {
  name: "", location: "", contactNumber: "", description: "", latitude: null, longitude: null, photoUrls: [], cityId: "lahore", areaId: "", subAreaId: "",
};

/** Sets a venue up in four steps. Each step saves a draft, so the owner can continue later. */
export default function VenueSetup() {
  const allowed = useAuthStore((state) => state.roles.includes("HUB_OWNER"));
  const params = useLocalSearchParams<{ add?: string; step?: string; venueId?: string }>();
  const adding = params.add === "1";
  const [venue, setVenue] = useState<Venue | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [step, setStep] = useState<SetupStep>("DETAILS");
  const [error, setError] = useState<string | null>(null);
  const [scroll, setScroll] = useState(0);
  const latest = useRef(0);

  // A notification can open another venue than the one that was selected last.
  useEffect(() => {
    const userId = useAuthStore.getState().currentUser?.id;
    if (params.venueId && userId) useVenueStore.getState().select(userId, params.venueId);
  }, [params.venueId]);
  useEffect(() => {
    if (STEPS.some((item) => item.id === params.step)) setStep(params.step as SetupStep);
  }, [params.step]);

  const load = useCallback(async () => {
    const order = ++latest.current;
    setError(null);
    try {
      const [nextVenue, nextSetup] = await Promise.all([venueService.own(), venueService.setup()]);
      if (order !== latest.current) return;
      setVenue(nextVenue);
      setSetup(nextSetup);
    } catch (e) {
      if (order === latest.current) setError((e as Error).message);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (allowed && !adding) void load();
    }, [allowed, adding, load]),
  );

  const go = (next: SetupStep) => {
    setStep(next);
    setScroll((n) => n + 1);
  };
  async function saveDetails(input: VenueInput) {
    if (adding) {
      const created = await venueService.addVenue(input);
      const userId = useAuthStore.getState().currentUser?.id;
      if (userId) useVenueStore.getState().select(userId, created.id);
      router.replace({ pathname: "/hub/profile", params: { step: "COURTS" } });
      return;
    }
    const wasLive = venue?.isVerified;
    setVenue(await venueService.saveVenue(input));
    await Promise.all([load(), useAuthStore.getState().loadProfile()]);
    // A live venue that now needs approval again goes straight to the last step.
    const current = await venueService.setup();
    go(wasLive ? (current.status === "APPROVED" ? "DETAILS" : "REVIEW") : "COURTS");
  }

  if (!allowed)
    return (
      <Page title="Venue setup">
        <Text style={styles.text}>A hub owner account is required.</Text>
      </Page>
    );
  const shown = adding ? "DETAILS" : step;
  return (
    <Page title={adding ? "Add a venue" : "Venue setup"} scrollSignal={scroll}>
      {adding ? null : (
        <VenueSwitcher
          onChange={() => {
            setVenue(null);
            setSetup(null);
            void load();
          }}
        />
      )}
      <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {STEPS.map(({ id, title }, index) => {
          const active = id === shown;
          const done = Boolean(setup) && (id === "REVIEW" ? setup!.status === "APPROVED" && !setup!.needsApproval : !setup!.missing.some((item) => item.step === id));
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active, disabled: adding && !active }}
              accessibilityLabel={`Step ${index + 1}, ${title}${done ? ", complete" : ""}`}
              disabled={adding && !active}
              onPress={() => useUnsavedStore.getState().ask(() => go(id))}
              style={{ flexGrow: 1, flexBasis: 130, minHeight: 46, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: RADIUS.md, borderWidth: 1, borderColor: active ? COLORS.brandPrimary : COLORS.border, backgroundColor: COLORS.surfaceElevated, opacity: adding && !active ? 0.5 : 1 }}
            >
              {done ? (
                <Ionicons name="checkmark-circle" size={18} color="#22C55E" />
              ) : (
                <Text style={{ color: active ? COLORS.brandPrimary : COLORS.textSecondary, fontSize: 13, fontWeight: "800" }}>{index + 1}</Text>
              )}
              <Text style={{ flex: 1, color: active ? COLORS.textPrimary : COLORS.textSecondary, fontSize: 12, fontWeight: "700" }}>{title}</Text>
            </Pressable>
          );
        })}
      </View>
      <Notice error={error} />
      {error ? <Action title="Try again" secondary onPress={() => void load()} /> : null}
      {adding ? (
        <SetupDetails key="new" initial={blank} isLive={false} onSave={saveDetails} />
      ) : !venue || !setup ? (
        error ? null : <Busy />
      ) : shown === "DETAILS" ? (
        <SetupDetails key={venue.id} initial={venue} isLive={venue.isVerified} onSave={saveDetails} />
      ) : shown === "COURTS" ? (
        <SetupCourts key={venue.id} venue={venue} onChanged={load} onNext={() => go("HOURS")} />
      ) : shown === "HOURS" ? (
        <>
          <ScheduleEditor key={venue.id + venue.spaces.map((space) => space.id).join()} onSaved={() => void load()} />
          <Action title="Continue to review" secondary onPress={() => useUnsavedStore.getState().ask(() => go("REVIEW"))} />
        </>
      ) : (
        <SetupReview key={venue.id} venue={venue} setup={setup} onGo={go} onSubmitted={load} />
      )}
    </Page>
  );
}
