import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";
import { COLORS } from "../../constants/theme";
import { dayLabel, monthLabel, monthWeeks, moveMonth } from "../../utils/venueCalendar";
import { styles } from "./VenueUI";

interface Props {
  /** YYYY-MM-DD, or null while no day is chosen. */
  value: string | null;
  today: string;
  firstDate?: string;
  lastDate: string;
  onChange: (date: string) => void;
}

/** One month at a time. Days before `firstDate` and after `lastDate` cannot be chosen. */
export function MonthPicker({ value: chosen, today, firstDate = today, lastDate, onChange }: Props) {
  const [month, setMonth] = useState((chosen ?? today).slice(0, 7));
  return (
    <View style={{ gap: 8, width: "100%", maxWidth: 380 }}>
      <View style={ui.monthRow}>
        <MonthButton label="Previous month" icon="chevron-back" disabled={month <= firstDate.slice(0, 7)} onPress={() => setMonth((m) => moveMonth(m, -1))} />
        <Text style={styles.heading}>{monthLabel(month)}</Text>
        <MonthButton label="Next month" icon="chevron-forward" disabled={month >= lastDate.slice(0, 7)} onPress={() => setMonth((m) => moveMonth(m, 1))} />
      </View>
      <View style={{ gap: 4 }}>
        <View style={ui.week}>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((name) => (
            <Text key={name} style={ui.weekday}>{name}</Text>
          ))}
        </View>
        {monthWeeks(month).map((week, index) => (
          <View key={index} style={ui.week}>
            {week.map((value, cell) => {
              if (!value) return <View key={cell} style={ui.day} />;
              const outside = value < firstDate || value > lastDate;
              const selected = value === chosen;
              return (
                <Pressable
                  key={cell}
                  disabled={outside}
                  onPress={() => onChange(value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: outside }}
                  accessibilityLabel={`${dayLabel(value)}${value === today ? ", today" : ""}`}
                  style={[ui.day, value === today && ui.today, selected && ui.selectedDay]}
                >
                  <Text style={{ color: selected ? COLORS.textInverse : outside ? COLORS.textMuted : COLORS.textPrimary, fontSize: 14, fontWeight: "700" }}>
                    {Number(value.slice(8))}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

function MonthButton({ label, icon, disabled, onPress }: { label: string; icon: "chevron-back" | "chevron-forward"; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={[ui.monthButton, disabled && { opacity: 0.35 }]}>
      <Ionicons name={icon} size={18} color="#FFFFFF" />
    </Pressable>
  );
}

const ui = StyleSheet.create({
  monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  monthButton: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.border },
  week: { flexDirection: "row", gap: 4 },
  weekday: { flex: 1, textAlign: "center", color: COLORS.textSecondary, fontSize: 11, fontWeight: "700" },
  day: { flex: 1, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  today: { borderWidth: 1, borderColor: COLORS.brandPrimary },
  selectedDay: { backgroundColor: COLORS.brandPrimary },
});
