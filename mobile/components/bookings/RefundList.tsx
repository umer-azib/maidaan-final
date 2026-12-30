import React, { useCallback, useState } from "react";
import { Text } from "../theme/Primitives";
import { router, useFocusEffect } from "expo-router";
import { Card, Action, Notice, Busy, styles } from "../venues/VenueUI";
import { bookingService } from "../../services/bookingService";
import { Booking, pkr, pakistanDate } from "../../types/booking";
import { FormInput } from "../ui/FormInput";

/** Admins record refunds that were completed in the payment gateway. */
export function RefundList() {
  const [rows, setRows] = useState<Booking[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<string | null>(null),
    [reload, setReload] = useState(0),
    [selected, setSelected] = useState(""),
    [reference, setReference] = useState(""),
    [busy, setBusy] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setError(null);
      bookingService
        .refunds()
        .then((b) => {
          if (active) setRows(b);
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [reload]),
  );
  async function record(id: string) {
    setBusy(true);
    setError(null);
    try {
      await bookingService.recordRefund(id, reference);
      setSelected("");
      setReference("");
      setReload((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to record refund.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Text style={styles.text}>
        Process each eligible refund in the original gateway dashboard. Record its completed transaction reference below. This action records a completed refund; it does not transfer funds.
      </Text>
      <Action title="Refresh bookings" secondary onPress={() => setReload((n) => n + 1)} />
      <Notice error={error} />
      {loading ? (
        <Busy />
      ) : !error ? (
        rows.length ? (
          rows.map((b) => (
            <Card key={b.id}>
              <Text style={styles.heading}>
                {b.venue_name} · {b.space_name}
              </Text>
              <Text style={styles.text}>{pakistanDate(b.starts_at)}</Text>
              <Text style={styles.text}>
                {b.status.replace(/_/g, " ")} · {b.provider} sandbox
              </Text>
              <Text style={styles.text}>
                Paid upfront: {pkr(b.paid_minor)} · Refund due: {pkr(b.refund_due_minor - b.refunded_minor)}
              </Text>
              <Action
                title="View reservation"
                secondary
                onPress={() => router.push(`/bookings/${b.id}` as any)}
              />
              <Action
                title="Record completed gateway refund"
                disabled={busy}
                onPress={() => {
                  setSelected(b.id);
                  setReference("");
                }}
              />
              {selected === b.id ? (
                <>
                  <FormInput
                    label="Completed gateway refund reference"
                    value={reference}
                    onChangeText={setReference}
                  />
                  <Text style={styles.error}>
                    Only confirm after the gateway shows this refund as
                    completed.
                  </Text>
                  <Action
                    title="Confirm completed refund record"
                    disabled={busy || reference.trim().length < 5}
                    onPress={() => record(b.id)}
                  />
                </>
              ) : null}
            </Card>
          ))
        ) : (
          <Text style={styles.text}>No refunds to process.</Text>
        )
      ) : null}
    </>
  );
}
