export const ADMIN_AUTH_KEY = "billetci_admin_session";
export const ADMIN_TOKEN_KEY = "billetci_admin_token";

export type AdminSession = {
  email: string;
  name: string;
  role: "platform_admin";
  loggedInAt: string;
};

export function readAdminSession(): AdminSession | null {
  try {
    const raw = localStorage.getItem(ADMIN_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminSession;
    if (parsed?.role !== "platform_admin" || !parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeAdminSession(session: AdminSession) {
  localStorage.setItem(ADMIN_AUTH_KEY, JSON.stringify(session));
}

export function clearAdminSession() {
  localStorage.removeItem(ADMIN_AUTH_KEY);
  localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export function readAdminToken(): string | null {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function writeAdminToken(token: string) {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
}
