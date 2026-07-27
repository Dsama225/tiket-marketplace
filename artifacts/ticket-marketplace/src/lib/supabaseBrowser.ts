import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function getSupabaseBrowserClient(): SupabaseClient {
  if (client) return client;

  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    throw new Error(
      "Configuration Google manquante : définissez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY.",
    );
  }

  client = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // false : on échange le code PKCE une seule fois dans /auth/callback
      // (évite le conflit avec exchangeCodeForSession + React Strict Mode)
      detectSessionInUrl: false,
      flowType: "pkce",
    },
  });

  return client;
}

export function getGoogleOAuthRedirectTo(): string {
  return `${window.location.origin}/auth/callback`;
}

export function getPasswordResetRedirectTo(): string {
  return `${window.location.origin}/auth/reset-password`;
}

export function getEmailVerifyRedirectTo(): string {
  return `${window.location.origin}/auth/verify-email`;
}
