import { ReactNode } from "react";
import { Link } from "wouter";
import { LogIn, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export function AdminAuthGate({ children }: { children: ReactNode }) {
  const { admin, token, isLoading } = useAdminAuth();

  if (isLoading) {
    return (
      <div className="min-h-[100dvh] bg-[#07070a] flex items-center justify-center text-white/50 text-sm">
        Vérification de la session admin…
      </div>
    );
  }

  if (!admin || !token) {
    return (
      <div className="min-h-[100dvh] bg-[#07070a] flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-10 text-center">
          <LogIn className="w-11 h-11 text-[#FF6B00] mx-auto mb-4" />
          <p className="text-[#FF6B00] text-xs font-semibold uppercase tracking-widest mb-2">
            Super Admin
          </p>
          <h2 className="text-2xl font-bold text-white mb-3">Connexion requise</h2>
          <p className="text-white/55 text-sm mb-8 leading-relaxed">
            Votre session admin a expiré ou est invalide. Reconnectez-vous pour
            accéder au tableau de bord.
          </p>
          <Button asChild variant="accent" className="rounded-xl h-12 w-full font-semibold">
            <Link href="/adminBillet/login">Se connecter</Link>
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export function AdminAccessDenied({ message }: { message: string }) {
  return (
    <div className="min-h-[100dvh] bg-[#07070a] flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-10 text-center">
        <ShieldAlert className="w-11 h-11 text-[#FF6B00] mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-white mb-3">Accès refusé</h2>
        <p className="text-white/55 text-sm mb-8">{message}</p>
        <Button asChild variant="accent" className="rounded-xl h-12 w-full font-semibold">
          <Link href="/adminBillet/login">Connexion admin</Link>
        </Button>
      </div>
    </div>
  );
}
