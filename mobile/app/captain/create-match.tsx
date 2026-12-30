import { formatMatchDate, formatMatchWhen, normalizeMatchSchedule } from "../../utils/matchSchedule";
import { ArtworkScrollView as ThemedScroll } from "../../components/ui/Artwork";
import { ThemedScreen } from "../../components/ui/ThemedScreen";
import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  Modal,
  KeyboardAvoidingView,
} from "../../components/theme/Primitives";

import { router, useLocalSearchParams } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "../../components/theme/Icons";
import { useAuthStore } from "../../store/useAuthStore";
import { MatchSlotItem } from "../../constants/matches";
import { matchService } from "../../services/matchService";
import { profileService } from "../../services/profileService";
import { teamService } from "../../services/teamService";
import { slotService } from "../../services/slotService";
import { RuleError } from "../../services/matchLifecycleService";
import { useUnsavedForm } from "../../store/useUnsavedStore";
import { addDays, dayLabel, hoursLabel, pakistanToday, rupees, slotsTotal, slotTime } from "../../utils/venueCalendar";
import { MonthPicker } from "../../components/venues/MonthPicker";
import { TimePicker } from "../../components/venues/TimePicker";
import { SlotPickerModal } from "../../components/venues/SlotPickerModal";
import { ArenaHeader } from "../../components/ui/ArenaHeader";
import { ArenaBadge } from "../../components/ui/ArenaBadge";
import { PrimaryButton } from "../../components/ui/PrimaryButton";
import { Sport, SkillLevel } from "../../types";
import { weatherService, WeatherOutlook } from "../../services/weatherService";
import { WeatherOutlookCard } from "../../components/ui/WeatherOutlookCard";

// Sport display metadata
interface SportMeta {
  label: string;
  icon: "cricket" | "badminton" | "tennis" | "soccer";
  defaultFormat: string;
  defaultTotalSlots: number;
  defaultOpenSlots: number;
  defaultFee: string;
}

const SPORTS_CONFIG: Record<Sport, SportMeta> = {
  football: {
    label: "Football",
    icon: "soccer",
    defaultFormat: "7v7 Friendly",
    defaultTotalSlots: 14,
    defaultOpenSlots: 3,
    defaultFee: "Rs. 450",
  },
  cricket: {
    label: "Cricket",
    icon: "cricket",
    defaultFormat: "Tape Ball Friendly",
    defaultTotalSlots: 16,
    defaultOpenSlots: 4,
    defaultFee: "Rs. 300",
  },
  padel: {
    label: "Padel",
    icon: "tennis",
    defaultFormat: "Friendly Doubles",
    defaultTotalSlots: 4,
    defaultOpenSlots: 1,
    defaultFee: "Rs. 850",
  },
  badminton: {
    label: "Badminton",
    icon: "badminton",
    defaultFormat: "Friendly Doubles",
    defaultTotalSlots: 4,
    defaultOpenSlots: 2,
    defaultFee: "Rs. 350",
  },
};

// Skill tier metadata
const SKILL_METAS: Record<
  SkillLevel,
  {
    label: string;
    badge: string;
    subtitle: string;
    variant: "stone" | "olive" | "rust";
  }
> = {
  beginner: {
    label: "Beginner",
    badge: "Tier 1",
    subtitle: "Grassroots Casual",
    variant: "stone",
  },
  intermediate: {
    label: "Intermediate",
    badge: "Tier 2",
    subtitle: "Club Regular",
    variant: "olive",
  },
  advanced: {
    label: "Advanced",
    badge: "Tier 3",
    subtitle: "Premier Circuit",
    variant: "rust",
  },
};


const getDefaultSchedule = () =>
  normalizeMatchSchedule("Tonight", "8:30 PM - 10:00 PM");

/** A venue slot the match is played in. The server checks it again when the form is sent. */
interface ChosenSlot {
  /** Set when the slot is already booked by this person. */
  bookingId?: string;
  courtId?: string;
  /** The start of every chosen hour. */
  starts: string[];
  startsAt: string;
  endsAt: string;
  /** The total for all hours. */
  price: number;
  sport: Sport;
  venueName: string;
  courtName: string;
  location: string;
  area?: string;
}
type SlotParams = Partial<Record<Exclude<keyof ChosenSlot, "starts">, string>>;

/** A slot chosen on a venue page or in My bookings. */
function slotFromParams(params: SlotParams): ChosenSlot | null {
  const { bookingId, courtId, endsAt, sport } = params;
  const starts = params.startsAt?.split(",") ?? [];
  if (!(bookingId || courtId) || !starts.length || !endsAt || [...starts, endsAt].some((time) => Number.isNaN(Date.parse(time))) || !sport || !(sport in SPORTS_CONFIG)) return null;
  return {
    bookingId, courtId, starts, startsAt: starts[0], endsAt, price: Number(params.price), sport: sport as Sport,
    venueName: params.venueName ?? "", courtName: params.courtName ?? "", location: params.location ?? "", area: params.area,
  };
}
/** The server refused the slot itself, so another one has to be chosen. */
const SLOT_PROBLEMS = ["SLOT_TAKEN", "SLOT_GONE", "SLOT_PASSED", "SLOT_CLOSED", "NO_PRICE", "PRICE_CHANGED", "OWN_VENUE", "DATE_OUT_OF_RANGE", "INVALID_SLOTS", "NOT_IN_A_ROW", "NOT_FOUND"];

