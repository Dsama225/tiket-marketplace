import { setAuthTokenGetter, setBaseUrl, setSessionIdGetter } from "@workspace/api-client-react";
import { readStoredToken } from "@/lib/authToken";

const SESSION_KEY = "billetci_session_id";

function getOrCreateSessionId(): string {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

/**
 * Configure base URL + auth + guest session headers for all API calls.
 * VITE_API_BASE_URL vide / absent → chemins relatifs `/api` (proxy Vite en local).
 */
export function setupApiClient() {
  const raw = import.meta.env.VITE_API_BASE_URL?.trim();
  setBaseUrl(raw && raw.length > 0 ? raw : null);
  setAuthTokenGetter(() => readStoredToken());
  setSessionIdGetter(() => getOrCreateSessionId());
}
