import { Sport, CourtStatus } from "./index";
export const SPORTS: Sport[] = ["cricket", "football", "padel", "badminton"];
export const FORMATS: Record<Sport, string[]> = {
  cricket: ["Net practice", "Tape-ball", "Hard-ball", "Indoor cricket"],
  football: ["5-a-side", "7-a-side", "11-a-side", "Futsal"],
  padel: ["Singles", "Doubles"],
  badminton: ["Singles", "Doubles"],
};
export interface PlayingSpace {
  id: string;
  name: string;
  sport: Sport;
  status: CourtStatus;
  areaName: string;
  playFormat: string;
  surface: string;
  isIndoor: boolean;
  playerCapacity: number | null;
  photoUrls: string[];
  /** For one hour. Null while the owner has not set it. */
  price: number | null;
  /** The owner sees these. Players only ever get approved courts. */
  approvalStatus: ApprovalStatus;
  approvalNote: string | null;
}
export type ApprovalStatus = "DRAFT" | "PENDING" | "CHANGES_NEEDED" | "APPROVED" | "REJECTED";
export const APPROVAL_LABELS: Record<ApprovalStatus, string> = {
  DRAFT: "Draft", PENDING: "Pending", CHANGES_NEEDED: "Changes needed", APPROVED: "Approved", REJECTED: "Rejected",
};
export type SetupStep = "DETAILS" | "COURTS" | "HOURS" | "REVIEW";
export interface VenueSetup {
  status: ApprovalStatus;
  /** The admin's reason. */
  note: string | null;
  missing: { step: SetupStep; message: string }[];
  /** The venue or one of its courts is not approved and not waiting. */
  needsApproval: boolean;
  courts: { id: string; name: string; sport: Sport; status: ApprovalStatus; note: string | null }[];
}
export interface VenueSlot {
  id: string;
  courtId: string;
  startsAt: string;
  endsAt: string;
  price: number;
  status: "AVAILABLE" | "UNAVAILABLE";
  updatedAt?: string;
  bookingEnabled: boolean;
  paymentPolicy: "FULL_ONLY" | "FULL_OR_ADVANCE";
  advancePercent: number;
  cancelBeforeHours: number;
  cancellationRefund: "FULL" | "KEEP_ADVANCE";
}
export interface Venue {
  cityId?: string;
  areaId?: string;
  subAreaId?: string;
  cityName?: string;
  areaLabel?: string;
  id: string;
  /** The owner's user id, for messages. One owner can have several venues. */
  ownerId?: string;
  name: string;
  location: string;
  contactNumber: string;
  sports: Sport[];
  isVerified: boolean;
  /** Seeded venue: the app says its prices and times are not real. */
  demoListing?: boolean;
  latitude: number | null;
  longitude: number | null;
  description: string;
  photoUrls: string[];
  spaces: PlayingSpace[];
  slots: VenueSlot[];
}
export type VenueInput = Pick<Venue, "name" | "location" | "contactNumber" | "description" | "latitude" | "longitude" | "photoUrls" | "cityId" | "areaId" | "subAreaId">;
export type SpaceInput = Omit<PlayingSpace, "id" | "approvalStatus" | "approvalNote">;
export function slotLabel(slot: VenueSlot) {
  const options = { timeZone: "Asia/Karachi" };
  return `${new Date(slot.startsAt).toLocaleDateString("en-GB", options)} · ${new Date(slot.startsAt).toLocaleTimeString("en-GB", { ...options, hour: "2-digit", minute: "2-digit" })}–${new Date(slot.endsAt).toLocaleTimeString("en-GB", { ...options, hour: "2-digit", minute: "2-digit" })}`;
}
