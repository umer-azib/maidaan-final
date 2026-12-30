import React, { useEffect, useMemo, useState } from "react";
import { Text } from "../theme/Primitives";
import { FormInput } from "../ui/FormInput";
import { LocationFields } from "../locations/LocationFields";
import VenueMap from "../locations/VenueMap";
import { useCities } from "../../services/locationService";
import { useUnsavedForm } from "../../store/useUnsavedStore";
import type { VenueInput } from "../../types/venue";
import { areasBox, pinIsOutside } from "../../utils/areas";
import { Action, Card, Notice, PhotoEditor, styles } from "./VenueUI";

interface Props {
  initial: VenueInput;
  /** An approved venue. Changing where or what it is needs approval again. */
  isLive: boolean;
  onSave: (input: VenueInput) => Promise<void>;
}
const pick = ({ name, location, contactNumber, description, latitude, longitude, photoUrls, cityId, areaId, subAreaId }: VenueInput): VenueInput => ({
  name, location, contactNumber, description, latitude, longitude, photoUrls, cityId: cityId || "lahore", areaId: areaId ?? "", subAreaId: subAreaId ?? "",
});

/** Step 1: name, area, address, map pin, contact and description. */
export function SetupDetails({ initial, isLive, onSave }: Props) {
  const saved = useMemo(() => pick(initial), [initial]);
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState(false);
  const { cities } = useCities();
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  useUnsavedForm(dirty);
  useEffect(() => setForm(saved), [saved]);

  const change = (update: Partial<VenueInput>) => {
    setForm((current) => ({ ...current, ...update }));
    setWarning(false);
  };
  const needsApproval =
    isLive && (["name", "location", "areaId", "subAreaId", "latitude", "longitude"] as const).some((key) => form[key] !== saved[key]);
  const points = useMemo(
    () => (form.latitude == null || form.longitude == null ? [] : [{ id: "venue", title: "Your venue", latitude: form.latitude, longitude: form.longitude }]),
    [form.latitude, form.longitude],
  );
  const city = cities[0];
  const box = useMemo(() => areasBox(city?.areas ?? [], [form.subAreaId || form.areaId || ""]), [city, form.areaId, form.subAreaId]);

  async function save() {
    if (needsApproval && !warning) {
      setWarning(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave(form);
      setWarning(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card heading="Details">
        <FormInput label="Venue name" autoCapitalize="words" value={form.name} onChangeText={(name) => change({ name })} />
        <LocationFields areaId={form.areaId ?? ""} subAreaId={form.subAreaId ?? ""} label="Area and sub-area" onChange={change} />
        <FormInput label="Street address" placeholder="Building, road and block" value={form.location} onChangeText={(location) => change({ location })} />
        <FormInput label="Contact number" keyboardType="phone-pad" value={form.contactNumber} onChangeText={(contactNumber) => change({ contactNumber })} />
        <FormInput label="Description" multiline numberOfLines={4} value={form.description} onChangeText={(description) => change({ description })} />
      </Card>
      <Card heading="Map pin">
        <Text style={styles.text}>{points.length ? "Tap the map to move the pin." : "Tap the map to place a pin at your entrance."}</Text>
        {pinIsOutside(city?.areas ?? [], form.subAreaId || form.areaId || "", form.latitude, form.longitude) ? (
          <Text style={styles.error}>This pin is outside the area you chose. Move the pin or change the area.</Text>
        ) : null}
        <VenueMap
          center={city}
          box={box}
          points={points}
          onPick={(latitude, longitude) => change({ latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) })}
        />
      </Card>
      <Card heading="Venue photos (optional)">
        <PhotoEditor name="venue" urls={form.photoUrls} onChange={(photoUrls) => change({ photoUrls })} onBusyChange={setUploading} />
      </Card>
      <Notice error={error} />
      {warning ? (
        <Card heading="This needs approval again">
          <Text style={styles.text}>
            Changing the name, area, address or pin hides this venue from players until an admin approves it again. Bookings that already exist stay valid.
          </Text>
          <Action title="Save and hide the venue" danger disabled={busy} onPress={() => void save()} />
          <Action title="Go back" secondary disabled={busy} onPress={() => setWarning(false)} />
        </Card>
      ) : (
        <Action title={busy ? "Saving…" : isLive ? "Save details" : "Save and continue"} disabled={busy || uploading || !form.name.trim() || (isLive && !dirty)} onPress={() => void save()} />
      )}
    </>
  );
}
