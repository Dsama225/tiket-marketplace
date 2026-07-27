import { ReactNode } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { LogIn, ShieldAlert } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

export function StaffAuthGate({
  children,
  message = "Connectez-vous pour accéder à l'espace contrôle.",
}: {
  children: ReactNode;
  message?: string;
}) {
  const { user, isLoading } = useAuth();

  if (isLoading) return null;

  if (!user) {
    return (
      <div className="page-cinematic min-h-screen overflow-x-hidden flex items-center justify-center px-4">
        <div className="cinematic-orbs" aria-hidden />
        <div className="glass-hero-panel rounded-3xl p-10 md:p-12 text-center max-w-md relative z-10 w-full">
          <LogIn className="w-12 h-12 text-cyan-400 mx-auto mb-5" />
          <p className="text-cyan-400 text-xs font-bold uppercase tracking-widest mb-2">
            Contrôle d&apos;accès
          </p>
          <h2 className="text-2xl font-bold text-white mb-3">Connexion requise</h2>
          <p className="text-[#A0A0A0] mb-8 text-sm leading-relaxed">{message}</p>
          <Button
            asChild
            variant="accent"
            className="rounded-full h-12 w-full font-semibold glow-primary"
          >
            <Link href="/login">Se connecter</Link>
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export function StaffAccessDenied({ message }: { message: string }) {
  return (
    <div className="page-cinematic min-h-screen overflow-x-hidden flex items-center justify-center px-4">
      <div className="cinematic-orbs" aria-hidden />
      <div className="glass-hero-panel rounded-3xl p-10 md:p-12 text-center max-w-md relative z-10 w-full">
        <ShieldAlert className="w-12 h-12 text-cyan-400 mx-auto mb-5" />
        <h2 className="text-2xl font-bold text-white mb-3">Aucun accès staff</h2>
        <p className="text-[#A0A0A0] mb-8 text-sm leading-relaxed">{message}</p>
        <Button asChild variant="accent" className="rounded-full h-12 w-full font-semibold">
          <Link href="/">Retour à l&apos;accueil</Link>
        </Button>
      </div>
    </div>
  );
}
