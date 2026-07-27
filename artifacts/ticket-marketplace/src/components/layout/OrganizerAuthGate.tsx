import { ReactNode } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Clock, LogIn, ShieldAlert, ShieldX } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

type OrganizerStatus = "pending" | "approved" | "rejected" | "suspended" | null | undefined;

function readOrganizerMeta(user: {
  organizerStatus?: OrganizerStatus;
  organizerAccessBlocked?: boolean;
}) {
  return {
    status: user.organizerStatus ?? null,
    blocked: Boolean(user.organizerAccessBlocked),
  };
}

function GateShell({
  icon,
  eyebrow,
  title,
  body,
  children,
}: {
  icon: ReactNode;
  eyebrow: string;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-cinematic min-h-screen overflow-x-hidden flex items-center justify-center px-4">
      <div className="cinematic-orbs" aria-hidden />
      <div className="glass-hero-panel rounded-3xl p-10 md:p-12 text-center max-w-md relative z-10 w-full">
        <div className="mx-auto mb-5 flex justify-center">{icon}</div>
        <p className="text-[#FF6B00] text-xs font-bold uppercase tracking-widest mb-2">{eyebrow}</p>
        <h2 className="text-2xl font-bold text-white mb-3">{title}</h2>
        <p className="text-[#A0A0A0] mb-8 text-sm leading-relaxed">{body}</p>
        {children}
      </div>
    </div>
  );
}

export function OrganizerAuthGate({
  children,
  message = "Connectez-vous pour accéder à votre espace organisateur.",
}: {
  children: ReactNode;
  message?: string;
}) {
  const { user, isLoading } = useAuth();

  if (isLoading) return null;

  if (!user) {
    return (
      <GateShell
        icon={<LogIn className="w-12 h-12 text-[#FF6B00]" />}
        eyebrow="Organisateurs"
        title="Connexion requise"
        body={message}
      >
        <div className="flex flex-col gap-3">
          <Button
            asChild
            variant="accent"
            className="rounded-full h-12 w-full font-semibold glow-primary"
          >
            <Link href="/login">Se connecter</Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="rounded-full h-12 w-full border-white/20 text-white hover:bg-white/10"
          >
            <Link href="/register?role=organizer">S&apos;inscrire en tant qu&apos;organisateur</Link>
          </Button>
        </div>
      </GateShell>
    );
  }

  if (user.role !== "organizer") {
    return (
      <GateShell
        icon={<ShieldAlert className="w-12 h-12 text-[#FF6B00]" />}
        eyebrow="Accès refusé"
        title="Espace organisateur"
        body="Cette section est réservée aux comptes organisateur. Inscrivez-vous avec le rôle organisateur pour créer et gérer vos événements."
      >
        <Button
          asChild
          variant="accent"
          className="rounded-full h-12 w-full font-semibold glow-primary"
        >
          <Link href="/">Retour à l&apos;accueil</Link>
        </Button>
      </GateShell>
    );
  }

  const { status, blocked } = readOrganizerMeta(user);

  if (blocked) {
    return (
      <GateShell
        icon={<ShieldX className="w-12 h-12 text-red-400" />}
        eyebrow="Compte bloqué"
        title="Accès organisateur suspendu"
        body="Votre accès organisateur a été bloqué par l’administration. Contactez le support si vous pensez qu’il s’agit d’une erreur."
      >
        <Button
          asChild
          variant="outline"
          className="rounded-full h-12 w-full border-white/20 text-white hover:bg-white/10"
        >
          <Link href="/">Retour à l&apos;accueil</Link>
        </Button>
      </GateShell>
    );
  }

  if (status === "pending") {
    return (
      <GateShell
        icon={<Clock className="w-12 h-12 text-amber-400" />}
        eyebrow="Validation en cours"
        title="Compte en attente d’approbation"
        body="Votre demande organisateur a bien été enregistrée. Un administrateur doit valider votre compte avant que vous puissiez créer des événements et consulter vos statistiques."
      >
        <Button
          asChild
          variant="outline"
          className="rounded-full h-12 w-full border-white/20 text-white hover:bg-white/10"
        >
          <Link href="/">Retour à l&apos;accueil</Link>
        </Button>
      </GateShell>
    );
  }

  if (status === "rejected") {
    return (
      <GateShell
        icon={<ShieldX className="w-12 h-12 text-red-400" />}
        eyebrow="Demande refusée"
        title="Validation refusée"
        body="Votre demande de compte organisateur a été refusée. Contactez le support pour en savoir plus."
      >
        <Button
          asChild
          variant="outline"
          className="rounded-full h-12 w-full border-white/20 text-white hover:bg-white/10"
        >
          <Link href="/">Retour à l&apos;accueil</Link>
        </Button>
      </GateShell>
    );
  }

  if (status === "suspended") {
    return (
      <GateShell
        icon={<ShieldAlert className="w-12 h-12 text-amber-400" />}
        eyebrow="Compte suspendu"
        title="Organisateur suspendu"
        body="Votre compte organisateur est temporairement suspendu. Les statistiques et la création d’événements sont indisponibles."
      >
        <Button
          asChild
          variant="outline"
          className="rounded-full h-12 w-full border-white/20 text-white hover:bg-white/10"
        >
          <Link href="/">Retour à l&apos;accueil</Link>
        </Button>
      </GateShell>
    );
  }

  return <>{children}</>;
}
