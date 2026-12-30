import React, { useEffect, useState } from "react";
import { Redirect, router } from "expo-router";
import { FormInput } from "../../components/ui/FormInput";
import { ArtworkHero } from "../../components/ui/Artwork";
import { LocationFields } from "../../components/locations/LocationFields";
import { Action, Busy, Card, Notice, Page } from "../../components/venues/VenueUI";
import { profileService } from "../../services/profileService";
import { useAuthStore } from "../../store/useAuthStore";
import { useUnsavedForm } from "../../store/useUnsavedStore";

/** Registers an owner's first venue. The setup steps then ask for the pin, courts and hours. */
export default function HubSetupScreen() {
  const { currentUser, hubOwnerProfile, isInitialized, isLoading, setHubOwnerProfile, setOnboardingCompleted, loadProfile, setActiveMode } = useAuthStore();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [place, setPlace] = useState({ areaId: "", subAreaId: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useUnsavedForm(!busy && Boolean(name || address || phone || place.areaId));
  useEffect(() => {
    if (isInitialized && !isLoading && !currentUser) router.replace("/(auth)/login");
  }, [isInitialized, isLoading, currentUser]);

  async function save() {
    const problem =
      name.trim().length < 2 ? "Enter the venue name."
      : !place.areaId ? "Choose the venue's area."
      : address.trim().length < 2 ? "Enter the street address."
      : phone.trim().length < 7 ? "Enter a contact number."
      : null;
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const { profile } = await profileService.saveHubOwnerProfile({
        hubName: name.trim(), location: address.trim(), contactNumber: phone.trim(), cityId: "lahore", ...place, courtsCount: 1, sports: [],
      });
      setHubOwnerProfile(profile);
      setOnboardingCompleted(true);
      await loadProfile();
      await setActiveMode("HUB_OWNER");
      router.replace("/hub/profile");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (!isInitialized || (isLoading && !busy)) return <Page title="Venue setup"><Busy /></Page>;
  // Someone who already has a venue continues in the setup steps.
  if (hubOwnerProfile && !busy) return <Redirect href="/hub/profile" />;
  return (
    <Page title="Venue setup">
      <ArtworkHero kind="form" eyebrow="Your first venue" title="Register your venue." subtitle="Start with the basics. Next you add the map pin, courts, photos and opening hours." />
      <Card heading="Your venue">
        <FormInput label="Venue name" autoCapitalize="words" value={name} onChangeText={setName} />
        <LocationFields {...place} label="Area and sub-area" onChange={setPlace} />
        <FormInput label="Street address" placeholder="Building, road and block" value={address} onChangeText={setAddress} />
        <FormInput label="Contact number" keyboardType="phone-pad" placeholder="+92 300 1234567" value={phone} onChangeText={setPhone} />
      </Card>
      <Notice error={error} />
      <Action title={busy ? "Saving…" : "Save and continue"} disabled={busy} onPress={() => void save()} />
    </Page>
  );
}
