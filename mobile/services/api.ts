import { resolveBackendUrl } from '../utils/backendUrl';
import Constants from 'expo-constants';
import { AuthStorage } from './storage';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useVenueStore } from '../store/useVenueStore';
import { useScreenLoadingStore } from '../store/useScreenLoadingStore';

export interface ApiResponse<T = unknown> {
  data?: T;
  error?: string;
  /** Which server rule refused the request, for example MATCH_FULL. */
  code?: string;
  /** The whole error answer, for the few errors that carry a list. */
  details?: unknown;
  status: number;
}

/**
 * Dynamically extract dev host IP from Expo debugger host / hostUri.
 * This guarantees the mobile app always talks to the machine serving the Expo bundle,
 * regardless of whether the user is on home Wi-Fi, mobile hotspot, or campus network.
 */
export const getDevHost = (): string | null => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest?.debuggerHost ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost;
  if (hostUri) {
    const ip = hostUri.split(':')[0];
    if (ip && ip !== 'localhost' && ip !== '127.0.0.1') {
      return ip;
    }
  }
  return null;
};

export const getBaseUrl = (): string => {
  return resolveBackendUrl(process.env.EXPO_PUBLIC_API_URL, typeof window !== 'undefined' ? window.location : undefined, getDevHost(), typeof __DEV__ !== 'undefined' && __DEV__);
};

class ApiClient {
  getBaseUrl(): string {
    return getBaseUrl();
  }

