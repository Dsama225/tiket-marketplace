import { getSupabaseAdminClient, getSupabaseAnonClient } from "@workspace/db/supabase";

export type AppUserRole = "client" | "organizer";

function mapAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("already registered") || lower.includes("already been registered")) {
    return "Email already in use";
  }
  if (lower.includes("invalid login credentials")) {
    return "Invalid credentials";
  }
  if (
    lower.includes("email not confirmed") ||
    lower.includes("email_not_confirmed") ||
    lower.includes("confirm your email")
  ) {
    return "Email not confirmed";
  }
  return message;
}

type AuthUserProfile = {
  email: string;
  password: string;
  name: string;
  phone: string;
  role: AppUserRole;
};

/**
 * Inscription email : crée le user Auth (non confirmé) et envoie l'e-mail de vérification.
 * `emailRedirectTo` doit pointer vers la page `/auth/verify-email` de l'app.
 */
export async function signUpSupabaseAuthUser(
  input: AuthUserProfile,
  emailRedirectTo: string,
): Promise<string> {
  const anon = getSupabaseAnonClient();
  const { data, error } = await anon.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo,
      data: {
        name: input.name,
        phone: input.phone,
        role: input.role,
      },
    },
  });

  if (error || !data.user) {
    throw new Error(mapAuthError(error?.message ?? "Registration failed"));
  }

  // Supabase renvoie parfois un user "fantôme" (identities vides) si l'e-mail existe déjà.
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error("Email already in use");
  }

  return data.user.id;
}

/**
 * Crée un compte Auth déjà confirmé (lien legacy / comptes déjà authentifiés).
 * Ne pas utiliser pour l'inscription publique — préférer `signUpSupabaseAuthUser`.
 */
export async function createSupabaseAuthUser(input: AuthUserProfile): Promise<string> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: {
      name: input.name,
      phone: input.phone,
      role: input.role,
    },
  });

  if (error || !data.user) {
    throw new Error(mapAuthError(error?.message ?? "Registration failed"));
  }

  return data.user.id;
}

/** Vérifie email/mot de passe via Supabase Auth. */
export async function signInWithSupabaseAuth(email: string, password: string): Promise<string> {
  const anon = getSupabaseAnonClient();
  const { data, error } = await anon.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    throw new Error(mapAuthError(error?.message ?? "Invalid credentials"));
  }

  if (!data.user.email_confirmed_at) {
    throw new Error("Email not confirmed");
  }

  return data.user.id;
}

/** Lie un compte legacy (public.users sans auth_id) à Supabase Auth. */
export async function linkLegacyUserToSupabaseAuth(input: {
  email: string;
  password: string;
  name: string;
  phone: string;
  role: AppUserRole;
}): Promise<string> {
  try {
    return await createSupabaseAuthUser(input);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "Email already in use") {
      return signInWithSupabaseAuth(input.email, input.password);
    }
    throw error;
  }
}

/** Vérifie si l'e-mail Auth est confirmé (admin API). */
export async function isSupabaseEmailConfirmed(authId: string): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.getUserById(authId);
  if (error || !data.user) return false;
  return Boolean(data.user.email_confirmed_at);
}

/** Met à jour le mot de passe Supabase Auth (sync après vérification bcrypt). */
export async function updateSupabaseAuthPassword(authId: string, password: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  const { error } = await admin.auth.admin.updateUserById(authId, { password });
  if (error) {
    throw new Error(error.message);
  }
}

/** Génère un lien de récupération de mot de passe (Supabase Auth). */
export async function generatePasswordRecoveryLink(email: string): Promise<string> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({
    type: "recovery",
    email,
  });
  if (error || !data?.properties?.action_link) {
    throw new Error(error?.message ?? "Impossible de générer le lien de récupération");
  }
  return data.properties.action_link;
}

/** Envoie l'e-mail de réinitialisation (lien vers l'app). */
export async function sendPasswordResetEmail(email: string, redirectTo: string): Promise<void> {
  const anon = getSupabaseAnonClient();
  const { error } = await anon.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) {
    throw new Error(mapAuthError(error.message));
  }
}

/** Relance l'e-mail de vérification (compte non confirmé). */
export async function resendSupabaseConfirmationEmail(
  email: string,
  emailRedirectTo: string,
): Promise<void> {
  const anon = getSupabaseAnonClient();
  const { error } = await anon.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo },
  });
  if (error) {
    throw new Error(mapAuthError(error.message));
  }
}

/** Bannit / désactive un user Auth (soft-delete plateforme). */
export async function banSupabaseAuthUser(authId: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  const { error } = await admin.auth.admin.updateUserById(authId, {
    ban_duration: "876000h",
  });
  if (error) {
    throw new Error(error.message);
  }
}

/** Supprime un compte Auth si l'insertion public.users a échoué (rollback). */
export async function deleteSupabaseAuthUser(authId: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  await admin.auth.admin.deleteUser(authId);
}

export type SupabaseOAuthUser = {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: string | null;
};

/** Valide un access_token Supabase (ex. après Google OAuth) et en extrait le profil. */
export async function getSupabaseUserFromAccessToken(accessToken: string): Promise<SupabaseOAuthUser> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.auth.getUser(accessToken);

  if (error || !data.user) {
    throw new Error("Invalid OAuth token");
  }

  const user = data.user;
  const email = user.email?.trim().toLowerCase();
  if (!email) {
    throw new Error("Google account has no email");
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const nameFromMeta =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    "";
  const avatarFromMeta =
    (typeof meta.avatar_url === "string" && meta.avatar_url) ||
    (typeof meta.picture === "string" && meta.picture) ||
    null;

  const provider =
    user.app_metadata?.provider ??
    user.identities?.find((identity) => identity.provider)?.provider ??
    null;

  return {
    id: user.id,
    email,
    name: nameFromMeta || email.split("@")[0] || "Utilisateur",
    avatarUrl: avatarFromMeta,
    provider,
  };
}
