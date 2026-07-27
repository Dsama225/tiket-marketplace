import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import {
  getPasswordChecks,
  STRONG_PASSWORD_HINT,
} from "@/lib/passwordPolicy";
import { Check, Lock, Smartphone, Ticket, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { User } from "@workspace/api-client-react/src/generated/api.schemas";

type ClaimPreview = {
  orderId: number;
  holderName: string;
  holderEmail: string;
  holderPhone: string;
  expiresAt: string;
  accountExists: boolean;
};

function apiUrl(path: string): string {
  const base = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, "") ?? "";
  return `${base}${path}`;
}

function PasswordRule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className={cn("flex items-center gap-2 text-xs", ok ? "text-emerald-400" : "text-[#A0A0A0]")}>
      {ok ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0" />}
      {label}
    </li>
  );
}

export default function ClaimAccount() {
  const params = useParams<{ token: string }>();
  const token = decodeURIComponent(params.token ?? "");
  const { login } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const [preview, setPreview] = useState<ClaimPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const passwordChecks = useMemo(() => getPasswordChecks(password), [password]);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const mobileAppUrl = import.meta.env.VITE_MOBILE_APP_URL?.trim() || "";

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!token) {
        setLoadError("Lien invalide");
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(apiUrl(`/api/auth/claim/${encodeURIComponent(token)}`));
        const body = (await res.json().catch(() => ({}))) as { error?: string } & ClaimPreview;
        if (!res.ok) {
          throw new Error(body.error || "Lien invalide ou expiré");
        }
        if (!cancelled) setPreview(body);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Lien invalide ou expiré");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordChecks.valid) {
      toast({ title: "Mot de passe", description: STRONG_PASSWORD_HINT, variant: "destructive" });
      return;
    }
    if (!passwordsMatch) {
      toast({ title: "Erreur", description: "Les mots de passe ne correspondent pas.", variant: "destructive" });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(apiUrl("/api/auth/claim"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        token?: string;
        user?: User;
        createdAccount?: boolean;
      };
      if (!res.ok || !body.token || !body.user) {
        throw new Error(body.error || "Impossible d'activer le compte");
      }
      login(body.token, body.user);
      setDone(true);
      toast({
        title: body.createdAccount ? "Compte créé" : "Commande rattachée",
        description: "Vos billets sont maintenant liés à votre compte.",
      });
    } catch (err) {
      toast({
        title: "Échec",
        description: err instanceof Error ? err.message : "Une erreur est survenue.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="page-cinematic min-h-screen flex items-center justify-center">
        <p className="text-[#A0A0A0]">Vérification du lien…</p>
      </div>
    );
  }

  if (loadError || !preview) {
    return (
      <div className="page-cinematic min-h-screen flex items-center justify-center px-4">
        <div className="glass-dark max-w-md w-full rounded-2xl border border-white/10 p-8 text-center space-y-4">
          <Lock className="w-10 h-10 text-[#FF6B00] mx-auto" />
          <h1 className="text-xl font-bold text-white">Lien indisponible</h1>
          <p className="text-sm text-[#A0A0A0]">{loadError ?? "Ce lien est invalide ou a déjà été utilisé."}</p>
          <Button asChild className="rounded-full bg-[#FF6B00] hover:bg-[#FF6B00]/90">
            <Link href="/login">Se connecter</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="page-cinematic min-h-screen flex items-center justify-center px-4">
        <div className="glass-dark max-w-md w-full rounded-2xl border border-white/10 p-8 text-center space-y-5">
          <Ticket className="w-10 h-10 text-green-400 mx-auto" />
          <h1 className="text-2xl font-bold text-white">Compte prêt</h1>
          <p className="text-sm text-[#A0A0A0]">
            Votre commande #{preview.orderId} est rattachée à {preview.holderEmail}. Accédez à vos billets
            ou installez l’application pour les avoir toujours avec vous.
          </p>
          <div className="flex flex-col gap-3">
            <Button
              className="rounded-full bg-[#FF6B00] hover:bg-[#FF6B00]/90"
              onClick={() => setLocation("/account/tickets")}
            >
              Voir mes billets
            </Button>
            {mobileAppUrl ? (
              <Button asChild variant="outline" className="rounded-full border-white/20 bg-white/5 text-white">
                <a href={mobileAppUrl}>
                  <Smartphone className="w-4 h-4 mr-2" />
                  Ouvrir / installer l’app
                </a>
              </Button>
            ) : (
              <p className="text-xs text-[#A0A0A0]">
                Sur mobile, ajoutez l’app à l’écran d’accueil depuis le navigateur (PWA).
              </p>
            )}
            <Button asChild variant="ghost" className="text-[#A0A0A0]">
              <Link href="/login">Page de connexion</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-cinematic min-h-screen flex items-center justify-center px-4 py-12">
      <div className="cinematic-orbs" aria-hidden />
      <div className="glass-dark relative z-10 max-w-md w-full rounded-2xl border border-white/10 p-6 md:p-8 space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold text-white">Activez votre compte</h1>
          <p className="text-sm text-[#A0A0A0]">
            {preview.accountExists
              ? "Un compte existe déjà avec cet e-mail. Entrez votre mot de passe pour rattacher la commande."
              : "Créez un mot de passe pour retrouver vos billets sur le web et l’application."}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/5 p-4 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-[#A0A0A0]">Nom</span>
            <span className="text-white text-right">{preview.holderName}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#A0A0A0]">E-mail</span>
            <span className="text-white text-right break-all">{preview.holderEmail}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#A0A0A0]">Téléphone</span>
            <span className="text-white text-right">{preview.holderPhone}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#A0A0A0]">Commande</span>
            <span className="text-white">#{preview.orderId}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="password" className="text-[#A0A0A0]">
              Mot de passe
            </Label>
            <Input
              id="password"
              type="password"
              className="glass-input rounded-xl h-10"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm" className="text-[#A0A0A0]">
              Confirmer le mot de passe
            </Label>
            <Input
              id="confirm"
              type="password"
              className="glass-input rounded-xl h-10"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              autoComplete="new-password"
            />
          </div>
          <ul className="space-y-1">
            <PasswordRule ok={passwordChecks.minLength} label="8 caractères minimum" />
            <PasswordRule ok={passwordChecks.uppercase} label="Une majuscule" />
            <PasswordRule ok={passwordChecks.digit} label="Un chiffre" />
            <PasswordRule ok={passwordChecks.special} label="Un caractère spécial" />
            <PasswordRule ok={passwordsMatch} label="Les deux mots de passe correspondent" />
          </ul>
          <Button
            type="submit"
            disabled={submitting || !passwordChecks.valid || !passwordsMatch}
            className="w-full rounded-full bg-[#FF6B00] hover:bg-[#FF6B00]/90"
          >
            {submitting
              ? "Activation…"
              : preview.accountExists
                ? "Rattacher et se connecter"
                : "Créer mon mot de passe"}
          </Button>
        </form>
      </div>
    </div>
  );
}
