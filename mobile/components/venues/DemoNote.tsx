import React from "react";
import { Text } from "../theme/Primitives";

/** Shown on seeded venues and their bookings, so nobody takes the prices for real ones. */
export function DemoNote({ show }: { show?: boolean }) {
  if (!show) return null;
  return (
    <Text style={{ color: "#A0A5AD", fontSize: 11 }}>
      Demo listing. Prices and times are for demonstration.
    </Text>
  );
}
