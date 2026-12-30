import { api, ApiResponse } from './api';
import { normalizeHubVerification } from '../utils/hubVerification';
import {
  HubVerificationRequest,
  HubVerificationStatus,
  AdminReport,
  ReportCategory,
  ReportStatus,
  AdminDashboardSummary,
  AdminHubListItem,
  Sport,
} from '../types';
import type { OpeningHours } from '../types/calendar';
import type { ApprovalStatus, PlayingSpace, Venue } from '../types/venue';

export interface ReviewDecision {
  decision: 'APPROVED' | 'CHANGES_NEEDED' | 'REJECTED';
  /** The reason, unless it is approved. */
  note: string | null;
}
export interface VenueReview {
  request: HubVerificationRequest;
  version: string;
  missing: { step: string; message: string }[];
  venue: Pick<Venue, 'id' | 'name' | 'location' | 'latitude' | 'longitude' | 'contactNumber' | 'description' | 'photoUrls' | 'sports'> & {
    areaLabel: string; areaId: string | null; subAreaId: string | null; status: ApprovalStatus; note: string | null; demoListing: boolean;
  };
  owner: { id: string; name: string; email: string; phone: string | null; accountStatus: string; joinedAt: string; venues: number };
  courts: (Pick<PlayingSpace, 'id' | 'name' | 'sport' | 'price' | 'photoUrls' | 'areaName' | 'playFormat' | 'surface' | 'isIndoor' | 'playerCapacity'> & {
    status: ApprovalStatus; note: string | null; hours: OpeningHours[] | null;
  })[];
  hours: OpeningHours[];
  closedDates: { date: string; reason: string }[];
}

export interface HubVerificationFilters {
  status?: HubVerificationStatus;
}

export interface ReportFilters {
  status?: ReportStatus;
  category?: ReportCategory;
}

export interface AdminHubFilters {
  status?: string;
  sport?: Sport;
}

export const adminService = {
  /**
   * GET /api/admin/dashboard
   * Consolidated operational metrics for Admin Control Center.
   */
  async getDashboardSummary(): Promise<ApiResponse<AdminDashboardSummary>> {
    return api.get<AdminDashboardSummary>('/api/admin/dashboard');
  },

  /**
   * GET /api/admin/hubs
   * List all registered hubs with verification details.
   */
  async getHubs(
    filters?: AdminHubFilters
  ): Promise<ApiResponse<{ hubs: AdminHubListItem[] }>> {
    const params = new URLSearchParams();
    if (filters?.status && filters.status !== 'ALL') {
      params.append('status', filters.status);
    }
    if (filters?.sport) {
      params.append('sport', filters.sport);
    }
    const query = params.toString();
    const endpoint = `/api/admin/hubs${query ? `?${query}` : ''}`;
    return api.get<{ hubs: AdminHubListItem[] }>(endpoint);
  },

  /**
   * GET /api/admin/hub-verifications
   * List all hub verification requests, optionally filtered by status.
   */
  async getHubVerifications(
    filters?: HubVerificationFilters
  ): Promise<ApiResponse<{ requests: HubVerificationRequest[] }>> {
    let endpoint = '/api/admin/hub-verifications';
    if (filters?.status) {
      endpoint += `?status=${encodeURIComponent(filters.status)}`;
    }
    const result = await api.get<{ requests: HubVerificationRequest[] }>(endpoint);
    return result.data ? {...result, data: {requests: result.data.requests.map(normalizeHubVerification)}} : result;
  },

  /** Everything the owner sent, for one request. */
  getVenueReview(id: string): Promise<ApiResponse<VenueReview>> {
    return api.load<VenueReview>(`/api/admin/hub-verifications/${id}`, true);
  },

  /** `version` makes sure the admin decides on what they read, not on something the owner changed since. */
  reviewVenue(
    id: string,
    review: { version: string; venue: ReviewDecision | null; courts: (ReviewDecision & { id: string })[] },
  ): Promise<ApiResponse<{ request: HubVerificationRequest }>> {
    return api.patch(`/api/admin/hub-verifications/${id}`, review);
  },

  /**
   * GET /api/admin/reports
   * List community reports, optionally filtered by status and category.
   */
  async getReports(
    filters?: ReportFilters
  ): Promise<ApiResponse<{ reports: AdminReport[] }>> {
    const params = new URLSearchParams();
    if (filters?.status) {
      params.append('status', filters.status);
    }
    if (filters?.category) {
      params.append('category', filters.category);
    }
    const query = params.toString();
    const endpoint = `/api/admin/reports${query ? `?${query}` : ''}`;
    return api.get<{ reports: AdminReport[] }>(endpoint);
  },

  /**
   * GET /api/admin/reports/:id
   * Fetch single community report details.
   */
  async getReportById(
    id: string
  ): Promise<ApiResponse<{ report: AdminReport }>> {
    return api.get<{ report: AdminReport }>(`/api/admin/reports/${id}`);
  },

  /**
   * PATCH /api/admin/reports/:id
   * Review a community report: RESOLVE, DISMISS, or FOLLOW_UP.
   */
  async reviewReport(
    id: string,
    action: 'RESOLVE' | 'DISMISS' | 'FOLLOW_UP',
    adminNote?: string
  ): Promise<ApiResponse<{ report: AdminReport }>> {
    return api.patch<{ report: AdminReport }>(`/api/admin/reports/${id}`, {
      action,
      adminNote: adminNote ? adminNote.trim() : undefined,
    });
  },
};
