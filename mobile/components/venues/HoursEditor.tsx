import React from "react";
import { View } from "../theme/Primitives";
import type { OpeningHours } from "../../types/calendar";
import { clockLabel, HOURS_OF_DAY, isNextDay, WEEKDAYS } from "../../utils/venueCalendar";
import { SelectField } from "../ui/SelectField";
import { Action, Choices, styles } from "./VenueUI";

interface Props {
  hours: OpeningHours[];
  /** Used in labels, for example "Padel Court 1". Empty for the venue itself. */
  owner?: string;
  onChange: (hours: OpeningHours[]) => void;
}

/** Open days with opening and closing times. Closing before opening means the next day. */
export function HoursEditor({ hours, owner = "", onChange }: Props) {
  const setDay = (weekday: number, change: Partial<OpeningHours>) =>
    onChange(hours.map((day) => (day.weekday === weekday ? { ...day, ...change } : day)));
  const monday = hours.find((day) => day.weekday === 1);
  const prefix = owner ? `${owner}, ` : "";
  return (
    <View style={{ gap: 12 }}>
      {hours.map((day) => (
        <View key={day.weekday} style={styles.slotDivider}>
          <Choices label={WEEKDAYS[day.weekday]} accessibilityPrefix={`${prefix}${WEEKDAYS[day.weekday]}`} options={["Open", "Closed"]} value={day.isOpen ? "Open" : "Closed"} onChange={(v) => setDay(day.weekday, { isOpen: v === "Open" })} />
          {day.isOpen ? (
            <View style={{ flexDirection: "row", gap: 10 }}>
              <HourField label="Opens" name={`${prefix}${WEEKDAYS[day.weekday]} opens`} value={day.opens} options={HOURS_OF_DAY} onChange={(opens) => setDay(day.weekday, { opens })} />
              <HourField
                label="Closes"
                name={`${prefix}${WEEKDAYS[day.weekday]} closes`}
                value={day.closes}
                nextDayAfter={day.opens}
                options={[...HOURS_OF_DAY.filter((hour) => hour !== "00:00" && hour !== day.opens), "24:00"]}
                onChange={(closes) => setDay(day.weekday, { closes })}
              />
            </View>
          ) : null}
        </View>
      ))}
      {monday ? (
        <Action title="Use Monday's hours every day" secondary onPress={() => onChange(hours.map((day) => ({ ...monday, weekday: day.weekday })))} />
      ) : null}
    </View>
  );
}

function HourField({ label, name, value, options, nextDayAfter, onChange }: {
  label: string; name: string; value: string; options: string[]; nextDayAfter?: string; onChange: (hour: string) => void;
}) {
  const title = (hour: string) => `${clockLabel(hour)}${nextDayAfter && isNextDay(nextDayAfter, hour) ? ", next day" : ""}`;
  return (
    <View style={{ flex: 1 }}>
      <SelectField label={label} name={name} value={value} options={options.map((hour) => ({ value: hour, title: title(hour) }))} onChange={onChange} />
    </View>
  );
}
