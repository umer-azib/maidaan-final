import { api, ApiResponse } from "./api";
import { ApprovalStatus, Venue, VenueInput, VenueSetup, SpaceInput } from "../types/venue";
export function responseData<T>(response: ApiResponse<T>): T {
  if (response.error || !response.data)
    throw new Error(response.error || "No data returned. Please retry.");
  return response.data;
}
export interface OwnedVenue {
  id: string;
  name: string;
  isVerified: boolean;
  status: ApprovalStatus;
}
export const venueService = {
  async mine() {
    return responseData(await api.get<{ venues: OwnedVenue[] }>("/api/hub/venues")).venues;
  },
  async addVenue(input: VenueInput) {
    return responseData(await api.post<{ hub: Venue }>("/api/hub/venues", input)).hub;
  },
  /** `areas` holds ids of main areas and sub-areas. */
  async browse(sport = "", search = "", areas: string[] = []) {
    return responseData(
      await api.get<{ hubs: Venue[] }>(
        `/api/hubs?${new URLSearchParams({ ...(sport ? { sport } : {}), ...(search ? { search } : {}), ...(areas.length ? { areas: areas.join("|") } : {}) })}`,
      ),
    ).hubs;
  },
  /** Approved venues with a court for the sport, in any of these areas. The screen shows its own loading state. */
  async inAreas(sport = "", areas: string[] = []) {
    const query = new URLSearchParams({ ...(sport ? { sport } : {}), ...(areas.length ? { areas: areas.join("|") } : {}) });
    return responseData(await api.load<{ hubs: Venue[] }>(`/api/hubs?${query}`, true)).hubs;
  },
  async details(id: string) {
    return responseData(
      await api.get<{ hub: Venue }>(`/api/hubs/${encodeURIComponent(id)}`),
    ).hub;
  },
  async own() {
    return responseData(await api.get<{ hub: Venue }>("/api/hub/venue")).hub;
  },
  async saveVenue(input: VenueInput) {
    return responseData(await api.put<{ hub: Venue }>("/api/hub/venue", input))
      .hub;
  },
  /** The courts of any of the owner's venues, whichever one is selected. */
  async courtsOf(venueId: string) {
    return responseData(await api.load<{ hub: Venue }>("/api/hub/venue", true, { "X-Venue-Id": venueId })).hub.spaces;
  },
  /** Approval status and what is still missing. */
  async setup() {
    return responseData(await api.load<VenueSetup>("/api/hub/verification", true));
  },
  async submit() {
    return responseData(await api.post<VenueSetup>("/api/hub/verification-request"));
  },
  async saveSpace(input: SpaceInput, id?: string) {
    return responseData(
      await api.request(`/api/hub/spaces${id ? `/${id}` : ""}`, {
        method: id ? "PUT" : "POST",
        body: input,
      }),
    );
  },
  async deleteSpace(id: string) {
    return responseData(await api.delete(`/api/hub/spaces/${id}`));
  },
  async uploadPhoto(base64: string, onProgress: (share: number) => void) {
    return responseData(
      await api.upload<{ url: string }>("/api/hub/photos", { base64 }, onProgress),
    ).url;
  },
};
