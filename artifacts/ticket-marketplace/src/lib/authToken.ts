const AUTH_TOKEN_KEY = "auth_token";

function readStoredToken(): string | null {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  if (!token) return null;

  try {
    const [, payload] = token.split(".");
    if (!payload) return null;

    const decoded = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as {
      exp?: number;
    };

    if (typeof decoded.exp === "number" && decoded.exp * 1000 <= Date.now()) {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      return null;
    }
  } catch {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    return null;
  }

  return token;
}

export { AUTH_TOKEN_KEY, readStoredToken };
