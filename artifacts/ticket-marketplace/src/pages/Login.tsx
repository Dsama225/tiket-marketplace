import { useState } from "react";
import { useLogin } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link, useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { AuthDivider, GoogleAuthButton } from "@/components/auth/GoogleAuthButton";

function getLoginErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  if (raw.includes("Email not confirmed")) {
    return "Confirmez votre e-mail avant de vous connecter. Vérifiez votre boîte de réception.";
  }
  if (raw.includes("Account restricted")) {
    return "Ce compte est restreint. Contactez le support.";
  }
  if (raw.includes("Invalid credentials") || raw.includes("401")) {
    return "E-mail ou mot de passe incorrect.";
  }
  return raw || "E-mail ou mot de passe incorrect.";
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const loginMutation = useLogin();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = await loginMutation.mutateAsync({
        data: { email: email.trim().toLowerCase(), password },
      });
      login(data.token, data.user);
      toast({ title: "Bon retour !", description: "Vous êtes connecté." });
      setLocation(data.user.role === "organizer" ? "/organizer" : "/");
    } catch (error: unknown) {
      toast({
        title: "Échec de connexion",
        description: getLoginErrorMessage(error),
        variant: "destructive",
      });
    }
  };

  return (
    <div className="container flex items-center justify-center min-h-[70vh] py-12">
      <div className="w-full max-w-md p-8 border rounded-2xl bg-card shadow-lg">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold tracking-tight mb-2 text-primary">BilletCI</h1>
          <p className="text-muted-foreground">Connectez-vous à votre compte</p>
        </div>

        <GoogleAuthButton label="Se connecter avec Google" />
        <AuthDivider />
        
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <Label htmlFor="password">Mot de passe</Label>
              <Link href="/forgot-password" className="text-xs text-primary hover:underline">
                Mot de passe oublié ?
              </Link>
            </div>
            <Input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} required />
          </div>
          
          <Button type="submit" className="w-full text-lg h-12" disabled={loginMutation.isPending}>
            {loginMutation.isPending ? "Connexion..." : "Se connecter"}
          </Button>
        </form>
        
        <div className="mt-6 text-center text-sm text-muted-foreground">
          Pas encore de compte ?{" "}
          <Link href="/register" className="font-semibold text-primary hover:underline">
            S&apos;inscrire
          </Link>
        </div>

      </div>
    </div>
  );
}
