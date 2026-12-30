import React from "react";
import { Pressable, StyleSheet, Text, View } from "../theme/Primitives";
import { COLORS } from "../../constants/theme";
import { formatMatchTime } from "../../utils/matchSchedule";

interface Props {
  /** 24-hour "HH:mm". */
  value: string;
  onChange: (time: string) => void;
}
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = ["00", "15", "30", "45"];

/** Tap an hour, the minutes and AM or PM. */
export function TimePicker({ value, onChange }: Props) {
  const [hour24, minute] = value.split(":");
  const isPm = Number(hour24) >= 12;
  const hour = Number(hour24) % 12;
  const set = (nextHour: number, nextMinute: string, pm: boolean) =>
    onChange(`${String((nextHour % 12) + (pm ? 12 : 0)).padStart(2, "0")}:${nextMinute}`);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: COLORS.textPrimary, fontSize: 14, fontWeight: "700" }}>{formatMatchTime(value)}</Text>
      {[HOURS.slice(0, 6), HOURS.slice(6)].map((row) => (
        <View key={row[0]} style={ui.row}>
          {row.map((h) => (
            <Box key={h} text={String(h)} label={`Hour ${h}`} selected={h % 12 === hour} onPress={() => set(h, minute, isPm)} />
          ))}
        </View>
      ))}
      <View style={ui.row}>
        {MINUTES.map((m) => (
          <Box key={m} text={`:${m}`} label={`${m} minutes`} selected={m === minute} onPress={() => set(hour, m, isPm)} />
        ))}
      </View>
      <View style={ui.row}>
        {["AM", "PM"].map((half) => (
          <Box key={half} text={half} label={half} selected={(half === "PM") === isPm} onPress={() => set(hour, minute, half === "PM")} />
        ))}
      </View>
    </View>
  );
}

function Box({ text, label, selected, onPress }: { text: string; label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={[ui.box, selected && { backgroundColor: COLORS.brandPrimary, borderColor: COLORS.brandPrimary }]}
    >
      <Text style={{ color: selected ? COLORS.textInverse : COLORS.textPrimary, fontSize: 14, fontWeight: "700" }}>{text}</Text>
    </Pressable>
  );
}

const ui = StyleSheet.create({
  row: { flexDirection: "row", gap: 6 },
  box: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.border },
});
