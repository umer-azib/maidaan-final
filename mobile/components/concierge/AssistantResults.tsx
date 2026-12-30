import React from "react";
import type {
  AgentBooking, AgentHubData, AgentIntent, AgentJoinRequestData, AgentMatchData, AgentPlayItem, AgentSlotOption, AgentWeatherData,
  CaptainActionSummary, SourceMetadata,
} from "../../services/agentService";
import { CaptainConfirmationCard } from "./CaptainConfirmationCard";
import { CaptainRequestCard } from "./CaptainRequestCard";
import { HubResultCards } from "./HubResultCards";
import { MatchResultCards } from "./MatchResultCards";
import { BookingResultCards, PlayResultCards, SlotResultCards } from "./PlayResultCards";
import { SourceChips } from "./SourceChips";
import { WeatherResultCard } from "./WeatherResultCard";

interface Props {
  intent?: AgentIntent;
  toolResult?: Record<string, unknown> | null;
  action?: CaptainActionSummary | null;
  sources?: SourceMetadata[] | null;
  onActionComplete?: (action: CaptainActionSummary) => void;
}

/** The cards under an answer, the same in AI Coach and Your Assistant. */
export function AssistantResults({ intent, toolResult, action, sources, onActionComplete }: Props) {
  const list = <T,>(name: string): T[] => (Array.isArray(toolResult?.[name]) ? (toolResult[name] as T[]) : []);
  const matches = list<AgentMatchData>("matches"), hubs = list<AgentHubData>("hubs"), requests = list<AgentJoinRequestData>("requests");
  const slots = list<AgentSlotOption>("options"), bookings = list<AgentBooking>("bookings"), items = list<AgentPlayItem>("items");
  return (
    <>
      {slots.length ? <SlotResultCards options={slots} /> : null}
      {bookings.length ? <BookingResultCards bookings={bookings} /> : null}
      {items.length ? <PlayResultCards items={items} /> : null}
      {matches.length ? <MatchResultCards matches={matches} /> : null}
      {hubs.length ? <HubResultCards hubs={hubs} /> : null}
      {intent === "WEATHER" && toolResult ? <WeatherResultCard weather={toolResult as unknown as AgentWeatherData} /> : null}
      {requests.length ? <CaptainRequestCard requests={requests} /> : null}
      {action && onActionComplete ? <CaptainConfirmationCard action={action} onActionComplete={onActionComplete} /> : null}
      {sources?.length ? <SourceChips sources={sources} /> : null}
    </>
  );
}
