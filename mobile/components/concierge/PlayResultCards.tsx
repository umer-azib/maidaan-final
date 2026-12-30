import React from "react";
import { router } from "expo-router";
import { View, Text, Pressable } from "../theme/Primitives";
import type { AgentBooking, AgentPlayItem, AgentSlotOption } from "../../services/agentService";
import { formatMatchWhen } from "../../utils/matchSchedule";
import { dayLabel, hoursLabel, pakistanToday, rupees, shortTimes } from "../../utils/venueCalendar";
import { DemoNote } from "../venues/DemoNote";

const NEAREST = { TIME: "Nearest time", AREA: "Nearest area", PRICE: "Lowest price", DAY: "Next free day" };
const day = (startsAt: string) => dayLabel(pakistanToday(Date.parse(startsAt)));
const words = (status: string) => {
  const text = status.toLowerCase().replace(/_/g, " ");
  return text[0].toUpperCase() + text.slice(1);
};

function ResultCard({ title, tag, lines, total, action, label, isMain = false, onPress, children }: {
  title: string; tag?: string; lines: string[]; total?: number; action: string; label: string; isMain?: boolean; onPress: () => void; children?: React.ReactNode;
}) {
  return (
    <View className="w-full p-3.5 rounded-xl bg-[#141518]/25 border border-white/[0.08]" style={{ gap: 4 }}>
      {tag ? <Text className="text-[#E85D26] text-[11px] font-bold uppercase tracking-wider">{tag}</Text> : null}
      <Text className="text-white text-sm font-bold">{title}</Text>
      {lines.map((line) => <Text key={line} className="text-[#A0A5AD] text-xs leading-5">{line}</Text>)}
      {children}
      <View className="flex-row flex-wrap items-center justify-between gap-2 pt-2 mt-1 border-t border-white/[0.06]">
        <Text className="text-white text-sm font-bold">{total === undefined ? "" : rupees(total)}</Text>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          className={`min-h-[44px] px-5 rounded-full items-center justify-center border border-[#E85D26] ${isMain ? "bg-[#E85D26]" : "bg-[#E85D26]/10"}`}
        >
          <Text className={`text-xs font-bold ${isMain ? "text-white" : "text-[#E85D26]"}`}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Free courts. Book opens the venue's own slot picker with these hours chosen. Nothing is booked here. */
export const SlotResultCards = ({ options }: { options: AgentSlotOption[] }) => (
  <View className="w-full mt-2.5 gap-2.5">
    {options.map((slot) => (
      <ResultCard
        key={slot.courtId + slot.startsAt}
        tag={slot.nearest && NEAREST[slot.nearest]}
        title={slot.venueName}
        lines={[slot.courtName, day(slot.startsAt), `${shortTimes(slot.startsAt, slot.endsAt)}, ${hoursLabel(slot.hours)}`]}
        total={slot.total}
        action="Book"
        label={`Book ${slot.venueName}, ${slot.courtName}, ${day(slot.startsAt)}, ${shortTimes(slot.startsAt, slot.endsAt)}`}
        isMain
        onPress={() => router.push({ pathname: "/hubs/[id]", params: { id: slot.venueId, date: slot.date, courtId: slot.courtId, startsAt: slot.startsAt, hours: String(slot.hours) } })}
      >
        <DemoNote show={slot.demoListing} />
      </ResultCard>
    ))}
  </View>
);

export const BookingResultCards = ({ bookings }: { bookings: AgentBooking[] }) => (
  <View className="w-full mt-2.5 gap-2.5">
    {bookings.map((booking) => (
      <ResultCard
        key={booking.id}
        tag={[booking.atMyVenue ? "At your venue" : "", booking.status === "CONFIRMED" ? words(booking.stage) : words(booking.status)].filter(Boolean).join(" · ")}
        title={booking.venueName}
        lines={[booking.courtName, day(booking.startsAt), shortTimes(booking.startsAt, booking.endsAt)]}
        total={booking.total}
        action="View booking"
        label={`View booking at ${booking.venueName}, ${day(booking.startsAt)}`}
        onPress={() => router.push(`/bookings/${booking.id}`)}
      />
    ))}
  </View>
);

export const PlayResultCards = ({ items }: { items: AgentPlayItem[] }) => (
  <View className="w-full mt-2.5 gap-2.5">
    {items.map((item) => (
      <ResultCard
        key={item.kind + item.matchId}
        tag={item.kind === "MATCH" ? item.status : `${words(item.kind)} · ${item.status}`}
        title={item.title}
        lines={[formatMatchWhen(item.date, item.startTime), item.venueName].filter(Boolean)}
        action="View match"
        label={`View match ${item.title}`}
        onPress={() => router.push(`/match/${item.matchId}`)}
      />
    ))}
  </View>
);
