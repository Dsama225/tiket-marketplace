import { useEffect, useState } from "react";
import { useResetPassword } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link, useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import { getPasswordChecks, STRONG_PASSWORD_HINT } from "@/lib/passwordPolicy";

type RecoveryState = "loading" | "ready" | "error" | "done";

let recoverySessionShared: {
  code: string | null;
  promise: Promise<string>;
} | null = null;

async function resolveRecoveryAccessToken(): Promise<string> {
  const supabase = getSupabaseBrowserClient();
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  const oauthError =
    url.searchParams.get("error_description") || url.searchParams.get("error");

  if (oauthError) {
    throw new Error(oauthError);
  }

  // Ancien format hash (implicit) : #access_token=...&type=recovery
  const hash = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  if (hash) {
    const params = new URLSearchParams(hash);
    const accessToken = params.get("access_token");
    const type = params.get("type");
    if (accessToken && (!type || type === "recovery")) {
      return accessToken;
    }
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
    throw new Error("Lien de réinitialisation invalide ou expiré.");
  }

  return session.access_token;
}

export default function ResetPassword() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const resetMutation = useResetPassword();

  const [state, setState] = useState<RecoveryState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  useEffect(() => {
    let cancelled = false;
    const code = new URL(window.location.href).searchParams.get("code");

    if (!recoverySessionShared || recoverySessionShared.code !== code) {
      recoverySessionShared = {
        code,
        promise: resolveRecoveryAccessToken(),
      };
    }

    void recoverySessionShared.promise
      .then((token) => {
        if (cancelled) return;
        setAccessToken(token);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : "Lien de réinitialisation invalide ou expiré.";
        setErrorMessage(message);
        setState("error");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;

    if (!getPasswordChecks(password).valid) {
      toast({
        title: "Mot de passe trop faible",
        description: STRONG_PASSWORD_HINT,
        variant: "destructive",
      });
      return;
    }

    if (password !== confirm) {
      toast({
        title: "Confirmation incorrecte",
        description: "Les deux mots de passe ne correspondent pas.",
        variant: "destructive",
      });
      return;
    }

    try {
      await resetMutation.mutateAsync({
        data: { accessToken, password },
      });

      const supabase = getSupabaseBrowserClient();
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      recoverySessionShared = null;

      setState("done");
      toast({
        title: "Mot de passe mis à jour",
        description: "Vous pouvez maintenant vous connecter.",
      });
      setTimeout(() => setLocation("/login"), 1200);
    } catch (error: unknown) {
      const raw = error instanceof Error ? error.message : "";
      toast({
        title: "Échec de la réinitialisation",
        description:
          raw.includes("401") || raw.toLowerCase().includes("expired")
            ? "Le lien a expiré. Demandez-en un nouveau."
            : raw || "Réessayez ou demandez un nouveau lien.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="container flex items-center justify-center min-h-[70vh] py-12">
      <div className="w-full max-w-md p-8 border rounded-2xl bg-card shadow-lg">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold tracking-tight mb-2 text-primary">Nouveau mot de passe</h1>
          <p className="text-muted-foreground">
            {state === "loading"
              ? "Vérification du lien…"
              : state === "done"
                ? "Votre mot de passe a été modifié."
                : "Choisissez un nouveau mot de passe pour votre compte."}
          </p>
        </div>

        {state === "loading" && (
          <p className="text-center text-sm text-muted-foreground">Patientez un instant…</p>
        )}

        {state === "error" && (
          <div className="space-y-6 text-center">
            <p className="text-sm text-destructive">{errorMessage}</p>
            <Button asChild className="w-full h-12 text-lg">
              <Link href="/forgot-password">Demander un nouveau lien</Link>
            </Button>
          </div>
        )}

        {state === "ready" && (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="password">Nouveau mot de passe</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
                autoComplete="new-password"
              />
              <p className="text-xs text-muted-foreground">{STRONG_PASSWORD_HINT}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">Confirmer le mot de passe</Label>
              <Input
                id="confirm"
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                minLength={8}
                required
                autoComplete="new-password"
              />
            </div>
            <Button type="submit" className="w-full text-lg h-12" disabled={resetMutation.isPending}>
              {resetMutation.isPending ? "Enregistrement..." : "Enregistrer"}
            </Button>
          </form>
        )}

        {state === "done" && (
          <Button asChild className="w-full h-12 text-lg">
            <Link href="/login">Se connecter</Link>
          </Button>
        )}

        {(state === "ready" || state === "loading") && (
          <div className="mt-6 text-center text-sm text-muted-foreground">
            <Link href="/login" className="font-semibold text-primary hover:underline">
              Retour à la connexion
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
