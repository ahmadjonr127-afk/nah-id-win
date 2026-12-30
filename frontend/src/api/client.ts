import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "../stores/useAuthStore";
import { handleStaticFallback, isHtmlPayload } from "./staticFallback";

const configuredBaseURL = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
const baseURL = configuredBaseURL || "/api/v1";

// Detect static Netlify hosting with no separate backend configured so we avoid noisy 404s.
let staticMode =
  !configuredBaseURL &&
  typeof window !== "undefined" &&
  /\.netlify\.app$/i.test(window.location.hostname);

export function isStaticShowcaseMode(): boolean {
  return staticMode;
}

export const api = axios.create({
  baseURL,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = useAuthStore.getState().accessToken;
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (staticMode) {
    config.adapter = () => handleStaticFallback(config);
  }
  return config;
});

// Single shared refresh promise for concurrent 401 responses (per TZ Section 11)
let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (staticMode) {
    useAuthStore.getState().clearSession();
    return null;
  }
  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${baseURL}/auth/refresh`, {}, { withCredentials: true })
      .then((res) => {
        const ct = String(res.headers?.["content-type"] || "");
        if (isHtmlPayload(res.data, ct) || !res.data?.access_token || !res.data?.user) {
          staticMode = true;
          useAuthStore.getState().clearSession();
          return null;
        }
        const { access_token, user } = res.data;
        useAuthStore.getState().setSession(access_token, user);
        return access_token as string;
      })
      .catch((err: AxiosError) => {
        const ct = String(err.response?.headers?.["content-type"] || "");
        if (err.response && isHtmlPayload(err.response.data, ct)) {
          staticMode = true;
        }
        useAuthStore.getState().clearSession();
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (response) => {
    const ct = String(response.headers?.["content-type"] || "");
    if (!configuredBaseURL && isHtmlPayload(response.data, ct)) {
      staticMode = true;
      return handleStaticFallback(response.config);
    }
    return response;
  },
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (!original) return Promise.reject(error);

    // If a static host returns an HTML 404/405 for /api/v1/*, seamlessly switch to static snapshot
    const ct = String(error.response?.headers?.["content-type"] || "");
    if (!configuredBaseURL && !staticMode && error.response && isHtmlPayload(error.response.data, ct)) {
      staticMode = true;
      return handleStaticFallback(original);
    }

    const url = original.url || "";
    const skipRefresh =
      staticMode ||
      url.includes("/auth/login") ||
      url.includes("/auth/register") ||
      url.includes("/auth/refresh") ||
      url.includes("/auth/logout");

    if (error.response?.status === 401 && !original._retry && !skipRefresh) {
      original._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        original.headers = original.headers || {};
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      }
    }
    return Promise.reject(error);
  }
);
