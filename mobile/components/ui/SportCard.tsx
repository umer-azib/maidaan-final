import React, { useState } from "react";
import { View, Text, Pressable } from "../theme/Primitives";
import { MaterialCommunityIcons, Ionicons } from "../theme/Icons";
import { Sport } from "../../types";

interface SportCardProps {
  sport: Sport;
  label: string;
  iconName: keyof typeof MaterialCommunityIcons.glyphMap;
  selected: boolean;
  /** Shown on the card, for example "Advanced" or "Choose level". */
  levelLabel?: string;
  /** This sport's skill options are currently showing. */
  open?: boolean;
  onToggle: () => void;
  testID?: string;
}

export const SportCard: React.FC<SportCardProps> = ({
  sport,
  label,
  iconName,
  selected,
  levelLabel,
  open = false,
  onToggle,
  testID,
}) => {
  const [isPressed, setIsPressed] = useState(false);

  return (
    <Pressable
      testID={testID}
      onPress={onToggle}
      onPressIn={() => setIsPressed(true)}
      onPressOut={() => setIsPressed(false)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${label} sport ${selected ? "selected" : "not selected"}${selected && levelLabel ? `, ${levelLabel}` : ""}${open ? ", skill options showing" : ""}`}
      className={`flex-1 py-3 px-1 rounded-2xl items-center justify-center min-h-[96px] border relative transition-all ${
        isPressed ? "scale-[0.96]" : "scale-100"
      } ${
        selected
          ? open
            ? "bg-[#1B1D22] border-2 border-[#E85D26] shadow-sm shadow-[#E85D26]/20"
            : "bg-[#1B1D22] border border-[#E85D26]/50"
          : "bg-[#141518]/25 border border-white/[0.08]"
      }`}
    >
      {/* Orange Selection Indicator Badge */}
      {selected && (
        <View className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#E85D26] items-center justify-center">
          <Ionicons name="checkmark" size={10} color="#FFFFFF" />
        </View>
      )}

      {/* Equipment Icon Container */}
      <View
        className={`w-11 h-11 rounded-xl items-center justify-center mb-1.5 ${
          selected
            ? "bg-[#E85D26]/15 border border-[#E85D26]/30"
            : "bg-[#101214] border border-white/[0.06]"
        }`}
      >
        <MaterialCommunityIcons
          name={iconName}
          size={22}
          color={selected ? "#E85D26" : "#A0A5AD"}
        />
      </View>

      {/* Sport Label with zero truncation */}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={{ color: selected ? "#FFFFFF" : "#A0A5AD" }}
        className={`text-[10px] text-center uppercase font-bold ${
          selected ? "text-white font-extrabold" : "text-[#A0A5AD]"
        }`}
      >
        {label}
      </Text>
      {selected && levelLabel ? (
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={{ color: "#E85D26", fontSize: 9, lineHeight: 13, fontWeight: "700", marginTop: 2 }}
        >
          {levelLabel}
        </Text>
      ) : null}
    </Pressable>
  );
};
