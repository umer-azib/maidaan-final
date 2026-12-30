// The Privacy Policy and the Terms inside the Android app. The website uses PolicyScene.web.tsx; the words are the same.
import React from "react";
import { Linking, ScrollView, Text, View } from "../theme/Primitives";
import { POLICY_EMAIL, type PolicyDoc } from "../landing/policy";
import { ArenaHeader } from "./ArenaHeader";
import { ThemedScreen } from "./ThemedScreen";

const BODY = "text-[#A0A5AD] text-sm leading-relaxed";

export default function PolicyScene({ doc }: { doc: PolicyDoc }) {
  const email = (
    <Text accessibilityRole="link" onPress={() => void Linking.openURL(`mailto:${POLICY_EMAIL}`).catch(() => {})} className="text-brand-primary text-sm font-semibold py-3">
      {POLICY_EMAIL}
    </Text>
  );
  return (
    <ThemedScreen className="flex-1 bg-transparent" edges={["top", "bottom"]}>
      <ArenaHeader title={doc.title} subtitle={doc.eyebrow} showBack fallbackRoute="/" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 28 }}>
        <View style={{ gap: 10 }}>
          <Text className={BODY}>Last updated {doc.date}</Text>
          <Text className={BODY}>{doc.intro}</Text>
          {email}
        </View>
        {doc.sections.map(({ id, title, text, points, after }) => (
          <View key={id} style={{ gap: 10 }}>
            <Text accessibilityRole="header" className="text-white text-lg font-bold">{title}</Text>
            {text?.map((line) => <Text key={line} className={BODY}>{line}</Text>)}
            {points?.map((point) => (
              <Text key={point.label} className={BODY}>
                <Text className="text-white font-semibold">{point.label}.</Text> {point.text}
              </Text>
            ))}
            {after?.map((line) => <Text key={line} className={BODY}>{line}</Text>)}
            {id === "delete" ? email : null}
          </View>
        ))}
      </ScrollView>
    </ThemedScreen>
  );
}
