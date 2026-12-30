import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
} from "../theme/Primitives";
import { SafeAreaView } from "../theme/Primitives";
import * as ImagePicker from "expo-image-picker";
import { NotificationBell } from "../notifications/NotificationBell";
import { ArenaHeader } from "../ui/ArenaHeader";
import { venueService } from "../../services/venueService";
import { COLORS, RADIUS } from "../../constants/theme";
import { ArtworkScrollView } from "../ui/Artwork";
import { ArtworkKind, GLASS_CARD } from "../../constants/artwork";

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.canvas },
  content: {
    padding: 20,
    paddingBottom: 50,
    gap: 16,
    width: "100%",
    maxWidth: 1100,
    alignSelf: "center",
  },
  card: {
    padding: 18,
    borderRadius: RADIUS.lg,
    backgroundColor: GLASS_CARD.backgroundColor,
    borderWidth: 1,
    borderColor: GLASS_CARD.borderColor,
    gap: 12,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 22,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: -0.3,
  },
  heading: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  text: { color: "#D4D7DC", fontSize: 13, lineHeight: 20 },
  error: { color: COLORS.error, fontSize: 13, lineHeight: 20 },
  label: {
    color: COLORS.textLightSecondary,
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  button: {
    maxWidth: "100%",
    backgroundColor: COLORS.brandPrimary,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.brandPrimary,
    alignItems: "center",
    minHeight: 54,
    justifyContent: "center",
  },
  secondary: {
    backgroundColor: COLORS.surfaceElevated,
    borderColor: COLORS.border,
  },
  danger: {
    backgroundColor: "rgba(239, 68, 68, 0.1)",
    borderColor: "rgba(239, 68, 68, 0.3)",
  },
  buttonText: {
    color: COLORS.textPrimary,
    fontWeight: "800",
    fontSize: 13,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    textAlign: "center",
  },
  slotDivider: {
    gap: 8,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingTop: 12,
  },
  photo: {
    width: 240,
    height: 155,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceElevated,
  },
});
export function Page({
  title,
  children,
  scrollSignal = 0,
  artwork = "form",
  showBack = true,
  tabbed = false,
  footer,
}: {
  title: string;
  children: React.ReactNode;
  scrollSignal?: number;
  artwork?: ArtworkKind;
  showBack?: boolean;
  tabbed?: boolean;
  footer?: React.ReactNode;
}) {
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    if (scrollSignal) scroll.current?.scrollTo({ y: 0, animated: true });
  }, [scrollSignal]);
  return (
    <SafeAreaView
      style={styles.page}
      edges={tabbed ? ["top"] : ["top", "bottom"]}
    >
      <ArenaHeader
        title={title}
        showBack={showBack}
        fallbackRoute="/(tabs)/discover"
        rightAction={tabbed ? <NotificationBell /> : undefined}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
      >
        <ArtworkScrollView
          kind={artwork}
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          {children}
        </ArtworkScrollView>
        {footer ? (
          <View
            style={{
              padding: 16,
              borderTopWidth: 1,
              borderTopColor: COLORS.border,
              backgroundColor: COLORS.canvas,
            }}
          >
            <View
              style={{ width: "100%", maxWidth: 1060, alignSelf: "center" }}
            >
              {footer}
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Card({
  children,
  heading,
  step,
}: {
  children: React.ReactNode;
  heading?: string;
  step?: string;
}) {
  return (
    <View style={styles.card}>
      {heading ? (
        <View
          style={{
            flexDirection: "row",
            gap: 10,
            alignItems: "center",
            marginBottom: 6,
          }}
        >
          {step ? (
            <Text
              style={{
                color: COLORS.brandPrimary,
                fontSize: 12,
                fontWeight: "800",
              }}
            >
              {step}
            </Text>
          ) : null}
          <Text style={styles.heading}>{heading}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}
export function Action({
  title,
  onPress,
  disabled = false,
  secondary = false,
  danger = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondary,
        danger && styles.danger,
        pressed && { opacity: 0.85 },
        disabled && { opacity: 0.45 },
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          secondary && { fontWeight: "600" },
          danger && { color: COLORS.error },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}
export function Choices({
  label,
  options,
  value,
  onChange,
  accessibilityPrefix,
}: {
  label: string;
  /** For screen readers, when several groups have the same options. */
  accessibilityPrefix?: string;
  options: string[];
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        {options.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityLabel={accessibilityPrefix ? `${accessibilityPrefix}: ${option}` : undefined}
            accessibilityState={{ selected: value === option }}
            onPress={() => onChange(option)}
            style={[
              styles.button,
              option !== value && styles.secondary,
              { paddingHorizontal: 16, paddingVertical: 10, minHeight: 42 },
            ]}
          >
            <Text
              style={[
                styles.buttonText,
                option !== value && {
                  color: COLORS.textSecondary,
                  fontWeight: "600",
                },
              ]}
            >
              {option.replace(/_/g, " ")}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
export function Notice({ error }: { error: string | null }) {
  return error ? (
    <Text accessibilityRole="alert" style={styles.error}>
      {error}
    </Text>
  ) : null;
}
export function Busy() {
  return (
    <ActivityIndicator
      color={COLORS.brandPrimary}
      accessibilityLabel="Loading"
    />
  );
}
export function Gallery({ urls }: { urls: string[] }) {
  return urls.length ? (
    <ScrollView horizontal contentContainerStyle={{ gap: 10 }}>
      {urls.map((uri, i) => (
        <Image
          key={uri}
          source={{ uri }}
          accessibilityLabel={`Venue photo ${i + 1}`}
          style={styles.photo}
        />
      ))}
    </ScrollView>
  ) : (
    <Text style={styles.text}>No photos added yet.</Text>
  );
}
const MAX_PHOTOS = 6;
/** Adds, replaces and removes photos. A failed upload can be tried again without choosing the photo again. */
export function PhotoEditor({
  name,
  urls,
  onChange,
  onBusyChange,
}: {
  /** What the photos show, for screen readers. */
  name: string;
  urls: string[];
  onChange: (urls: string[]) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [share, setShare] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ base64: string; replaces?: string } | null>(null);
  const busy = share !== null;
  // The list can change while a photo is uploading.
  const latest = useRef(urls);
  latest.current = urls;

  async function upload(base64: string, replaces?: string) {
    setError(null);
    setFailed(null);
    setShare(0);
    onBusyChange?.(true);
    try {
      const url = await venueService.uploadPhoto(base64, setShare);
      onChange(replaces ? latest.current.map((item) => (item === replaces ? url : item)) : [...latest.current, url]);
    } catch (e) {
      setError((e as Error).message);
      setFailed({ base64, replaces });
    } finally {
      setShare(null);
      onBusyChange?.(false);
    }
  }
  async function pick(replaces?: string) {
    setError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, allowsEditing: true, aspect: [16, 9], quality: 0.7 });
      if (result.canceled) return;
      const photo = result.assets[0];
      if (!photo.base64 || (photo.fileSize || 0) > 5242880) throw new Error("Choose a JPEG, PNG or WebP photo smaller than 5 MB.");
      await upload(photo.base64, replaces);
    } catch (e) {
      setError(e instanceof Error ? e.message : "This photo could not be opened.");
    }
  }
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.text}>
        {urls.length} of {MAX_PHOTOS} photos{urls.length > 1 ? ". The first one is the cover." : ""}
      </Text>
      <View style={styles.row}>
        {urls.map((uri, i) => (
          <View key={uri} style={{ width: 150, gap: 6 }}>
            <Image source={{ uri }} accessibilityLabel={`${name} photo ${i + 1}`} style={{ width: 150, height: 96, borderRadius: 12, backgroundColor: COLORS.surfaceElevated }} />
            <View style={{ flexDirection: "row", gap: 6 }}>
              <PhotoButton title="Replace" label={`Replace ${name} photo ${i + 1}`} disabled={busy} onPress={() => void pick(uri)} />
              <PhotoButton title="Remove" label={`Remove ${name} photo ${i + 1}`} disabled={busy} onPress={() => onChange(urls.filter((u) => u !== uri))} />
            </View>
          </View>
        ))}
      </View>
      {busy ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Uploading photo" accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }} style={{ gap: 6 }}>
          <Text style={styles.text}>{share < 1 ? `Uploading, ${Math.round(share * 100)}%` : "Saving photo…"}</Text>
          <View style={{ height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: COLORS.surfaceElevated }}>
            <View style={{ width: `${Math.round(share * 100)}%`, height: 6, backgroundColor: COLORS.brandPrimary }} />
          </View>
        </View>
      ) : null}
      <Notice error={error} />
      {failed ? <Action title="Try the upload again" secondary onPress={() => void upload(failed.base64, failed.replaces)} /> : null}
      <Action title={`Add ${name} photo`} secondary disabled={busy || urls.length >= MAX_PHOTOS} onPress={() => void pick()} />
    </View>
  );
}
function PhotoButton({ title, label, disabled, onPress }: { title: string; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{ flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surfaceElevated, opacity: disabled ? 0.45 : 1 }}
    >
      <Text style={{ color: COLORS.textPrimary, fontSize: 12, fontWeight: "700" }}>{title}</Text>
    </Pressable>
  );
}
