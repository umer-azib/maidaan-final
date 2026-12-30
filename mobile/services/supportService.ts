import { api } from "./api";
import { responseData } from "./venueService";
import type { Role } from "../types";

export type SupportType = "PROBLEM" | "SUGGESTION" | "QUESTION" | "BOOKING_VENUE";
export type SupportStatus = "NEW" | "IN_PROGRESS" | "RESOLVED";
export const SUPPORT_TYPES: Record<SupportType, string> = { PROBLEM: "Problem", SUGGESTION: "Suggestion", QUESTION: "Question", BOOKING_VENUE: "Booking or Venue" };
export const SUPPORT_STATUSES: Record<SupportStatus, string> = { NEW: "New", IN_PROGRESS: "In progress", RESOLVED: "Resolved" };

export interface SupportQuery {
  id: string;
  type: SupportType;
  subject: string;
  status: SupportStatus;
  roles: Role[];
  hasScreenshot: boolean;
  createdAt: string;
  /** Sent only to admins in the list. */
  senderName: string | null;
}
export interface SupportListItem extends SupportQuery {
  replyCount: number;
}
export interface SupportDetails extends SupportQuery {
  message: string;
  isMine: boolean;
  /** Works for ten minutes. */
  screenshotUrl: string | null;
  replies: { id: string; body: string; createdAt: string }[];
}

export const supportService = {
  async send(query: { type: SupportType; subject: string; message: string; screenshot?: string }) {
    return responseData(await api.post<{ id: string }>("/api/support", query));
  },
  async mine() {
    return responseData(await api.get<{ queries: SupportListItem[] }>("/api/support")).queries;
  },
  async details(id: string) {
    return responseData(await api.get<{ query: SupportDetails }>(`/api/support/${id}`)).query;
  },
  async inbox(filters: { type: string; role: string; status: string }) {
    return responseData(await api.get<{ queries: SupportListItem[] }>(`/api/admin/support?${new URLSearchParams(filters)}`)).queries;
  },
  async answer(id: string, change: { status?: SupportStatus; reply?: string }) {
    return responseData(await api.patch<{ success: boolean }>(`/api/admin/support/${id}`, change));
  },
};
