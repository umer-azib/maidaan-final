import React from "react";
import { Tabs } from "expo-router";
import { FOOTER_TABS } from "../../utils/footer";

// The tab buttons are in AppFooter, so they also stay on the pages opened from a tab.
export default function TabsLayout() {
  return (
    <Tabs tabBar={() => null} screenOptions={{ headerShown: false }}>
      {FOOTER_TABS.map(({ name, title }) => (
        <Tabs.Screen key={name} name={name} options={{ title }} />
      ))}
    </Tabs>
  );
}
