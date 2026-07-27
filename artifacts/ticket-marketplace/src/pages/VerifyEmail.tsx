import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";

type VerifyState = "loading" | "success" | "error";

let verifyEmailShared: { code: string | null; promise: Promise<void> } | null = null;

async function completeEmailVerification(): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  const oauthError =
    url.searchParams.get("error_description") || url.searchParams.get("error");

  if (oauthError) {
    throw new Error(oauthError);
  }

  // Ancien format hash (implicit) : #access_token=...&type=signup
  const hash = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  if (hash) {
    const params = new URLSearchParams(hash);
    const type = params.get("type");
    const accessToken = params.get("access_token");
    if (accessToken && (!type || type === "signup" || type === "email")) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      return;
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
  if (!session?.user) {
    throw new Error("Lien de vérification invalide ou expiré.");
  }

  if (!session.user.email_confirmed_at) {
    throw new Error("L'e-mail n'a pas encore été confirmé. Réessayez depuis le lien reçu.");
  }

  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
}

export default function VerifyEmail() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [state, setState] = useState<VerifyState>("loading");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    const code = new URL(window.location.href).searchParams.get("code");

    if (!verifyEmailShared || verifyEmailShared.code !== code) {
      verifyEmailShared = {
        code,
        promise: completeEmailVerification(),
      };
    }

    void verifyEmailShared.promise
      .then(() => {
        if (cancelled) return;
        setState("success");
        toast({
          title: "E-mail confirmé",
          description: "Votre compte est activé. Vous pouvez vous connecter.",
        });
        setTimeout(() => setLocation("/login"), 1800);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : "Lien de vérification invalide ou expiré.";
        setErrorMessage(message);
        setState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [setLocation, toast]);

  return (
    <div className="container flex items-center justify-center min-h-[70vh] py-12">
      <div className="w-full max-w-md p-8 border rounded-2xl bg-card shadow-lg text-center space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-primary">BilletCI</h1>

        {state === "loading" && (
          <>
            <Loader2 className="h-10 w-10 animate-spin text-primary mx-auto" />
            <p className="text-muted-foreground">Confirmation de votre e-mail…</p>
          </>
        )}

        {state === "success" && (
          <>
            <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
            <p className="text-muted-foreground">
              Votre adresse e-mail est confirmée. Redirection vers la connexion…
            </p>
            <Button asChild className="w-full h-12">
              <Link href="/login">Se connecter</Link>
            </Button>
          </>
        )}

        {state === "error" && (
          <>
            <XCircle className="h-10 w-10 text-destructive mx-auto" />
            <p className="text-sm text-destructive">{errorMessage}</p>
            <div className="flex flex-col gap-2">
              <Button asChild className="w-full h-12">
                <Link href="/login">Aller à la connexion</Link>
              </Button>
              <Button asChild variant="outline" className="w-full h-12">
                <Link href="/register">Créer un compte</Link>
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
