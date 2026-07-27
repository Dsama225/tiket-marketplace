import { useEffect, useState } from "react";
import { useLoginWithGoogle, type AuthResult } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { takeOAuthRole } from "@/lib/googleAuth";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

type CallbackResult =
  | { ok: true; auth: AuthResult }
  | { ok: false; message: string };

/** Une seule exécution par code OAuth (React Strict Mode remonte le composant). */
let oauthCallbackShared: { code: string | null; promise: Promise<CallbackResult> } | null = null;

function getOAuthErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  if (raw.includes("Account restricted") || raw.includes("403")) {
    return "Ce compte est restreint. Contactez le support.";
  }
  if (raw.includes("Email already linked") || raw.includes("409")) {
    return "Cet e-mail est déjà lié à un autre compte.";
  }
  if (raw.includes("Invalid OAuth token") || raw.includes("401")) {
    return "La session Google a expiré. Réessayez.";
  }
  if (raw.toLowerCase().includes("pkce code verifier")) {
    return "La session Google a été interrompue. Recommencez depuis la page de connexion.";
  }
  return raw || "La connexion Google a échoué.";
}

async function completeGoogleCallback(
  exchange: (accessToken: string, role?: "client" | "organizer") => Promise<AuthResult>,
): Promise<CallbackResult> {
  try {
    const supabase = getSupabaseBrowserClient();
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    const oauthError =
      url.searchParams.get("error_description") || url.searchParams.get("error");

    if (oauthError) {
      throw new Error(oauthError);
    }

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) throw error;
    }

    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) throw sessionError;
    if (!session?.access_token) {
      throw new Error("Session Google introuvable. Réessayez depuis la page de connexion.");
    }

    const role = takeOAuthRole();
    const auth = await exchange(session.access_token, role);

    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);

    return { ok: true, auth };
  } catch (error: unknown) {
    return { ok: false, message: getOAuthErrorMessage(error) };
  }
}

export default function AuthCallback() {
  const [, setLocation] = useLocation();
  const { login } = useAuth();
  const { toast } = useToast();
  const exchangeMutation = useLoginWithGoogle();
  const [status, setStatus] = useState("Finalisation de la connexion Google…");

  useEffect(() => {
    let cancelled = false;
    const code = new URL(window.location.href).searchParams.get("code");

    if (!oauthCallbackShared || oauthCallbackShared.code !== code) {
      oauthCallbackShared = {
        code,
        promise: completeGoogleCallback(async (accessToken, role) =>
          exchangeMutation.mutateAsync({
            data: {
              accessToken,
              ...(role ? { role } : {}),
            },
          }),
        ),
      };
    }

    void oauthCallbackShared.promise.then((result) => {
      if (cancelled) return;

      if (!result.ok) {
        setStatus(result.message);
        toast({
          title: "Connexion Google échouée",
          description: result.message,
          variant: "destructive",
        });
        setTimeout(() => setLocation("/login"), 1600);
        return;
      }

      setStatus("Création de votre session BilletCI…");
      login(result.auth.token, result.auth.user);
      toast({
        title: "Connexion réussie",
        description: "Vous êtes connecté avec Google.",
      });
      setLocation(result.auth.user.role === "organizer" ? "/organizer" : "/");
    });

    return () => {
      cancelled = true;
    };
  }, [exchangeMutation, login, setLocation, toast]);

  return (
    <div className="container flex items-center justify-center min-h-[70vh] py-12">
      <div className="w-full max-w-md p-8 border rounded-2xl bg-card shadow-lg text-center space-y-3">
        <h1 className="text-2xl font-bold tracking-tight text-primary">BilletCI</h1>
        <p className="text-muted-foreground">{status}</p>
      </div>
    </div>
  );
}
