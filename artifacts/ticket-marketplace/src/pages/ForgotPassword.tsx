import { useState } from "react";
import { useForgotPassword } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const forgotMutation = useForgotPassword();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await forgotMutation.mutateAsync({
        data: { email: email.trim().toLowerCase() },
      });
      setSent(true);
      toast({
        title: "E-mail envoyé",
        description: "Si un compte existe, vous recevrez un lien de réinitialisation.",
      });
    } catch {
      // L'API répond toujours OK ; en cas d'erreur réseau on informe quand même.
      toast({
        title: "Envoi impossible",
        description: "Vérifiez votre connexion et réessayez.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="container flex items-center justify-center min-h-[70vh] py-12">
      <div className="w-full max-w-md p-8 border rounded-2xl bg-card shadow-lg">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold tracking-tight mb-2 text-primary">Mot de passe oublié</h1>
          <p className="text-muted-foreground">
            Indiquez votre e-mail pour recevoir un lien de réinitialisation.
          </p>
        </div>

        {sent ? (
          <div className="space-y-6 text-center">
            <p className="text-sm text-muted-foreground">
              Si un compte est associé à <span className="font-medium text-foreground">{email}</span>,
              un e-mail vient de partir. Pensez à vérifier vos spams.
            </p>
            <Button asChild className="w-full h-12 text-lg">
              <Link href="/login">Retour à la connexion</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>
            <Button type="submit" className="w-full text-lg h-12" disabled={forgotMutation.isPending}>
              {forgotMutation.isPending ? "Envoi..." : "Envoyer le lien"}
            </Button>
          </form>
        )}

        {!sent && (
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
