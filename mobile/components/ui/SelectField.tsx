import React, { useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";
import { COLORS, RADIUS } from "../../constants/theme";
import { Action, styles } from "../venues/VenueUI";

interface Props {
  label: string;
  /** Used by screen readers when the label alone is not clear. */
  name?: string;
  value: string;
  options: { value: string; title: string }[];
  onChange: (value: string) => void;
}

/** A field that opens a list to choose one option from. */
export function SelectField({ label, name = label, value, options, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((option) => option.value === value)?.title ?? "Choose";
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}: ${chosen}`}
        onPress={() => setOpen(true)}
        style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surfaceElevated }}
      >
        <Text style={{ flex: 1, color: COLORS.textPrimary, fontSize: 13, fontWeight: "700" }}>{chosen}</Text>
        <Ionicons name="chevron-down" size={16} color={COLORS.textSecondary} />
      </Pressable>
      {open ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20, backgroundColor: "rgba(0,0,0,0.8)" }}>
            <View style={[styles.card, { width: "100%", maxWidth: 340, maxHeight: "80%", backgroundColor: "#141518" }]}>
              <Text style={styles.heading}>{label}</Text>
              <ScrollView style={{ flexShrink: 1 }}>
                {options.map((option) => (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityLabel={`Choose ${option.title}`}
                    accessibilityState={{ selected: option.value === value }}
                    onPress={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 10 }}
                  >
                    <Text style={{ color: option.value === value ? COLORS.brandPrimary : COLORS.textPrimary, fontSize: 14, fontWeight: "700" }}>{option.title}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Action title="Close" secondary onPress={() => setOpen(false)} />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
