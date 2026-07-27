import { useMemo, useState } from "react";
import { useRegister, type UserRole } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Link, useLocation, useSearch } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { AuthDivider, GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { cn } from "@/lib/utils";
import {
  getPasswordChecks,
  STRONG_PASSWORD_HINT,
} from "@/lib/passwordPolicy";
import { CalendarPlus, Check, Mail, ShoppingBag, X } from "lucide-react";

const ROLES: Array<{
  value: UserRole;
  label: string;
  description: string;
  icon: typeof ShoppingBag;
}> = [
  {
    value: "client",
    label: "Client simple",
    description: "Acheter des billets et gérer mes achats",
    icon: ShoppingBag,
  },
  {
    value: "organizer",
    label: "Organisateur",
    description: "Créer des événements et vendre des billets",
    icon: CalendarPlus,
  },
];

function roleFromSearch(search: string): UserRole {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return params.get("role") === "organizer" ? "organizer" : "client";
}

function getRegisterErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  if (raw.includes("Email already in use")) {
    return "Cet e-mail est déjà associé à un compte. Utilisez « Se connecter » ci-dessous ou une autre adresse.";
  }
  if (raw.toLowerCase().includes("password") || raw.includes("majuscule")) {
    return STRONG_PASSWORD_HINT;
  }
  return raw || "Vérifiez vos informations.";
}

function PasswordRule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className={cn("flex items-center gap-2 text-xs", ok ? "text-emerald-600" : "text-muted-foreground")}>
      {ok ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0" />}
      {label}
    </li>
  );
}

