import { request } from "../lib/api";
import type { AuthResponse, MessageResponse, ProvidersResponse, UserDto } from "../lib/types";

export const authApi = {
  providers: () => request<ProvidersResponse>("/api/auth/providers"),

  register: (userName: string, email: string, password: string) =>
    request<MessageResponse>("/api/auth/register", {
      method: "POST",
      body: { userName, email, password },
    }),

  login: (login: string, password: string) =>
    request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: { login, password },
    }),

  logout: () => request<MessageResponse>("/api/auth/logout", { method: "POST" }),

  confirmEmail: (userId: string, token: string) =>
    request<MessageResponse>("/api/auth/confirm-email", {
      method: "POST",
      body: { userId, token },
    }),

  resendConfirmation: (email: string) =>
    request<MessageResponse>("/api/auth/resend-confirmation", {
      method: "POST",
      body: { email },
    }),

  forgotPassword: (email: string) =>
    request<MessageResponse>("/api/auth/forgot-password", {
      method: "POST",
      body: { email },
    }),

  resetPassword: (userId: string, token: string, newPassword: string) =>
    request<MessageResponse>("/api/auth/reset-password", {
      method: "POST",
      body: { userId, token, newPassword },
    }),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<AuthResponse>("/api/auth/change-password", {
      method: "POST",
      auth: true,
      body: { currentPassword, newPassword },
    }),

  me: () => request<UserDto>("/api/auth/me", { auth: true }),

  updateProfile: (displayName: string) =>
    request<UserDto>("/api/auth/profile", {
      method: "PATCH",
      auth: true,
      body: { displayName },
    }),
};

/** Google / Facebook sign-in is a full-page redirect handled by the backend. */
export function externalLoginUrl(provider: "google" | "facebook", next: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");
  return `${base}/api/auth/external/${provider}?returnPath=${encodeURIComponent(next)}`;
}
