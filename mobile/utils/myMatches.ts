import type { JoinRequest } from "../services/joinRequestService";
import type { MatchInvite, MyMatch } from "../services/matchLifecycleService";

export type MyMatchTab = "upcoming" | "requests" | "history";
export interface MyMatchRow {
  matchId: string;
  title: string;
  venueName: string;
  date: string;
  startTime: string;
  status: string;
  isCaptain: boolean;
  action: "LEAVE" | "CANCEL_REQUEST" | "ANSWER_INVITE" | "SEE_REQUESTS" | null;
  /** The request or invite the action is about. */
  actionId?: string;
}

const ENDED_REQUEST: Partial<Record<JoinRequest["status"], string>> = {
  REJECTED: "Not accepted",
  DECLINED: "Invite declined",
  LEFT: "You left",
};
const startOf = ({ date, startTime }: { date: string; startTime: string }): number =>
  // Match times are Pakistan time.
  Date.parse(`${date}T${startTime.slice(0, 5)}:00+05:00`);

/** Sorts someone's matches, requests and invites into the three tabs. Each match appears once. */
export function sortMyMatches(
  { matches, requests, invites }: { matches: MyMatch[]; requests: JoinRequest[]; invites: MatchInvite[] },
  now: number,
): Record<MyMatchTab, MyMatchRow[]> {
  const today = new Date(now + 5 * 3_600_000).toISOString().slice(0, 10);
  const tabs: Record<MyMatchTab, MyMatchRow[]> = { upcoming: [], requests: [], history: [] };
  const seen = new Set<string>();

  for (const match of matches) {
    seen.add(match.id);
    const row = { matchId: match.id, title: match.title, venueName: match.venueName, date: match.date, startTime: match.startTime, isCaptain: match.isCaptain };
    const closed = match.status === "CANCELLED" ? "Cancelled" : match.status === "COMPLETED" ? "Completed" : match.started && match.date < today ? "Ended" : null;
    if (closed) tabs.history.push({ ...row, status: closed, action: null });
    else if (match.started) tabs.upcoming.push({ ...row, status: "Started", action: null });
    else if (match.isCaptain) tabs.upcoming.push({ ...row, status: match.status === "FULL" ? "Full" : "Open", action: "SEE_REQUESTS" });
    else tabs.upcoming.push({ ...row, status: "You're in", action: "LEAVE" });
  }
  for (const invite of invites) {
    if (seen.has(invite.matchId)) continue;
    seen.add(invite.matchId);
    tabs.requests.push({
      matchId: invite.matchId, title: invite.matchTitle, venueName: invite.venueName, date: invite.date, startTime: invite.startTime,
      isCaptain: false, status: "Invited", action: "ANSWER_INVITE", actionId: invite.id,
    });
  }
  // The newest request says how things stand with a match.
  for (const request of [...requests].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))) {
    if (seen.has(request.matchId)) continue;
    seen.add(request.matchId);
    const row = {
      matchId: request.matchId, title: request.matchTitle ?? "Match", venueName: request.venueName ?? "",
      date: request.date ?? "", startTime: request.startTime ?? "", isCaptain: false,
    };
    if (request.status === "PENDING" && !(startOf(row) <= now)) tabs.requests.push({ ...row, status: "Waiting", action: "CANCEL_REQUEST", actionId: request.id });
    else tabs.history.push({ ...row, status: request.status === "PENDING" ? "No answer" : ENDED_REQUEST[request.status] ?? "Request ended", action: null });
  }

  const time = (row: MyMatchRow) => startOf(row) || 0;
  tabs.upcoming.sort((a, b) => time(a) - time(b));
  tabs.requests.sort((a, b) => time(a) - time(b));
  tabs.history.sort((a, b) => time(b) - time(a));
  return tabs;
}