export default function Register() {
  const search = useSearch();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<UserRole>(() => roleFromSearch(search));
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  const registerMutation = useRegister();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const isOrganizer = role === "organizer";
  const passwordChecks = useMemo(() => getPasswordChecks(password), [password]);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!passwordChecks.valid) {
      toast({
        title: "Mot de passe trop faible",
        description: STRONG_PASSWORD_HINT,
        variant: "destructive",
      });
      return;
    }

    if (password !== confirmPassword) {
      toast({
        title: "Confirmation incorrecte",
        description: "Les deux mots de passe ne correspondent pas.",
        variant: "destructive",
      });
      return;
    }

    try {
      const data = await registerMutation.mutateAsync({
        data: { name, email: email.trim().toLowerCase(), phone, password, role },
      });

      if (data.requiresEmailVerification) {
        setPendingEmail(data.email);
        toast({
          title: "Vérifiez votre e-mail",
          description: isOrganizer
            ? "Confirmez votre adresse pour activer votre compte organisateur."
            : "Un lien de confirmation vient de vous être envoyé.",
        });
        return;
      }

      toast({ title: "Compte créé !", description: "Vous pouvez vous connecter." });
      setLocation("/login");
    } catch (error: unknown) {
      const message = getRegisterErrorMessage(error);
      toast({ title: "Inscription échouée", description: message, variant: "destructive" });
    }
  };

  if (pendingEmail) {
    return (
      <div className="container flex items-center justify-center min-h-[80vh] py-12">
        <div className="w-full max-w-md p-8 border rounded-2xl bg-card shadow-lg text-center space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
            <Mail className="h-7 w-7 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight mb-2 text-primary">
              {isOrganizer ? "Confirmez votre compte organisateur" : "Confirmez votre e-mail"}
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Nous avons envoyé un lien de vérification à{" "}
              <span className="font-medium text-foreground">{pendingEmail}</span>.
              {isOrganizer
                ? " Ouvrez-le pour activer votre compte organisateur, puis connectez-vous. Votre espace sera ensuite soumis à validation."
                : " Ouvrez-le pour activer votre compte, puis connectez-vous."}
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            Pensez à vérifier vos spams. Le lien expire après un certain temps.
          </p>
          <Button asChild className="w-full h-12 text-lg">
            <Link href="/login">Aller à la connexion</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container flex items-center justify-center min-h-[80vh] py-12">
      <div className="w-full max-w-md p-8 border rounded-2xl bg-card shadow-lg">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold tracking-tight mb-2 text-primary">
            {isOrganizer ? "Créer un compte organisateur" : "Rejoindre BilletCI"}
          </h1>
          <p className="text-muted-foreground">
            {isOrganizer
              ? "Inscription par e-mail ou Google, avec vérification de l’adresse et mot de passe fort."
              : "Créez votre compte pour profiter de toutes les fonctionnalités"}
          </p>
        </div>

        <div className="space-y-3 mb-2">
          <Label>Type de compte</Label>
          <RadioGroup
            value={role}
            onValueChange={(v) => setRole(v as UserRole)}
            className="space-y-2"
            required
          >
            {ROLES.map((option) => (
              <div
                key={option.value}
                className={cn(
                  "flex items-start space-x-3 p-4 rounded-xl border transition-colors cursor-pointer",
                  role === option.value
                    ? "border-primary/50 bg-primary/5"
                    : "border-border hover:border-primary/30",
                )}
              >
                <RadioGroupItem value={option.value} id={`role-${option.value}`} className="mt-1" />
                <Label htmlFor={`role-${option.value}`} className="flex-1 cursor-pointer">
                  <span className="flex items-center gap-2 font-semibold">
                    <option.icon className="h-4 w-4 text-primary" />
                    {option.label}
                  </span>
                  <span className="block text-sm text-muted-foreground font-normal mt-1">
                    {option.description}
                  </span>
                </Label>
              </div>
            ))}
          </RadioGroup>
        </div>

        {isOrganizer && (
          <p className="mb-4 text-xs text-muted-foreground rounded-lg border border-border/80 bg-muted/40 px-3 py-2">
            Compte organisateur : e-mail vérifié obligatoire, mot de passe fort, puis validation
            par l’équipe BilletCI.
          </p>
        )}

        <GoogleAuthButton
          role={role}
          label={isOrganizer ? "S'inscrire comme organisateur avec Google" : "S'inscrire avec Google"}
        />
        <AuthDivider />

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="name">{isOrganizer ? "Nom / organisation" : "Nom complet"}</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            {isOrganizer && (
              <p className="text-xs text-muted-foreground">
                Un e-mail de vérification sera envoyé après l’inscription.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Téléphone</Label>
            <Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Mot de passe</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              autoComplete="new-password"
              required
            />
            <ul className="space-y-1 pt-1">
              <PasswordRule ok={passwordChecks.minLength} label="Au moins 8 caractères" />
              <PasswordRule ok={passwordChecks.uppercase} label="Une majuscule" />
              <PasswordRule ok={passwordChecks.digit} label="Un chiffre" />
              <PasswordRule ok={passwordChecks.special} label="Un caractère spécial (!@#$…)" />
            </ul>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirmer le mot de passe</Label>
            <Input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={8}
              autoComplete="new-password"
              required
            />
            {confirmPassword.length > 0 && (
              <p className={cn("text-xs", passwordsMatch ? "text-emerald-600" : "text-destructive")}>
                {passwordsMatch ? "Les mots de passe correspondent." : "Les mots de passe ne correspondent pas."}
              </p>
            )}
          </div>

          <Button
            type="submit"
            className="w-full text-lg h-12 mt-2"
            disabled={
              registerMutation.isPending ||
              (password.length > 0 && !passwordChecks.valid) ||
              (confirmPassword.length > 0 && !passwordsMatch)
            }
          >
            {registerMutation.isPending
              ? "Création du compte..."
              : isOrganizer
                ? "Créer mon compte organisateur"
                : "S'inscrire"}
          </Button>
        </form>

        <div className="mt-6 text-center text-sm text-muted-foreground">
          Déjà un compte ?{" "}
          <Link href="/login" className="font-semibold text-primary hover:underline">
            Se connecter
          </Link>
        </div>
      </div>
    </div>
  );
}
