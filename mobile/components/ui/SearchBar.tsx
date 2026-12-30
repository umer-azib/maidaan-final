import React, { useState } from "react";
import { Pressable, TextInput, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";

interface Props {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  label: string;
}

/** A search field with a button that empties it. */
export function SearchBar({ value, onChange, placeholder, label }: Props) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingLeft: 16, borderRadius: 26, borderWidth: 1, borderColor: focused ? "#E85D26" : "rgba(255,255,255,.2)", backgroundColor: "#1B1D22" }}
    >
      <Ionicons name="search" size={18} color="#E85D26" />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#A0A5AD"
        accessibilityLabel={label}
        maxLength={100}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        // The border shows the focus, so browsers need no second outline.
        style={{ flex: 1, minWidth: 0, color: "#FFFFFF", fontSize: 14, paddingVertical: 14, outlineWidth: 0 }}
      />
      {value ? (
        <Pressable onPress={() => onChange("")} accessibilityRole="button" accessibilityLabel="Clear search text" style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="close" size={18} color="#FFFFFF" />
        </Pressable>
      ) : null}
    </View>
  );
}
