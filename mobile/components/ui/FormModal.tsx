import React, { useEffect } from "react";
import { BackHandler, Platform, StyleSheet } from "react-native";
import { KeyboardAvoidingView, ScrollView, View } from "../theme/Primitives";

interface Props {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * A centred pop-up with text fields, placed last inside a full-screen page. Android does not make room for the
 * keyboard in a separate Modal window, so this is drawn on the page itself.
 */
export function FormModal({ visible, onClose, children }: Props) {
  useEffect(() => {
    // Browsers have no such button, and React Native logs an error for it there.
    if (!visible || Platform.OS === "web") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [visible, onClose]);
  if (!visible) return null;
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { zIndex: 50, backgroundColor: "rgba(0,0,0,0.85)" }]}>
      <KeyboardAvoidingView style={{ flex: 1 }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 20 }}
        >
          <View style={{ width: "100%", maxWidth: 384, padding: 24, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#141518" }}>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
