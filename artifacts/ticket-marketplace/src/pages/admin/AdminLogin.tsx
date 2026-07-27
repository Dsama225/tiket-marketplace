import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const { login, admin, isLoading } = useAdminAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!isLoading && admin) setLocation("/adminBillet");
  }, [admin, isLoading, setLocation]);

  if (isLoading || admin) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    const result = await login(email, password);
    setPending(false);
    if (!result.ok) {
      toast({
        title: result.code === "ADMIN_IP_DENIED" ? "Réseau non autorisé" : "Accès refusé",
        description: result.error,
        variant: "destructive",
      });
      return;
    }
    toast({ title: "Connecté", description: "Bienvenue dans l'espace super admin." });
    setLocation("/adminBillet");
  };

  return (
    <div className="min-h-[100dvh] bg-[#07070a] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-8 md:p-10 shadow-2xl">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-xl bg-[#FF6B00]/15 border border-[#FF6B00]/30 flex items-center justify-center mx-auto mb-4">
            <Shield className="w-6 h-6 text-[#FF6B00]" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Admin BilletCI</h1>
          <p className="text-white/50 text-sm mt-2">
            Connexion super administrateur
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="admin-email" className="text-white/70">
              E-mail
            </Label>
            <Input
              id="admin-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="bg-white/5 border-white/15 text-white h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="admin-password" className="text-white/70">
              Mot de passe
            </Label>
            <Input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="bg-white/5 border-white/15 text-white h-11"
            />
          </div>
          <Button
            type="submit"
            variant="accent"
            className="w-full h-12 rounded-xl font-semibold"
            disabled={pending}
          >
            {pending ? "Connexion…" : "Accéder au tableau de bord"}
          </Button>
        </form>
      </div>
    </div>
  );
}
