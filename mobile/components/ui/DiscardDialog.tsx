import React from "react";
import { Modal, Text, View } from "../theme/Primitives";
import { useUnsavedStore } from "../../store/useUnsavedStore";
import { Action, styles } from "../venues/VenueUI";

/** Shown when someone leaves a form that has unsaved input. */
export function DiscardDialog() {
  const { waiting, answer } = useUnsavedStore();
  return (
    <Modal visible={Boolean(waiting)} transparent animationType="fade" onRequestClose={() => answer(false)}>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20, backgroundColor: "rgba(0,0,0,0.8)" }}>
        <View accessibilityRole="alert" style={[styles.card, { width: "100%", maxWidth: 360, backgroundColor: "#141518" }]}>
          <Text style={styles.heading}>Discard changes?</Text>
          <Text style={styles.text}>What you entered on this page has not been saved.</Text>
          <Action title="Keep editing" onPress={() => answer(false)} />
          <Action title="Discard" danger onPress={() => answer(true)} />
        </View>
      </View>
    </Modal>
  );
}
