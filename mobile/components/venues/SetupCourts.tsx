import React, { useState } from "react";
import { Text, View } from "../theme/Primitives";
import { FormInput } from "../ui/FormInput";
import { venueService } from "../../services/venueService";
import { useUnsavedForm } from "../../store/useUnsavedStore";
import { FORMATS, SPORTS, type PlayingSpace, type SpaceInput, type Venue } from "../../types/venue";
import { rupees } from "../../utils/venueCalendar";
import { ApprovalBadge } from "./ApprovalBadge";
import { Action, Card, Choices, Gallery, Notice, PhotoEditor, styles } from "./VenueUI";

const blank: SpaceInput = {
  name: "", sport: "cricket", status: "AVAILABLE", areaName: "", playFormat: "", surface: "", isIndoor: false, playerCapacity: null, photoUrls: [], price: null,
};
interface Form {
  id?: string;
  /** The court as it was opened, to see what changed. */
  before: SpaceInput;
  space: SpaceInput;
  price: string;
  capacity: string;
}
const open = (space: SpaceInput, id?: string): Form => ({
  id, before: space, space, price: space.price == null ? "" : String(space.price), capacity: space.playerCapacity == null ? "" : String(space.playerCapacity),
});

/** Step 2: courts with a name, sport, hourly price and photos. */
export function SetupCourts({ venue, onChanged, onNext }: { venue: Venue; onChanged: () => Promise<void>; onNext: () => void }) {
  const [form, setForm] = useState<Form | null>(null);
  const [more, setMore] = useState(false);
  const [removing, setRemoving] = useState<PlayingSpace | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [warning, setWarning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnsavedForm(Boolean(form) && JSON.stringify(open(form!.before, form!.id)) !== JSON.stringify(form));

  const editing = venue.spaces.find((space) => space.id === form?.id);
  const change = (update: Partial<SpaceInput>) => {
    setForm((current) => current && { ...current, space: { ...current.space, ...update } });
    setWarning(false);
  };
  const start = (next: Form) => {
    setForm(next);
    setMore(false);
    setWarning(false);
    setRemoving(null);
    setError(null);
  };
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
      setForm(null);
      setRemoving(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setWarning(false);
    }
  }
  function save() {
    if (!form) return;
    if (editing?.approvalStatus === "APPROVED" && editing.sport !== form.space.sport && !warning) {
      setWarning(true);
      return;
    }
    void run(() =>
      venueService.saveSpace(
        { ...form.space, price: form.price.trim() ? Number(form.price) : null, playerCapacity: form.capacity.trim() ? Number(form.capacity) : null },
        form.id,
      ),
    );
  }

  if (form) {
    const { space } = form;
    return (
      <Card heading={form.id ? "Edit court" : "New court"}>
        <FormInput label="Court name" placeholder="Padel Court 1" autoCapitalize="words" value={space.name} onChangeText={(name) => change({ name })} />
        <Choices label="Sport" options={SPORTS} value={space.sport} onChange={(sport) => change({ sport: sport as SpaceInput["sport"], playFormat: "" })} />
        <FormInput label="Price per hour (PKR)" keyboardType="decimal-pad" placeholder="3000" value={form.price} onChangeText={(price) => setForm({ ...form, price })} />
        <Text style={styles.label}>Photos</Text>
        <Text style={styles.text}>At least one court of each sport needs a photo.</Text>
        <PhotoEditor name="court" urls={space.photoUrls} onChange={(photoUrls) => change({ photoUrls })} onBusyChange={setUploading} />
        <Action title={more ? "Hide extra details" : "Add extra details"} secondary onPress={() => setMore((shown) => !shown)} />
        {more ? (
          <>
            <FormInput label="Ground or hall (optional)" placeholder="Hall 1" value={space.areaName} onChangeText={(areaName) => change({ areaName })} />
            <Choices label="Playing format" options={FORMATS[space.sport]} value={space.playFormat} onChange={(playFormat) => change({ playFormat })} />
            <FormInput label="Surface (optional)" placeholder="Artificial turf" value={space.surface} onChangeText={(surface) => change({ surface })} />
            <FormInput label="Player capacity (optional)" keyboardType="number-pad" value={form.capacity} onChangeText={(capacity) => setForm({ ...form, capacity })} />
            <Choices label="Setting" options={["Indoor", "Outdoor"]} value={space.isIndoor ? "Indoor" : "Outdoor"} onChange={(v) => change({ isIndoor: v === "Indoor" })} />
            <Choices label="Availability" options={["AVAILABLE", "LIMITED", "UNAVAILABLE"]} value={space.status} onChange={(status) => change({ status: status as SpaceInput["status"] })} />
            <Text style={styles.text}>Players cannot see or book an unavailable court.</Text>
          </>
        ) : null}
        <Notice error={error} />
        {warning ? (
          <Text accessibilityRole="alert" style={styles.error}>
            Changing the sport hides this court from players until an admin approves it again. Save again to confirm.
          </Text>
        ) : null}
        <Action title={busy ? "Saving…" : warning ? "Save and hide the court" : "Save court"} disabled={busy || uploading || !space.name.trim()} onPress={save} />
        <Action title="Cancel" secondary disabled={busy || uploading} onPress={() => setForm(null)} />
      </Card>
    );
  }
  return (
    <>
      <Notice error={error} />
      {venue.spaces.length ? null : (
        <Card heading="Courts">
          <Text style={styles.text}>Add at least one court with a name, sport and hourly price.</Text>
        </Card>
      )}
      {venue.spaces.map((space) => (
        <Card key={space.id}>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
            <Text style={[styles.heading, { flex: 1 }]}>{space.areaName ? `${space.areaName} · ` : ""}{space.name}</Text>
            <ApprovalBadge status={space.approvalStatus} />
          </View>
          <Text style={styles.text}>
            {space.sport} · {space.price == null ? "No price yet" : `${rupees(space.price)} an hour`}
            {space.status === "AVAILABLE" ? "" : ` · ${space.status.toLowerCase()}`}
          </Text>
          {space.approvalNote ? <Text style={styles.error}>Admin: {space.approvalNote}</Text> : null}
          <Gallery urls={space.photoUrls} />
          {removing?.id === space.id ? (
            <>
              <Text style={styles.error}>Remove {space.name}? This cannot be undone.</Text>
              <Action title="Remove court" danger disabled={busy} onPress={() => void run(() => venueService.deleteSpace(space.id))} />
              <Action title="Keep it" secondary disabled={busy} onPress={() => setRemoving(null)} />
            </>
          ) : (
            <View style={styles.row}>
              <Action title={`Edit ${space.name}`} secondary disabled={busy} onPress={() => start(open(toInput(space), space.id))} />
              <Action title={`Remove ${space.name}`} danger disabled={busy} onPress={() => setRemoving(space)} />
            </View>
          )}
        </Card>
      ))}
      <Action title="Add a court" secondary={venue.spaces.length > 0} onPress={() => start(open(blank))} />
      {venue.isVerified && venue.spaces.length ? (
        <Text style={styles.text}>A new court needs its own approval. The rest of the venue stays open.</Text>
      ) : null}
      {venue.spaces.length ? <Action title="Continue to opening hours" onPress={onNext} /> : null}
    </>
  );
}

function toInput({ id: _id, approvalStatus: _status, approvalNote: _note, ...input }: PlayingSpace): SpaceInput {
  return input;
}
