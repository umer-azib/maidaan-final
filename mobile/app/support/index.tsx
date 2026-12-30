import React, { useCallback, useState } from "react";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Image, Pressable, Text, View } from "../../components/theme/Primitives";
import { QueryCard } from "../../components/support/QueryCard";
import { FormInput } from "../../components/ui/FormInput";
import { Action, Busy, Card, Choices, Notice, Page, styles } from "../../components/venues/VenueUI";
import { SUPPORT_TYPES, supportService, type SupportListItem, type SupportType } from "../../services/supportService";

type Tab = "contact" | "mine";
const TYPES = Object.entries(SUPPORT_TYPES) as [SupportType, string][];

/** Contact support, and My queries (?tab=mine). */
export default function Support() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === "mine" ? "mine" : "contact");
  return (
    <Page title="Help and support">
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 8 }}>
        {([["contact", "Contact support"], ["mine", "My queries"]] as const).map(([id, title]) => (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: id === tab }}
            onPress={() => setTab(id)}
            style={[styles.button, id !== tab && styles.secondary, { flex: 1, minHeight: 48, paddingHorizontal: 6, paddingVertical: 6 }]}
          >
            <Text style={[styles.buttonText, { fontSize: 12, letterSpacing: 0 }]}>{title}</Text>
          </Pressable>
        ))}
      </View>
      {tab === "contact" ? <ContactForm /> : <MyQueries />}
    </Page>
  );
}

function ContactForm() {
  const [type, setType] = useState<SupportType>("PROBLEM");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [photo, setPhoto] = useState<{ uri: string; base64: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function pick() {
    setError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.7 });
      if (result.canceled) return;
      const { uri, base64 } = result.assets[0];
      // Four base64 characters hold three bytes.
      if (!base64 || base64.length * 0.75 > 5242880) throw new Error("Choose a JPEG, PNG or WebP picture smaller than 5 MB.");
      setPhoto({ uri, base64 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "This picture could not be opened.");
    }
  }
  async function send() {
    if (subject.trim().length < 3) return setError("Write a short subject.");
    if (message.trim().length < 10) return setError("Tell us a little more, at least 10 characters.");
    setBusy(true);
    setError(null);
    try {
      const { id } = await supportService.send({ type, subject: subject.trim(), message: message.trim(), ...(photo ? { screenshot: photo.base64 } : {}) });
      setSubject("");
      setMessage("");
      setPhoto(null);
      router.push(`/support/${id}?sent=1`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Choices label="What is it about?" options={TYPES.map(([, title]) => title)} value={SUPPORT_TYPES[type]} onChange={(title) => setType(TYPES.find((item) => item[1] === title)![0])} />
      <FormInput label="Subject" value={subject} onChangeText={(text) => setSubject(text.slice(0, 120))} autoCapitalize="sentences" editable={!busy} />
      <FormInput label="Message" value={message} onChangeText={(text) => setMessage(text.slice(0, 2000))} autoCapitalize="sentences" multiline numberOfLines={5} editable={!busy} />
      <Text style={styles.label}>Screenshot (optional)</Text>
      {photo ? <Image source={{ uri: photo.uri }} resizeMode="contain" accessibilityLabel="Your screenshot" style={{ width: "100%", height: 200, borderRadius: 12 }} /> : null}
      <Action title={photo ? "Remove screenshot" : "Add screenshot"} secondary disabled={busy} onPress={() => (photo ? setPhoto(null) : void pick())} />
      <Text style={styles.text}>Only you and the Maidaan admins can see this. Do not include passwords or card numbers.</Text>
      <Notice error={error} />
      <Action title={busy ? "Sending…" : "Send"} disabled={busy} onPress={() => void send()} />
    </Card>
  );
}

function MyQueries() {
  const [queries, setQueries] = useState<SupportListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setQueries(await supportService.mine());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));
  return (
    <>
      <Notice error={error} />
      {error ? <Action title="Try again" secondary onPress={() => void load()} /> : null}
      {!queries && !error ? <Busy /> : null}
      {queries?.length === 0 ? <Text style={styles.text}>You have not sent any queries.</Text> : null}
      {queries?.map((query) => <QueryCard key={query.id} query={query} />)}
    </>
  );
}
