import { ReactNode } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { LogIn } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

export function RequireAuth({
  children,
  message = "Connectez-vous pour accéder à votre compte.",
}: {
  children: ReactNode;
  message?: string;
}) {
  const { user, isLoading } = useAuth();

  if (isLoading) return null;

  if (!user) {
    return (
      <div className="container flex items-center justify-center min-h-[60vh] py-12">
        <div className="w-full max-w-md p-8 border rounded-2xl bg-card shadow-lg text-center">
          <LogIn className="w-12 h-12 text-primary mx-auto mb-5" />
          <h2 className="text-2xl font-bold mb-3">Connexion requise</h2>
          <p className="text-muted-foreground mb-8 text-sm leading-relaxed">{message}</p>
          <div className="flex flex-col gap-3">
            <Button asChild className="w-full h-11">
              <Link href="/login">Se connecter</Link>
            </Button>
            <Button asChild variant="outline" className="w-full h-11">
              <Link href="/register">Créer un compte</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