  private async getHeaders(customHeaders?: Record<string, string>, expectedUserId?: string): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...customHeaders,
    };

    let token: string | null = null;
    let sessionUserId: string | undefined;
    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase.auth.getSession();
        if (data?.session?.access_token) {
          token = data.session.access_token;
          sessionUserId = data.session.user?.id;
        }
      } catch {
        // ignore
      }
    }

    if (expectedUserId && sessionUserId !== expectedUserId) {
      throw new Error('Your account changed. Please reopen this conversation.');
    }
    if (!token) {
      token = await AuthStorage.getToken();
    }

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
  }

  async request<T>(
    endpoint: string,
    options: {
      method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
      body?: unknown;
      headers?: Record<string, string>;
      _isRetry?: boolean;
      _loadingRoute?: string;
      expectedUserId?: string;
    } = {}
  ): Promise<ApiResponse<T>> {
    const method = options.method || 'GET';
    const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const baseUrl = this.getBaseUrl();
    const url = `${baseUrl}${path}`;
    const loadingRoute = options._loadingRoute ?? useScreenLoadingStore.getState().currentRoute();
    const finishLoading = useScreenLoadingStore.getState().begin(loadingRoute);

    // Use AbortController timeout to guarantee requests never hang mobile UI indefinitely
    const controller = new AbortController();
    // Concierge can classify first, then try both coaching providers.
    const defaultTimeoutMs = path.startsWith('/api/coach/') || path.startsWith('/api/agent/') ? 65000 : path.includes('/checkout') ? 70000 : path === '/api/hub/photos' || path === '/api/profile/player/photo' ? 25000 : 15000;
    // A free hosted server can take longer to wake after being idle.
    const configuredTimeoutMs = Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS);
    const timeoutMs = Number.isFinite(configuredTimeoutMs) && configuredTimeoutMs >= 1000
      ? Math.max(defaultTimeoutMs, Math.min(configuredTimeoutMs, 120000))
      : defaultTimeoutMs;
    // The limit covers the session check too: a sign-in refresh that never answers must not block the screen.
    let expire: (reason: unknown) => void = () => {};
    const expired = new Promise<never>((_resolve, reject) => { expire = reject; });
    const timer = setTimeout(() => {
      controller.abort();
      expire({ name: 'AbortError' });
    }, timeoutMs);

    const send = async (): Promise<ApiResponse<T>> => {
      const headers = await this.getHeaders(options.headers, options.expectedUserId);
      if (path.startsWith('/api/hub/') && !headers['X-Venue-Id']) {
        // Hub owners can run several venues; the server checks that this one is theirs.
        const { selected } = useVenueStore.getState();
        const userId = selected && (await supabase.auth.getSession()).data.session?.user?.id;
        if (selected && selected.userId === userId) headers['X-Venue-Id'] = selected.venueId;
      }
      const config: RequestInit = {
        method,
        headers,
        signal: controller.signal,
      };

      if (options.body !== undefined && method !== 'GET') {
        config.body = JSON.stringify(options.body);
      }

      const res = await fetch(url, config);
      const status = res.status;

      // Handle 401 with a single session refresh attempt if not already retried
      if (status === 401 && !options._isRetry) {
        try {
          const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
          if (!refreshError && refreshData?.session?.access_token) {
            clearTimeout(timer); // The second try has its own limit.
            return await this.request<T>(endpoint, {
              ...options,
              _isRetry: true,
              _loadingRoute: loadingRoute,
            });
          }
        } catch {
          // Refresh failed
        }
      }

      let json: unknown = null;
      try {
        json = await res.json();
      } catch {
        json = null;
      }

      if (!res.ok) {
        const record = json as Record<string, unknown> | null;
        const errorMsg =
          (typeof record?.error === 'string' ? record.error : undefined) ||
          (typeof record?.message === 'string' ? record.message : undefined) ||
          `Request failed with status code ${status}`;
        return {
          status,
          error: errorMsg,
          code: typeof record?.code === 'string' ? record.code : undefined,
          details: json,
        };
      }

      return {
        status,
        data: json as T,
      };
    };

    try {
      return await Promise.race([send(), expired]);
    } catch (err: unknown) {
      const isAbort = (err as any)?.name === 'AbortError';
      return {
        status: 0,
        error: isAbort
          ? 'Network request timed out. Please check that the backend server is reachable.'
          : (err instanceof Error ? err.message : undefined) ||
            'Network connection error. Please verify your connection to the Maidaan backend.',
      };
    } finally {
      clearTimeout(timer);
      finishLoading();
    }
  }

  /** Sends a large body and reports how much of it has arrived, from 0 to 1. fetch cannot do that. */
  async upload<T>(endpoint: string, body: unknown, onProgress: (share: number) => void): Promise<ApiResponse<T>> {
    try {
      const headers = await this.getHeaders();
      return await new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', this.getBaseUrl() + endpoint);
        xhr.timeout = 60_000;
        for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
        xhr.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
        xhr.onload = () => {
          let json: any = null;
          try {
            json = JSON.parse(xhr.responseText);
          } catch {}
          resolve(xhr.status < 300 && json ? { status: xhr.status, data: json as T } : { status: xhr.status, error: json?.error || 'The upload failed. Please try again.' });
        };
        xhr.onerror = () => resolve({ status: 0, error: 'The upload stopped. Check your connection and try again.' });
        xhr.ontimeout = () => resolve({ status: 0, error: 'The upload took too long. Please try again.' });
        xhr.send(JSON.stringify(body));
      });
    } catch (err) {
      return { status: 0, error: (err as Error).message };
    }
  }

  get<T>(endpoint: string, headers?: Record<string, string>): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'GET', headers });
  }

  /** Loads data; `quiet` is for live updates, which must not cover the screen with a loader. */
  load<T>(endpoint: string, quiet = false, headers?: Record<string, string>): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'GET', headers, ...(quiet ? { _loadingRoute: 'background' } : {}) });
  }

  post<T, B = unknown>(endpoint: string, body?: B, headers?: Record<string, string>): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'POST', body, headers });
  }

  put<T, B = unknown>(endpoint: string, body?: B, headers?: Record<string, string>): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'PUT', body, headers });
  }

  delete<T>(endpoint: string, headers?: Record<string, string>): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'DELETE', headers });
  }

  patch<T, B = unknown>(endpoint: string, body?: B, headers?: Record<string, string>): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'PATCH', body, headers });
  }
}

export const api = new ApiClient();
