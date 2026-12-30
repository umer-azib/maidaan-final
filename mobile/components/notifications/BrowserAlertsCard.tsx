import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "../theme/Primitives";
import { alertStatus, disableAlerts, enableAlerts, type AlertStatus } from "../../utils/browserAlerts";

/** Offers browser alerts. The browser asks for permission only after Enable is tapped. */
export function BrowserAlertsCard() {
  const [status, setStatus] = useState<AlertStatus>("unsupported");
  useEffect(() => {
    void alertStatus().then(setStatus);
  }, []);
  if (status === "unsupported") return null;
  const text = {
    off: "Get browser alerts while Maidaan is open in another tab or window.",
    on: "Browser alerts are on while Maidaan is open.",
    blocked: "Browser alerts are blocked. Allow notifications for this site in your browser settings.",
  }[status];
  return (
    <View
      className="mx-4 mt-3 p-3 rounded-2xl bg-[#141518]/25 border border-white/[0.08] flex-row items-center"
      style={{ gap: 12 }}
    >
      <Text className="text-[#A0A5AD] text-xs flex-1 leading-4">{text}</Text>
      {status === "blocked" ? null : (
        <Pressable
          onPress={() => void (status === "on" ? disableAlerts() : enableAlerts()).then(setStatus)}
          accessibilityRole="button"
          accessibilityLabel={status === "on" ? "Turn off browser alerts" : "Enable browser alerts"}
          className="px-3 py-2 rounded-lg bg-[#1B1D22] border border-white/[0.08]"
        >
          <Text className="text-[#E85D26] text-xs font-bold">{status === "on" ? "Turn off" : "Enable"}</Text>
        </Pressable>
      )}
    </View>
  );
}
