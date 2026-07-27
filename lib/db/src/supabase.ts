import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let adminClient: SupabaseClient | null = null;
let anonClient: SupabaseClient | null = null;

const authOptions = { auth: { persistSession: false, autoRefreshToken: false } };

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} doit être défini dans .env`);
  }
  return value;
}

/** Client service role — création admin des comptes Auth. */
export function getSupabaseAdminClient(): SupabaseClient {
  if (adminClient) return adminClient;

  adminClient = createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    authOptions,
  );

  return adminClient;
}

/** Client anon — connexion email/mot de passe côté serveur. */
export function getSupabaseAnonClient(): SupabaseClient {
  if (anonClient) return anonClient;

  anonClient = createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_ANON_KEY"),
    authOptions,
  );

  return anonClient;
}

/** @deprecated Utiliser getSupabaseAdminClient — conservé pour le stockage d'images. */
export function getSupabaseClient(): SupabaseClient {
  return getSupabaseAdminClient();
}
