import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";
import { COLORS, RADIUS } from "../../constants/theme";
import { useCities } from "../../services/locationService";
import { areaTitle, searchAreas, toggleArea } from "../../utils/areas";
import { SearchBar } from "../ui/SearchBar";
import { Action, Notice, styles } from "../venues/VenueUI";

interface Props {
  cityId?: string;
  /** Ids of main areas ("All of DHA") and sub-areas. */
  value: string[];
  onChange: (ids: string[]) => void;
  /** Only one choice, for forms. */
  single?: boolean;
  label?: string;
  /** For a pop-up that only holds this picker: the list is always open, and Done calls this. */
  onDone?: () => void;
}

/** A dropdown of main areas. Tapping one that has sub-areas opens them. */
export function AreaPicker({ cityId = "lahore", value, onChange, single = false, label = "Area", onDone }: Props) {
  const { cities, error, retry } = useCities();
  const areas = useMemo(() => cities.find((city) => city.id === cityId)?.areas ?? [], [cities, cityId]);
  const [open, setOpen] = useState(Boolean(onDone));
  const [search, setSearch] = useState("");
  const [opened, setOpened] = useState<string | null>(null);
  const found = useMemo(() => searchAreas(areas, search), [areas, search]);

  const summary = !value.length
    ? single ? "Choose an area" : "All areas"
    : value.length === 1 ? areaTitle(areas, value[0]) : `${value.length} areas selected`;

  const choose = (areaId: string, id: string) => {
    if (single) {
      onChange([id]);
      setOpen(false);
      setSearch("");
    } else onChange(toggleArea(value, areas.find((area) => area.id === areaId)!, id));
  };

  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{label}</Text>
      {onDone ? null : <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${summary}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((shown) => !shown)}
        style={ui.field}
      >
        <Ionicons name="location-outline" size={18} color={COLORS.brandPrimary} />
        <Text numberOfLines={1} style={[ui.name, !value.length && { color: COLORS.textSecondary }]}>{summary}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={COLORS.textSecondary} />
      </Pressable>}
      {open ? (
        <View style={ui.panel}>
          <SearchBar value={search} onChange={setSearch} label="Search areas" placeholder="DHA Phase 5, Gulberg…" />
          <View style={ui.countRow}>
            <Text style={[styles.text, { flex: 1 }]}>{value.length ? `${value.length} selected` : "Nothing selected"}</Text>
            {value.length ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear areas" onPress={() => onChange([])} style={ui.link}>
                <Text style={ui.linkText}>Clear</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Close area list" onPress={onDone ?? (() => setOpen(false))} style={ui.link}>
              <Text style={ui.linkText}>Done</Text>
            </Pressable>
          </View>
          <Notice error={error} />
          {error ? <Action title="Reload areas" secondary onPress={retry} /> : null}
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 300 }}>
            {found.map(({ area, subAreas }) => {
              if (!area.subAreas.length)
                return <Row key={area.id} title={area.name} checked={value.includes(area.id)} onPress={() => choose(area.id, area.id)} />;
              // A search that found single phases shows them straight away.
              const expanded = opened === area.id || (Boolean(search.trim()) && subAreas.length < area.subAreas.length);
              const inside = area.subAreas.filter((sub) => value.includes(sub.id)).length;
              return (
                <View key={area.id}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${area.name}, ${area.subAreas.length} sub-areas`}
                    accessibilityState={{ expanded }}
                    onPress={() => setOpened(opened === area.id ? null : area.id)}
                    style={ui.row}
                  >
                    <Text style={ui.name}>{area.name}</Text>
                    <Text style={{ color: COLORS.brandPrimary, fontSize: 12, fontWeight: "700" }}>
                      {value.includes(area.id) ? "All" : inside || ""}
                    </Text>
                    <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={16} color={COLORS.textSecondary} />
                  </Pressable>
                  {expanded ? (
                    <View style={ui.inside}>
                      <Row
                        title={single ? `${area.name}, not sure which part` : `All of ${area.name}`}
                        checked={value.includes(area.id)}
                        onPress={() => choose(area.id, area.id)}
                      />
                      {subAreas.map((sub) => (
                        <Row key={sub.id} title={sub.name} checked={value.includes(sub.id)} onPress={() => choose(area.id, sub.id)} />
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
            {areas.length && !found.length ? <Text style={[styles.text, { padding: 12 }]}>No area has this name. Check the spelling.</Text> : null}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

function Row({ title, checked, onPress }: { title: string; checked: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={title} onPress={onPress} style={ui.row}>
      <Ionicons name={checked ? "checkbox" : "square-outline"} size={20} color={checked ? COLORS.brandPrimary : COLORS.textSecondary} />
      <Text style={ui.name}>{title}</Text>
    </Pressable>
  );
}

const ui = StyleSheet.create({
  field: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surfaceElevated },
  panel: { gap: 8, padding: 10, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surfaceElevated },
  countRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  link: { minHeight: 44, paddingHorizontal: 10, justifyContent: "center" },
  linkText: { color: COLORS.brandPrimary, fontSize: 13, fontWeight: "700" },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 6 },
  inside: { marginLeft: 12, borderLeftWidth: 1, borderColor: COLORS.border, paddingLeft: 6 },
  name: { flex: 1, color: COLORS.textPrimary, fontSize: 14, fontWeight: "600" },
});
