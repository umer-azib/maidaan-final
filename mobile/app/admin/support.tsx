import React, { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Text, View } from "../../components/theme/Primitives";
import { QueryCard } from "../../components/support/QueryCard";
import { SelectField } from "../../components/ui/SelectField";
import { Action, Busy, Choices, Notice, Page, styles } from "../../components/venues/VenueUI";
import { SUPPORT_STATUSES, SUPPORT_TYPES, supportService, type SupportListItem } from "../../services/supportService";
import { useAuthStore } from "../../store/useAuthStore";

const options = (names: Record<string, string>) => [{ value: "", title: "All" }, ...Object.entries(names).map(([value, title]) => ({ value, title }))];
const STATUS = options(SUPPORT_STATUSES), TYPE = options(SUPPORT_TYPES);
const ROLE = options({ PLAYER: "Player", TEAM_CAPTAIN: "Captain", HUB_OWNER: "Venue owner" });

export default function SupportInbox() {
  const allowed = useAuthStore((state) => state.roles.includes("ADMIN"));
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [role, setRole] = useState("");
  const [queries, setQueries] = useState<SupportListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!allowed) return;
    const order = ++latest.current;
    try {
      const found = await supportService.inbox({ type, role, status });
      // A slow answer for older filters must not replace a newer one.
      if (order !== latest.current) return;
      setQueries(found);
      setError(null);
    } catch (e) {
      if (order === latest.current) setError((e as Error).message);
    }
  }, [allowed, type, role, status]);
  useFocusEffect(useCallback(() => void load(), [load]));

  if (!allowed) return <Page title="Support inbox"><Text style={styles.text}>Only an admin can open this page.</Text></Page>;
  return (
    <Page title="Support inbox">
      <Choices label="Status" options={STATUS.map(({ title }) => title)} value={STATUS.find(({ value }) => value === status)!.title}
        onChange={(title) => setStatus(STATUS.find((item) => item.title === title)!.value)} />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><SelectField label="Type" value={type} options={TYPE} onChange={setType} /></View>
        <View style={{ flex: 1 }}><SelectField label="Role" value={role} options={ROLE} onChange={setRole} /></View>
      </View>
      <Notice error={error} />
      {error ? <Action title="Try again" secondary onPress={() => void load()} /> : null}
      {!queries && !error ? <Busy /> : null}
      {queries?.length === 0 ? <Text style={styles.text}>No queries match these filters.</Text> : null}
      {queries?.map((query) => <QueryCard key={query.id} query={query} />)}
    </Page>
  );
}
