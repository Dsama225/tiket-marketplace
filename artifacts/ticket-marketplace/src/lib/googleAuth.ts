import type { UserRole } from "@workspace/api-client-react";
import { getGoogleOAuthRedirectTo, getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

const OAUTH_ROLE_KEY = "oauth_intended_role";

export function stashOAuthRole(role: UserRole | undefined): void {
  if (role === "organizer") {
    localStorage.setItem(OAUTH_ROLE_KEY, "organizer");
    return;
  }
  localStorage.removeItem(OAUTH_ROLE_KEY);
}

export function takeOAuthRole(): UserRole | undefined {
  const role = localStorage.getItem(OAUTH_ROLE_KEY);
  localStorage.removeItem(OAUTH_ROLE_KEY);
  return role === "organizer" ? "organizer" : undefined;
}

/** Démarre le flux Google via Supabase Auth (redirection). */
export async function startGoogleOAuth(role?: UserRole): Promise<void> {
  stashOAuthRole(role);
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: getGoogleOAuthRedirectTo(),
      queryParams: {
        access_type: "offline",
        prompt: "select_account",
      },
    },
  });

  if (error) {
    localStorage.removeItem(OAUTH_ROLE_KEY);
    throw error;
  }
}