export default function CreateMatchScreen() {
  const params = useLocalSearchParams<SlotParams>();
  const [slot, setSlot] = useState<ChosenSlot | null>(() => slotFromParams(params));
  const [pickingSlot, setPickingSlot] = useState(false);
  const [typesVenue, setTypesVenue] = useState(false);
  const { currentUser, roles, captainProfile, addCaptainAccess } = useAuthStore();

  // Players can fill in the form too. They become a captain when they send it.
  const isCaptain = roles.includes("TEAM_CAPTAIN");
  const canCreate = isCaptain || roles.includes("PLAYER");
  const homeRoute = isCaptain ? "/captain/dashboard" : "/(tabs)/discover";
  const [askToBecomeCaptain, setAskToBecomeCaptain] = useState(false);

  // Sourced captain identity strictly from auth store (no fake fallbacks)
  const captainUserId = currentUser?.id ?? captainProfile?.userId;
  const captainName = currentUser?.name?.trim();
  const captainTeamName = captainProfile?.teamName?.trim();

  // Display strings for neutral presentation when not set
  const displayCaptainName = captainName || "Captain Name Not Set";
  const displayTeamName = captainTeamName || "Team Name Not Set";

  // Initial prefill values from captain profile
  const initialSport: Sport = slot ? slot.sport :
    captainProfile?.sports && captainProfile.sports.length > 0
      ? captainProfile.sports[0]
      : "football";

  const initialSkill: SkillLevel = captainProfile?.skillLevel || "intermediate";
  const initialArea =
    captainProfile?.primaryLocation?.trim() || "Model Town, Lahore";

  // Form State
  const [sport, setSport] = useState<Sport>(initialSport);
  const [title, setTitle] = useState<string>(
    `${captainTeamName ? captainTeamName : "Friendly"} ${SPORTS_CONFIG[initialSport].label} Match`,
  );
  const [format, setFormat] = useState<string>(
    SPORTS_CONFIG[initialSport].defaultFormat,
  );
  const [typedDate, setTypedDate] = useState<string>(() => getDefaultSchedule().date);
  const [typedTime, setTypedTime] = useState<string>(() => getDefaultSchedule().startTime);
  const [duration, setDuration] = useState<string>("90 Mins");
  const [groundName, setGroundName] = useState<string>("");
  const [typedArea, setTypedArea] = useState<string>(initialArea);
  // A chosen slot decides the day, time and place.
  const date = slot ? pakistanToday(Date.parse(slot.startsAt)) : typedDate;
  const time = slot ? new Date(Date.parse(slot.startsAt) + 5 * 3600_000).toISOString().slice(11, 16) : typedTime;
  const area = slot ? slot.area || slot.location : typedArea;
  const [totalSlots, setTotalSlots] = useState<number>(
    SPORTS_CONFIG[initialSport].defaultTotalSlots,
  );
  const [slotsOpen, setSlotsOpen] = useState<number>(
    SPORTS_CONFIG[initialSport].defaultOpenSlots,
  );
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(initialSkill);
  const [feePerPlayer, setFeePerPlayer] = useState<string>(
    SPORTS_CONFIG[initialSport].defaultFee,
  );
  const [description, setDescription] = useState<string>("");
  const [venueNotes, setVenueNotes] = useState<string>("");

  // UI / Feedback State
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [createdFixture, setCreatedFixture] = useState<Pick<
    MatchSlotItem,
    "id" | "title" | "date" | "time" | "slotsOpen" | "groundName"
  > | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState<boolean>(false);
  const [weather, setWeather] = useState<WeatherOutlook | null>(null);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);
  const [captainTeamId, setCaptainTeamId] = useState<string | null>(null);

  React.useEffect(() => {
    let isCancelled = false;
    teamService
      .getMyTeam()
      .then((t) => {
        if (!isCancelled && t) {
          setCaptainTeamId(t.id);
        }
      })
      .catch(() => {});
    return () => {
      isCancelled = true;
    };
  }, []);

  // Debounced weather outlook fetcher based on area, date, time, and sport
  React.useEffect(() => {
    let isCancelled = false;
    const timer = setTimeout(async () => {
      try {
        setWeatherLoading(true);
        const data = await weatherService.getWeather({
          area,
          date,
          time,
          sport,
        });
        if (!isCancelled) {
          setWeather(data);
        }
      } catch {
        // Non-critical: failure leaves weather as null / fallback
      } finally {
        if (!isCancelled) {
          setWeatherLoading(false);
        }
      }
    }, 400);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [area, date, time, sport]);

  // The first values are the starting point. Anything else is unsaved input.
  const input = JSON.stringify([sport, title, format, typedDate, typedTime, duration, groundName, typedArea, totalSlots, slotsOpen, skillLevel, feePerPlayer, description, venueNotes, slot, typesVenue]);
  const [startInput, setStartInput] = useState<string | null>(input);
  React.useEffect(() => {
    if (startInput === null) setStartInput(input);
  }, [startInput, input]);
  useUnsavedForm(!createdFixture && startInput !== null && input !== startInput);

  // Handle Sport Change: updates defaults intelligently
  const handleSelectSport = (newSport: Sport) => {
    setSport(newSport);
    const config = SPORTS_CONFIG[newSport];
    if (slot && slot.sport !== newSport) {
      setSlot(null);
      setFormErrors((prev) => ({ ...prev, venue: `${slot.courtName} is a ${slot.sport} court. Choose a venue and slot for ${newSport}.` }));
    } else {
      setFormErrors((prev) => ({ ...prev, venue: "" }));
    }
    setFormat(config.defaultFormat);
    setTotalSlots(config.defaultTotalSlots);
    setSlotsOpen(config.defaultOpenSlots);
    setFeePerPlayer(config.defaultFee);
    setTitle(
      `${captainTeamName ? captainTeamName : "Friendly"} ${config.label} Session`,
    );
  };

  // Adjust total slots stepper
  const handleAdjustTotalSlots = (delta: number) => {
    const next = Math.max(2, Math.min(30, totalSlots + delta));
    setTotalSlots(next);
    if (slotsOpen >= next) {
      setSlotsOpen(next - 1);
    }
  };

  // Adjust open slots stepper
  const handleAdjustOpenSlots = (delta: number) => {
    const next = Math.max(1, Math.min(totalSlots - 1, slotsOpen + delta));
    setSlotsOpen(next);
  };

  // =========================================================================
  // 1. ROLE GUARD: NON-CAPTAIN USER ACCESS
  // =========================================================================
  if (!canCreate) {
    return (
      <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
        <ArenaHeader
          title="Create Match"
          subtitle="Role Restriction"
          showBack
          onBack={() => router.replace("/(tabs)/discover")}
        />
        <View className="flex-1 items-center justify-center p-6 bg-[#0C0D0E]">
          <View className="w-16 h-16 rounded-full bg-[#F4A261]/10 items-center justify-center border border-[#F4A261]/30 mb-5">
            <Ionicons name="lock-closed" size={28} color="#F4A261" />
          </View>

          <ArenaBadge label="PLAYER PROFILE REQUIRED" variant="rust" size="md" />

          <Text className="text-[#FFFFFF] text-lg font-black uppercase tracking-tight text-center mt-3">
            Player Profile Required
          </Text>

          <Text className="text-[#A0A5AD] text-sm text-center mt-2 max-w-[310px] leading-5">
            Matches are created from a player account. Set up your player profile
            first.
          </Text>

          <View className="w-full mt-6 gap-3">
            <PrimaryButton
              title="RETURN TO DISCOVER"
              variant="primary"
              onPress={() => router.replace("/(tabs)/discover")}
            />
            <PrimaryButton
              title="SET UP PLAYER PROFILE"
              variant="outline"
              onPress={() => router.replace("/onboarding/player-setup")}
            />
          </View>
        </View>
      </ThemedScreen>
    );
  }

  // =========================================================================
  // 2. VALIDATION & SUBMISSION HANDLER
  // =========================================================================
  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    if (!captainUserId) {
      errors.auth =
        "Captain identity unavailable. Please complete Captain Setup or sign in again.";
    }
    if (!title.trim() || title.trim().length < 4) {
      errors.title = "Match title must be at least 4 characters long";
    }
    if (!slot && !typesVenue) {
      errors.venue = "Choose a venue and a slot";
    }
    if (!slot && typesVenue) {
      if (!groundName.trim()) errors.groundName = "Ground / Venue name is required";
      if (!area.trim()) errors.area = "Area / Neighborhood location is required";
      if (Date.parse(`${date}T${time}:00+05:00`) <= Date.now()) errors.time = "This time has already passed. Choose a later one";
    }
    if (slotsOpen < 1) {
      errors.slotsOpen =
        "At least 1 open slot is required for player discovery";
    }
    if (slotsOpen > totalSlots - 1) {
      errors.slotsOpen = "Leave one place for yourself as captain";
    }

    // The fields can be off the screen, so the first problem is also shown next to the button.
    const [first] = Object.values(errors);
    setFormErrors(first ? { ...errors, submit: `${first}.` } : {});
    return !first;
  };

  const handleResetForm = () => {
    setSport(initialSport);
    const config = SPORTS_CONFIG[initialSport];
    setTitle(
      `${captainTeamName ? captainTeamName : "Friendly"} ${config.label} Match`,
    );
    setFormat(config.defaultFormat);
    const defaultSchedule = getDefaultSchedule();
    setTypedDate(defaultSchedule.date);
    setTypedTime(defaultSchedule.startTime);
    setSlot(null);
    setTypesVenue(false);
    setDuration("90 Mins");
    setGroundName("");
    setTypedArea(initialArea);
    setTotalSlots(config.defaultTotalSlots);
    setSlotsOpen(config.defaultOpenSlots);
    setSkillLevel(initialSkill);
    setFeePerPlayer(config.defaultFee);
    setDescription("");
    setVenueNotes("");
    setFormErrors({});
    setCreatedFixture(null);
    setStartInput(null);
  };

  const handlePublishMatch = async () => {
    if (!validateForm()) {
      return;
    }
    if (!isCaptain) {
      setAskToBecomeCaptain(true);
      return;
    }
    await publishMatch(captainTeamId);
  };

  const handleBecomeCaptain = async () => {
    setIsSubmitting(true);
    try {
      const access = await profileService.becomeCaptain();
      addCaptainAccess(access.roles, access.captainProfile);
      setCaptainTeamId(access.teamId);
      setAskToBecomeCaptain(false);
      await publishMatch(access.teamId);
    } catch (err) {
      setAskToBecomeCaptain(false);
      setFormErrors({ submit: (err as Error).message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const publishMatch = async (teamId: string | null) => {
    setIsSubmitting(true);
    setFormErrors({});

    try {
      let numericContribution: number | null = null;
      const digits = feePerPlayer.replace(/[^0-9]/g, "");
      if (digits) {
        numericContribution = parseInt(digits, 10);
      }

      const matchDate = date.trim();
      const matchStartTime = time.trim();

      const combinedNotes = [
        description.trim(),
        venueNotes.trim() ? `Arrival: ${venueNotes.trim()}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      if (slot) {
        const details = {
          title: title.trim(),
          format: format.trim() || undefined,
          skillLevel,
          totalCapacity: totalSlots,
          openSlots: slotsOpen,
          contributionPerPlayer: numericContribution,
          notes: combinedNotes.slice(0, 300),
        };
        const { matchId } = slot.bookingId
          ? await slotService.addMatch(slot.bookingId, details)
          : await slotService.reserve({ courtId: slot.courtId!, startsAt: slot.starts, total: slot.price }, details);
        setCreatedFixture({
          id: matchId!,
          title: details.title,
          date: matchDate,
          time: matchStartTime,
          slotsOpen,
          groundName: slot.venueName,
        });
        setShowSuccessModal(true);
        return;
      }

      const newFixture = await matchService.createMatch({
        teamId: teamId || undefined,
        sport,
        title: title.trim(),
        format: format.trim() || undefined,
        date: matchDate,
        startTime: matchStartTime,
        venueName: groundName.trim(),
        area: area.trim(),
        skillLevel,
        totalCapacity: totalSlots,
        openSlots: slotsOpen,
        contributionPerPlayer: numericContribution,
        notes: combinedNotes.slice(0, 300),
      });

      setCreatedFixture(newFixture);
      setShowSuccessModal(true);
    } catch (err: any) {
      if (slot && !slot.bookingId && err instanceof RuleError && SLOT_PROBLEMS.includes(err.code ?? "")) {
        setSlot(null);
        setFormErrors({ venue: err.message, submit: err.message });
        return;
      }
      console.error("[CreateMatchScreen] Publish error:", err);
      setFormErrors({
        submit:
          err?.message ||
          "Failed to create fixture. Please check your network and input.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeSportConfig = SPORTS_CONFIG[sport];
  const activeSkillConfig = SKILL_METAS[skillLevel];
  const reservedCount = totalSlots - slotsOpen;
  const step = typesVenue && !slot ? 5 : 4; // Only a typed venue needs the schedule step.

  return (
    <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
      <KeyboardAvoidingView
        className="flex-1"
      >
        {/* Modern Athletic Header */}
        <ArenaHeader
          title="Schedule Match"
          subtitle="Open Player Slots"
          showBack
          fallbackRoute={homeRoute}
          onBack={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace(homeRoute);
            }
          }}
        />

        <ThemedScroll
          kind="form"
          className="flex-1 bg-transparent"
          contentContainerStyle={{ paddingBottom: 64 }}
          keyboardShouldPersistTaps="handled"
        >
          {/* TOP BANNER: CAPTAIN CREDENTIAL CONTEXT */}
          {isCaptain ? <View className="px-4 py-3 bg-[#141518]/25 border-b border-white/[0.08] flex-row items-center justify-between">
            <View className="flex-row items-center flex-1 pr-2">
              <View className="w-2.5 h-2.5 rounded-full bg-[#E85D26] mr-2" />
              <View>
                <Text className="text-[#FFFFFF] text-xs font-black uppercase tracking-tight">
                  {displayTeamName}
                </Text>
                <Text className="text-[#A0A5AD] text-[10px] font-mono">
                  Captain: {displayCaptainName}
                </Text>
              </View>
            </View>
            <ArenaBadge label="CAPTAIN" variant="olive" size="sm" />
          </View> : null}

          {/* MISSING CAPTAIN ID ERROR BANNER */}
          {formErrors.auth ? (
            <View className="mx-4 mt-3 p-3 bg-[#F4A261]/10 border border-[#F4A261]/30 rounded-xl">
              <Text className="text-[#F4A261] text-xs font-bold uppercase tracking-wider">
                Captain Identity Unavailable
              </Text>
              <Text className="text-[#FFFFFF] text-xs mt-1">
                {formErrors.auth}
              </Text>
            </View>
          ) : null}

          {/* PAGE TITLE & INSTRUCTIONS */}
          <View className="px-4 pt-4 pb-2">
            <Text className="text-[#FFFFFF] text-xl font-black uppercase tracking-tight">
              Open Player Slots
            </Text>
            <Text className="text-[#A0A5AD] text-xs leading-4 mt-0.5">
              Configure a recreational match and list open slots for players.
            </Text>
          </View>

          {/* ================================================================= */}
          {/* STEP 1: SPORT SELECTION */}
          {/* ================================================================= */}
          <View className="px-4 mt-4">
            <View className="flex-row flex-wrap gap-2 items-center justify-between mb-2">
              <Text className="text-[#A0A5AD] text-xs font-mono uppercase tracking-wider font-bold">
                1. Select Sport
              </Text>
              <Text className="text-[#E85D26] text-[10px] font-mono uppercase font-bold">
                {activeSportConfig.label}
              </Text>
            </View>

            <View className="flex-row gap-2">
              {(slot?.bookingId ? [slot.sport] : (["football", "cricket", "padel", "badminton"] as Sport[])).map(
                (s) => {
                  const conf = SPORTS_CONFIG[s];
                  const isSelected = sport === s;
                  return (
                    <Pressable
                      key={s}
                      onPress={() => handleSelectSport(s)}
                      accessibilityRole="button"
                      accessibilityLabel={`Select ${conf.label}`}
                      className={`flex-1 py-3 px-1 items-center rounded-xl border ${
                        isSelected
                          ? "bg-[#E85D26] border-[#E85D26] shadow-sm"
                          : "bg-[#141518]/25 border-white/[0.08] active:bg-[#1B1D22]"
                      }`}
                    >
                      <MaterialCommunityIcons
                        name={conf.icon}
                        size={22}
                        color={isSelected ? "#0C0D0E" : "#A0A5AD"}
                      />
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                        className={`text-[10px] font-bold uppercase mt-1.5 ${
                          isSelected ? "text-[#0C0D0E]" : "text-[#A0A5AD]"
                        }`}
                      >
                        {conf.label}
                      </Text>
                    </Pressable>
                  );
                },
              )}
            </View>
          </View>

          {/* ================================================================= */}
          {/* STEP 2: FIXTURE TITLE & FORMAT */}
          {/* ================================================================= */}
          <View className="px-4 mt-6">
            <Text className="text-[#A0A5AD] text-xs font-mono uppercase tracking-wider font-bold mb-2">
              2. Match Title & Format
            </Text>

            {/* Title Input */}
            <View className="bg-[#141518]/25 p-4 rounded-2xl border border-white/[0.08] mb-3">
              <Text className="text-[#5C616A] text-[10px] font-mono uppercase mb-2 font-bold">
                Match Listing Title
              </Text>
              <TextInput
                value={title}
                onChangeText={(text) => {
                  setTitle(text);
                  if (formErrors.title) {
                    setFormErrors((prev) => ({ ...prev, title: "" }));
                  }
                }}
                placeholder="e.g. Model Town 7v7 Floodlit Friendly"
                placeholderTextColor="#5C616A"
                className="text-[#FFFFFF] text-sm font-bold bg-[#1B1D22] p-3 rounded-xl border border-white/[0.08]"
              />
              {formErrors.title ? (
                <Text className="text-[#F4A261] text-xs font-medium mt-1">
                  {formErrors.title}
                </Text>
              ) : null}
            </View>

            {/* Custom Format */}
            <View className="bg-[#141518]/25 p-4 rounded-2xl border border-white/[0.08]">
              <Text className="text-[#5C616A] text-[10px] font-mono uppercase mb-2 font-bold">
                Match Format
              </Text>
              <TextInput
                value={format}
                onChangeText={setFormat}
                placeholder="e.g. 5v5 friendly, 7v7, custom rules"
                placeholderTextColor="#5C616A"
                className="text-[#FFFFFF] text-sm font-bold bg-[#1B1D22] p-3 rounded-xl border border-white/[0.08]"
              />
            </View>
          </View>

          {/* ================================================================= */}
          {/* STEP 3: VENUE AND SLOT */}
          {/* ================================================================= */}
          <View className="px-4 mt-6">
            <Text className="text-[#A0A5AD] text-xs font-mono uppercase tracking-wider font-bold mb-2">
              3. Venue & Slot
            </Text>
            {slot ? (
              <View className="bg-[#141518]/25 p-4 rounded-2xl border border-[#E85D26]/40 gap-2">
                {(
                  [
                    ["Venue", slot.venueName],
                    ["Area", area],
                    ["Court", slot.courtName],
                    ["Date", dayLabel(date)],
                    ["Time", `${slotTime(slot.startsAt)} to ${slotTime(slot.endsAt)}`],
                    ["Duration", hoursLabel((Date.parse(slot.endsAt) - Date.parse(slot.startsAt)) / 3600_000)],
                    ["Total", `${rupees(slot.price)}, pay at venue`],
                  ] as const
                ).map(([label, value]) =>
                  value ? (
                    <View key={label} className="flex-row gap-3">
                      <Text style={{ width: 84 }} className="text-[#A0A5AD] text-xs leading-5">{label}</Text>
                      <Text className="text-[#FFFFFF] text-sm font-bold flex-1">{value}</Text>
                    </View>
                  ) : null,
                )}
                <Text className="text-[#A0A5AD] text-xs leading-4">
                  {slot.bookingId ? "You have already booked this slot." : "Creating the match books this slot for you."}
                </Text>
                {slot.bookingId ? null : (
                  <PrimaryButton title="Change" size="sm" variant="outline" onPress={() => setPickingSlot(true)} />
                )}
              </View>
            ) : typesVenue ? (
              <View className="bg-[#141518]/25 p-4 rounded-2xl border border-white/[0.08]">
              <Text className="text-[#5C616A] text-[10px] font-mono uppercase mb-2 font-bold">
                Ground / Venue Name
              </Text>
              <TextInput
                value={groundName}
                onChangeText={(text) => {
                  setGroundName(text);
                  if (formErrors.groundName) {
                    setFormErrors((prev) => ({ ...prev, groundName: "" }));
                  }
                }}
                placeholder="e.g. Model Town Football Turf, Pitch 1"
                placeholderTextColor="#5C616A"
                className="text-[#FFFFFF] text-sm font-bold bg-[#1B1D22] p-3 rounded-xl border border-white/[0.08] mb-3"
              />
              {formErrors.groundName ? (
                <Text className="text-[#F4A261] text-xs font-medium mb-2">
                  {formErrors.groundName}
                </Text>
              ) : null}

              <Text className="text-[#5C616A] text-[10px] font-mono uppercase mb-2 font-bold">
                Area / Neighborhood
              </Text>
              <TextInput
                value={typedArea}
                onChangeText={(text) => {
                  setTypedArea(text);
                  if (formErrors.area) {
                    setFormErrors((prev) => ({ ...prev, area: "" }));
                  }
                }}
                placeholder="e.g. Model Town, Lahore"
                placeholderTextColor="#5C616A"
                className="text-[#FFFFFF] text-sm font-bold bg-[#1B1D22] p-3 rounded-xl border border-white/[0.08]"
              />
              {formErrors.area ? (
                <Text className="text-[#F4A261] text-xs font-medium mt-1">
                  {formErrors.area}
                </Text>
              ) : null}
            </View>
            ) : (
              <Pressable
                onPress={() => setPickingSlot(true)}
                accessibilityRole="button"
                accessibilityLabel="Choose a venue and slot"
                className="bg-[#1B1D22] p-4 rounded-2xl border border-white/[0.08] flex-row items-center gap-3"
              >
                <Ionicons name="location-outline" size={20} color="#E85D26" />
                <Text className="text-[#FFFFFF] text-sm font-bold flex-1">Choose a venue and slot</Text>
                <Ionicons name="chevron-forward" size={18} color="#E85D26" />
              </Pressable>
            )}
            {formErrors.venue ? (
              <Text accessibilityRole="alert" className="text-[#F4A261] text-xs font-medium mt-2">{formErrors.venue}</Text>
            ) : null}
            {slot ? null : (
              <Pressable
                onPress={() => {
                  setTypesVenue((typing) => !typing);
                  setFormErrors({});
                }}
                accessibilityRole="button"
                className="min-h-[44px] justify-center"
              >
                <Text className="text-[#E85D26] text-xs font-bold">
                  {typesVenue ? "Choose a listed venue instead" : "My venue isn't listed"}
                </Text>
              </Pressable>
            )}
          </View>

          {/* ================================================================= */}
          {/* STEP 4: SCHEDULE, ONLY FOR A TYPED VENUE */}
          {/* ================================================================= */}
          {typesVenue && !slot ? (
          <View className="px-4 mt-6">
            <Text className="text-[#A0A5AD] text-xs font-mono uppercase tracking-wider font-bold mb-2">
              4. Schedule & Duration
            </Text>

            <View className="bg-[#141518]/25 p-4 rounded-2xl border border-white/[0.08] gap-3">
              <Text className="text-[#5C616A] text-[10px] font-mono uppercase font-bold">Match Date</Text>
              <Text className="text-[#FFFFFF] text-sm font-bold">{formatMatchDate(typedDate)}</Text>
              <MonthPicker
                value={typedDate}
                today={pakistanToday()}
                lastDate={addDays(pakistanToday(), 365)}
                onChange={setTypedDate}
              />

              <View className="pt-3 border-t border-white/[0.08] gap-2">
                <Text className="text-[#5C616A] text-[10px] font-mono uppercase font-bold">Start Time, Pakistan time</Text>
                <TimePicker value={typedTime} onChange={setTypedTime} />
                {formErrors.time ? <Text className="text-[#F4A261] text-xs">{formErrors.time}</Text> : null}
              </View>

              {/* Duration Selector */}
              <View className="pt-3 border-t border-white/[0.08] gap-2">
                <Text className="text-[#5C616A] text-[10px] font-mono uppercase font-bold">
                  Estimated Duration
                </Text>
                <View className="flex-row gap-1.5">
                  {["60 Mins", "90 Mins", "120 Mins"].map((dur) => {
                    const isSelected = duration === dur;
                    return (
                      <Pressable
                        key={dur}
                        onPress={() => setDuration(dur)}
                        className={`px-3 py-1.5 rounded-xl border ${
                          isSelected
                            ? "bg-[#E85D26] border-[#E85D26]"
                            : "bg-[#1B1D22] border-white/[0.08]"
                        }`}
                      >
                        <Text
                          className={`text-xs font-mono font-bold ${
                            isSelected ? "text-[#0C0D0E]" : "text-[#A0A5AD]"
                          }`}
                        >
                          {dur}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          </View>
          ) : null}

          {/* ================================================================= */}
          {/* STEP 5: SQUAD CAPACITY & OPEN SLOTS */}
          {/* ================================================================= */}
          <View className="px-4 mt-6">
            <View className="flex-row flex-wrap gap-2 items-center justify-between mb-2">
              <Text className="text-[#A0A5AD] text-xs font-mono uppercase tracking-wider font-bold">
                {step}. Squad Slots & Vacancy
              </Text>
              <ArenaBadge
                label={`${slotsOpen} VACANCIES`}
                variant={slotsOpen === 1 ? "rust" : "olive"}
                size="sm"
              />
            </View>

            <View className="bg-[#141518]/25 p-4 rounded-2xl border border-white/[0.08]">
              {/* Stepper Row: Total Slots */}
              <View className="flex-row items-center justify-between pb-3 border-b border-white/[0.08]">
                <View className="flex-1 pr-3">
                  <Text className="text-[#FFFFFF] text-xs font-black uppercase">
                    Total Squad Capacity
                  </Text>
                  <Text className="text-[#5C616A] text-[10px] mt-0.5">
                    Total players required for match fixture
                  </Text>
                </View>

                <View className="flex-row items-center gap-2">
                  <Pressable
                    onPress={() => handleAdjustTotalSlots(-1)}
                    accessibilityRole="button"
                    accessibilityLabel="Decrease total squad size"
                    className="w-9 h-9 rounded-xl bg-[#1B1D22] items-center justify-center border border-white/[0.08] active:bg-white/5"
                  >
                    <Ionicons name="remove" size={16} color="#FFFFFF" />
                  </Pressable>

                  <View className="w-10 items-center">
                    <Text className="text-[#FFFFFF] text-base font-black font-mono">
                      {totalSlots}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => handleAdjustTotalSlots(1)}
                    accessibilityRole="button"
                    accessibilityLabel="Increase total squad size"
                    className="w-9 h-9 rounded-xl bg-[#1B1D22] items-center justify-center border border-white/[0.08] active:bg-white/5"
                  >
                    <Ionicons name="add" size={16} color="#FFFFFF" />
                  </Pressable>
                </View>
              </View>

              {/* Stepper Row: Open Slots Wanted */}
              <View className="flex-row items-center justify-between pt-3">
                <View className="flex-1 pr-3">
                  <Text className="text-[#FFFFFF] text-xs font-black uppercase">
                    Open Player Slots Wanted
                  </Text>
                  <Text className="text-[#5C616A] text-[10px] mt-0.5">
                    Replacement players discoverable on board
                  </Text>
                </View>

                <View className="flex-row items-center gap-2">
                  <Pressable
                    onPress={() => handleAdjustOpenSlots(-1)}
                    accessibilityRole="button"
                    accessibilityLabel="Decrease open player slots"
                    className="w-9 h-9 rounded-xl bg-[#1B1D22] items-center justify-center border border-white/[0.08] active:bg-white/5"
                  >
                    <Ionicons name="remove" size={16} color="#FFFFFF" />
                  </Pressable>

                  <View className="w-10 items-center">
                    <Text className="text-[#E85D26] text-base font-black font-mono">
                      {slotsOpen}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => handleAdjustOpenSlots(1)}
                    accessibilityRole="button"
                    accessibilityLabel="Increase open player slots"
                    className="w-9 h-9 rounded-xl bg-[#1B1D22] items-center justify-center border border-white/[0.08] active:bg-white/5"
                  >
                    <Ionicons name="add" size={16} color="#FFFFFF" />
                  </Pressable>
                </View>
              </View>

              {formErrors.slotsOpen ? (
                <Text className="text-[#F4A261] text-xs font-medium mt-2">
                  {formErrors.slotsOpen}
                </Text>
              ) : null}

              {/* Visual Breakdown Strip */}
              <View className="mt-4 pt-3 border-t border-white/[0.08]">
                <View className="flex-row flex-wrap gap-2 justify-between text-[11px] font-mono mb-2">
                  <Text className="text-[#A0A5AD] text-xs">
                    Roster Status ({reservedCount} filled + {slotsOpen} open)
                  </Text>
                  <Text className="text-[#E85D26] text-xs font-bold">
                    {Math.round((reservedCount / totalSlots) * 100)}% Ready
                  </Text>
                </View>

                {/* Progress Bar */}
                <View className="h-2 w-full bg-[#1B1D22] rounded-full overflow-hidden flex-row">
                  <View
                    style={{ width: `${(reservedCount / totalSlots) * 100}%` }}
                    className="h-full bg-[#7FD1AE]"
                  />
                  <View
                    style={{ width: `${(slotsOpen / totalSlots) * 100}%` }}
                    className="h-full bg-[#E85D26]"
                  />
                </View>

                <View className="flex-row flex-wrap gap-2 items-center justify-between mt-2.5">
                  <View className="flex-row items-center">
                    <View className="w-2.5 h-2.5 rounded-full bg-[#7FD1AE] mr-1.5" />
                    <Text className="text-[#A0A5AD] text-xs">
                      {reservedCount} Reserved
                    </Text>
                  </View>
                  <View className="flex-row items-center">
                    <View className="w-2.5 h-2.5 rounded-full bg-[#E85D26] mr-1.5" />
                    <Text className="text-[#E85D26] text-xs font-bold">
                      {slotsOpen} Open for Discovery
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </View>

          {/* ================================================================= */}
          {/* STEP 6: SKILL TIER */}
          {/* ================================================================= */}
          <View className="px-4 mt-6">
            <View className="flex-row flex-wrap gap-2 items-center justify-between mb-2">
              <Text className="text-[#A0A5AD] text-xs font-mono uppercase tracking-wider font-bold">
                {step + 1}. Skill Tier Specification
              </Text>
              <ArenaBadge
                label={activeSkillConfig.badge}
                variant={activeSkillConfig.variant}
                size="sm"
              />
            </View>

            <View className="flex-row gap-2">
              {(["beginner", "intermediate", "advanced"] as SkillLevel[]).map(
                (lvl) => {
                  const conf = SKILL_METAS[lvl];
                  const isSelected = skillLevel === lvl;
                  return (
                    <Pressable
                      key={lvl}
                      onPress={() => setSkillLevel(lvl)}
                      className={`flex-1 py-3.5 px-2 rounded-2xl border ${
                        isSelected
                          ? "bg-[#1B1D22] border-[#E85D26] shadow-sm"
                          : "bg-[#141518]/25 border-white/[0.08] active:bg-[#1B1D22]"
                      }`}
                    >
                      <View className="flex-row flex-wrap gap-2 items-center justify-between mb-1">
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                          className={`text-[11px] font-black uppercase shrink ${
                            isSelected ? "text-[#E85D26]" : "text-[#FFFFFF]"
                          }`}
                        >
                          {conf.label}
                        </Text>
                      </View>
                      <Text className="text-[#5C616A] text-[10px] leading-3 mt-0.5">
                        {conf.subtitle}
                      </Text>
                    </Pressable>
                  );
                },
              )}
            </View>
          </View>

          {/* ================================================================= */}
          {/* STEP 7: RECREATIONAL SPLIT & NOTES */}
          {/* ================================================================= */}
          <View className="px-4 mt-6">
            <Text className="text-[#A0A5AD] text-xs font-mono uppercase tracking-wider font-bold mb-2">
              {step + 2}. Split & Details
            </Text>

            <View className="bg-[#141518]/25 p-4 rounded-2xl border border-white/[0.08] gap-3">
              {/* Fee per player */}
              <View>
                <View className="flex-row flex-wrap gap-2 items-center justify-between mb-1.5">
                  <Text className="text-[#5C616A] text-[10px] font-mono uppercase font-bold">
                    Pitch Fee Per Player
                  </Text>
                  <Text className="text-[#5C616A] text-[9px] font-mono">
                    On-Site Split Only
                  </Text>
                </View>
                <TextInput
                  value={feePerPlayer}
                  onChangeText={setFeePerPlayer}
                  placeholder="e.g. Rs. 450 or Free"
                  placeholderTextColor="#5C616A"
                  className="text-[#FFFFFF] text-sm font-bold bg-[#1B1D22] p-3 rounded-xl border border-white/[0.08] mb-1"
                />
                <Text className="text-[#5C616A] text-[10px] leading-3.5">
                  Recreational venue cost sharing. Collected directly at ground
                  — no in-app billing.
                </Text>
              </View>

              {/* Match Description */}
              <View className="pt-3 border-t border-white/[0.08]">
                <Text className="text-[#5C616A] text-[10px] font-mono uppercase mb-1.5 font-bold">
                  Match Description & Requirements
                </Text>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  multiline
                  numberOfLines={2}
                  placeholder="Notes about footwear, bibs, squad expectations..."
                  placeholderTextColor="#5C616A"
                  className="text-[#FFFFFF] text-xs leading-4 bg-[#1B1D22] p-3 rounded-xl border border-white/[0.08] min-h-[50px]"
                />
              </View>

              {/* Venue / Parking Notes */}
              <View className="pt-3 border-t border-white/[0.08]">
                <Text className="text-[#5C616A] text-[10px] font-mono uppercase mb-1.5 font-bold">
                  Venue Arrival Notes
                </Text>
                <TextInput
                  value={venueNotes}
                  onChangeText={setVenueNotes}
                  placeholder="e.g. Meet by pitch 1 entrance; changing rooms on left"
                  placeholderTextColor="#5C616A"
                  className="text-[#FFFFFF] text-xs leading-4 bg-[#1B1D22] p-3 rounded-xl border border-white/[0.08]"
                />
              </View>
            </View>
          </View>

          {/* ================================================================= */}
          {/* WEATHER OUTLOOK ADVISORY */}
          {/* ================================================================= */}
          <View className="px-4 mt-6">
            <WeatherOutlookCard
              weather={weather}
              loading={weatherLoading}
              timeContext={formatMatchWhen(date, time)}
              sport={sport}
            />
          </View>

          {/* ================================================================= */}
          {/* CTA BAR */}
          {/* ================================================================= */}
          <View className="px-4 mt-6">
            {formErrors.submit ? (
              <View className="mb-3 p-3 bg-[#F4A261]/10 border border-[#F4A261]/30 rounded-xl">
                <Text className="text-[#F4A261] text-xs font-bold uppercase tracking-wider mb-0.5">
                  Fixture Creation Failed
                </Text>
                <Text className="text-[#FFFFFF] text-xs leading-4">
                  {formErrors.submit}
                </Text>
                <Text className="text-[#A0A5AD] text-[10px] mt-1">
                  Your form values are preserved — review and retry.
                </Text>
              </View>
            ) : null}

            <PrimaryButton
              title={
                isSubmitting ? "SCHEDULING FIXTURE..." : "CREATE MATCH FIXTURE"
              }
              variant="primary"
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={handlePublishMatch}
            />

            <Text className="text-[#5C616A] text-xs text-center mt-2.5">
              Configured fixture validates squad requirements and slots
              according to Maidaan standards.
            </Text>
          </View>
        </ThemedScroll>

        {pickingSlot ? (
          <SlotPickerModal
            sport={sport}
            onClose={() => setPickingSlot(false)}
            onChoose={(venue, { court, slots }) => {
              setSlot({
                courtId: court.id, starts: slots.map((item) => item.startsAt), startsAt: slots[0].startsAt, endsAt: slots[slots.length - 1].endsAt,
                price: slotsTotal(slots), sport: court.sport,
                venueName: venue.name, courtName: court.name, location: venue.location, area: venue.areaLabel,
              });
              setTypesVenue(false);
              setFormErrors({});
              setPickingSlot(false);
            }}
          />
        ) : null}

        <Modal
          visible={askToBecomeCaptain}
          transparent
          animationType="fade"
          onRequestClose={() => setAskToBecomeCaptain(false)}
        >
          <View className="flex-1 bg-black/80 items-center justify-center p-5">
            <View
              accessibilityRole="alert"
              accessibilityLabel="Become a captain"
              style={{ backgroundColor: "#141518", gap: 16 }}
              className="w-full max-w-sm rounded-2xl p-5 border border-white/[0.12]"
            >
              <Text className="text-[#FFFFFF] text-lg font-bold">Become a captain?</Text>
              <Text style={{ color: "#D4D7DC" }} className="text-sm leading-5">
                Creating a match will make you its captain. You'll manage the
                team, requests and match details.
              </Text>
              <View className="flex-row" style={{ gap: 10 }}>
                <View className="flex-1">
                  <PrimaryButton
                    title="Cancel"
                    variant="outline"
                    disabled={isSubmitting}
                    onPress={() => setAskToBecomeCaptain(false)}
                  />
                </View>
                <View className="flex-1">
                  <PrimaryButton title="OK" loading={isSubmitting} disabled={isSubmitting} onPress={handleBecomeCaptain} />
                </View>
              </View>
            </View>
          </View>
        </Modal>

        {/* ================================================================= */}
        {/* SUCCESS MODAL */}
        {/* ================================================================= */}
        <Modal
          visible={showSuccessModal}
          transparent
          animationType="fade"
          onRequestClose={() => {
            setShowSuccessModal(false);
            handleResetForm();
          }}
        >
          <View className="flex-1 bg-[#0C0D0E]/85">
          <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
            <View className="w-full max-w-sm bg-[#141518] rounded-2xl p-6 border border-white/[0.12]">
              <View className="w-12 h-12 rounded-xl bg-[#E85D26] items-center justify-center mb-3">
                <Ionicons name="checkmark-sharp" size={26} color="#0C0D0E" />
              </View>

              <ArenaBadge label="MATCH SCHEDULED" variant="olive" size="sm" className="self-start" />

              <Text className="text-[#FFFFFF] text-lg font-black uppercase tracking-tight mt-2">
                Fixture Created
              </Text>

              <Text className="text-[#A0A5AD] text-xs leading-4 mt-1">
                Your match is now open for player discovery on the Maidaan
                board.
              </Text>

              {/* Fixture Summary Card */}
              {createdFixture ? (
                <View className="my-5 p-3.5 bg-[#1B1D22] rounded-xl border border-white/[0.08]">
                  <Text
                    className="text-[#FFFFFF] text-xs font-black uppercase"
                    numberOfLines={1}
                  >
                    {createdFixture.title}
                  </Text>

                  <View className="flex-row items-center justify-between gap-2 mt-2 pt-2 border-t border-white/[0.08]">
                    <Text className="text-[#A0A5AD] text-xs flex-1">
                      {formatMatchWhen(createdFixture.date, createdFixture.time)}
                    </Text>
                    <ArenaBadge
                      label={`${createdFixture.slotsOpen} OPEN`}
                      variant={
                        createdFixture.slotsOpen === 1 ? "rust" : "olive"
                      }
                      size="sm"
                    />
                  </View>

                  <Text
                    className="text-[#5C616A] text-xs mt-1"
                    numberOfLines={1}
                  >
                    {createdFixture.groundName}
                  </Text>
                </View>
              ) : null}

              {/* Action Buttons */}
              <View className="gap-3">
                <PrimaryButton
                  title="VIEW MATCH DETAILS"
                  variant="primary"
                  onPress={() => {
                    const matchId = createdFixture?.id;
                    setShowSuccessModal(false);
                    handleResetForm();
                    if (matchId) {
                      // Going back must not return to a form for a slot that is now taken.
                      if (slot) router.replace(`/match/${matchId}`);
                      else router.push(`/match/${matchId}`);
                    }
                  }}
                />

                <PrimaryButton
                  title="RETURN TO CAPTAIN DESK"
                  variant="outline"
                  onPress={() => {
                    setShowSuccessModal(false);
                    handleResetForm();
                    router.replace("/captain/dashboard");
                  }}
                />

                <PrimaryButton
                  title="CREATE ANOTHER"
                  variant="secondary"
                  onPress={() => {
                    setShowSuccessModal(false);
                    handleResetForm();
                  }}
                />
              </View>
            </View>
          </ScrollView>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    </ThemedScreen>
  );
}
