import React from "react";
import { Modal, View } from "../theme/Primitives";
import { MonthPicker } from "../venues/MonthPicker";
import { Action, styles } from "../venues/VenueUI";

interface Props {
  value: string | null;
  today: string;
  /** Today, unless earlier days can be chosen too. */
  firstDate?: string;
  lastDate: string;
  onChoose: (date: string) => void;
  onClose: () => void;
}

/** A small calendar in a pop-up. It closes once a day is chosen. */
export function DatePopup({ value, today, firstDate, lastDate, onChoose, onClose }: Props) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16, backgroundColor: "rgba(0,0,0,0.8)" }}>
        <View style={[styles.card, { width: "100%", maxWidth: 340, padding: 14, backgroundColor: "#141518" }]}>
          <MonthPicker
            value={value}
            today={today}
            firstDate={firstDate}
            lastDate={lastDate}
            onChange={(date) => {
              onChoose(date);
              onClose();
            }}
          />
          <Action title="Close" secondary onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
