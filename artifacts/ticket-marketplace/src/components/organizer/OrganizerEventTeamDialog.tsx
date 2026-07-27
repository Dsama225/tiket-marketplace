import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Copy, Link2, Trash2, UserPlus, Users } from "lucide-react";

interface EventSummary {
  id: number;
  title: string;
}

interface StaffMember {
  id: number;
  userId: number;
  name: string;
  email: string;
  role: "scanner" | "manager";
  active: boolean;
  createdAt: string;
  revokedAt: string | null;
}

interface ScanToken {
  id: number;
  token: string;
  label: string | null;
  expiresAt: string;
  revokedAt: string | null;
  active: boolean;
  createdAt: string;
}

function scanLink(token: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}${base}/scan/${token}`;
}

export function OrganizerEventTeamDialog({
  event,
  open,
  onOpenChange,
}: {
  event: EventSummary | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const eventId = event?.id ?? 0;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"scanner" | "manager">("scanner");
  const [linkLabel, setLinkLabel] = useState("");

  const staffQuery = useQuery<StaffMember[]>({
    queryKey: ["organizer", "events", eventId, "staff"],
    queryFn: () => customFetch<StaffMember[]>(`/api/organizer/events/${eventId}/staff`),
    enabled: open && eventId > 0,
  });

  const tokensQuery = useQuery<ScanToken[]>({
    queryKey: ["organizer", "events", eventId, "scan-tokens"],
    queryFn: () => customFetch<ScanToken[]>(`/api/organizer/events/${eventId}/scan-tokens`),
    enabled: open && eventId > 0,
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      customFetch<StaffMember>(`/api/organizer/events/${eventId}/staff`, {
        method: "POST",
        body: JSON.stringify({ email, role }),
      }),
    onSuccess: () => {
      setEmail("");
      queryClient.invalidateQueries({ queryKey: ["organizer", "events", eventId, "staff"] });
      toast({ title: "Membre ajouté", description: "La personne peut accéder à l'espace contrôle." });
    },
    onError: (err: unknown) => {
      const message =
        err && typeof err === "object" && "data" in err
          ? String((err as { data: { error?: string } }).data?.error ?? "Erreur")
          : "Impossible d'ajouter ce membre.";
      toast({ title: "Erreur", description: message, variant: "destructive" });
    },
  });

  const revokeStaffMutation = useMutation({
    mutationFn: (staffId: number) =>
      customFetch(`/api/organizer/events/${eventId}/staff/${staffId}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organizer", "events", eventId, "staff"] });
      toast({ title: "Accès révoqué" });
    },
  });

  const createTokenMutation = useMutation({
    mutationFn: () =>
      customFetch<ScanToken>(`/api/organizer/events/${eventId}/scan-tokens`, {
        method: "POST",
        body: JSON.stringify({ label: linkLabel || undefined }),
      }),
    onSuccess: (data) => {
      setLinkLabel("");
      queryClient.invalidateQueries({ queryKey: ["organizer", "events", eventId, "scan-tokens"] });
      toast({
        title: "Lien créé",
        description: "Partagez ce lien : le bénévole scannera les QR, le serveur validera l'entrée.",
      });
      navigator.clipboard?.writeText(scanLink(data.token)).catch(() => undefined);
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible de créer le lien.", variant: "destructive" });
    },
  });

  const revokeTokenMutation = useMutation({
    mutationFn: (tokenId: number) =>
      customFetch(`/api/organizer/events/${eventId}/scan-tokens/${tokenId}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organizer", "events", eventId, "scan-tokens"] });
      toast({ title: "Lien révoqué" });
    },
  });

  const copyLink = (token: string) => {
    navigator.clipboard?.writeText(scanLink(token));
    toast({ title: "Lien copié" });
  };

  const activeStaff = (staffQuery.data ?? []).filter((m) => m.active);
  const activeTokens = (tokensQuery.data ?? []).filter((t) => t.active);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-dark border-white/15 text-white max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-white">
            <Users className="w-5 h-5 text-cyan-400" />
            Équipe de contrôle
          </DialogTitle>
          <DialogDescription className="text-[#A0A0A0]">
            {event?.title ?? "Événement"} — staff avec compte ou lien bénévole pour valider les
            billets au scan (serveur).
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-4">
          <h4 className="text-sm font-semibold text-white flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-cyan-400" />
            Membres avec compte
          </h4>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="staff-email" className="text-white/80 text-xs">
                E-mail du membre
              </Label>
              <Input
                id="staff-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="prenom@exemple.com"
                className="glass border-white/15 bg-white/5 text-white"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-white/80 text-xs">Rôle</Label>
              <Select value={role} onValueChange={(v) => setRole(v as "scanner" | "manager")}>
                <SelectTrigger className="glass border-white/15 bg-white/5 text-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="scanner">Scanner — valider à l&apos;entrée</SelectItem>
                  <SelectItem value="manager">Manager — scan + liste billets</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button
              variant="accent"
              className="w-full rounded-xl"
              disabled={!email.trim() || inviteMutation.isPending}
              onClick={() => inviteMutation.mutate()}
            >
              Inviter
            </Button>
          </div>

          {staffQuery.isLoading ? (
            <Skeleton className="h-16 rounded-xl bg-white/8" />
          ) : activeStaff.length === 0 ? (
            <p className="text-xs text-[#A0A0A0]">Aucun membre actif pour l&apos;instant.</p>
          ) : (
            <ul className="space-y-2">
              {activeStaff.map((member) => (
                <li
                  key={member.id}
                  className="flex items-center justify-between gap-2 glass rounded-xl px-3 py-2 border border-white/10"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{member.name}</p>
                    <p className="text-xs text-[#A0A0A0] truncate">
                      {member.email} · {member.role === "manager" ? "Manager" : "Scanner"}
                    </p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-red-400 hover:text-red-300 shrink-0"
                    onClick={() => revokeStaffMutation.mutate(member.id)}
                    disabled={revokeStaffMutation.isPending}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4 pt-4 border-t border-white/10">
          <h4 className="text-sm font-semibold text-white flex items-center gap-2">
            <Link2 className="w-4 h-4 text-cyan-400" />
            Lien de scan (bénévoles)
          </h4>
          <p className="text-xs text-[#A0A0A0] leading-relaxed">
            Sans compte : ouvre la page de contrôle. Au scan, le serveur vérifie le paiement et
            marque le billet comme utilisé. Expire automatiquement après l&apos;événement.
          </p>
          <div className="space-y-2">
            <Label htmlFor="link-label" className="text-white/80 text-xs">
              Libellé (optionnel)
            </Label>
            <Input
              id="link-label"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Entrée principale"
              className="glass border-white/15 bg-white/5 text-white"
            />
          </div>
          <Button
            variant="outline"
            className="w-full rounded-xl glass border-cyan-500/30 text-cyan-400"
            disabled={createTokenMutation.isPending}
            onClick={() => createTokenMutation.mutate()}
          >
            Générer un lien
          </Button>

          {tokensQuery.isLoading ? (
            <Skeleton className="h-16 rounded-xl bg-white/8" />
          ) : activeTokens.length === 0 ? (
            <p className="text-xs text-[#A0A0A0]">Aucun lien actif.</p>
          ) : (
            <ul className="space-y-2">
              {activeTokens.map((link) => (
                <li
                  key={link.id}
                  className="glass rounded-xl px-3 py-2 border border-white/10 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-white/80 truncate">
                      {link.label ?? "Lien de scan"} · expire{" "}
                      {new Date(link.expiresAt).toLocaleString("fr-FR")}
                    </p>
                    <div className="flex gap-1 shrink-0">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-cyan-400"
                        onClick={() => copyLink(link.token)}
                      >
                        <Copy className="w-4 h-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-red-400"
                        onClick={() => revokeTokenMutation.mutate(link.id)}
                        disabled={revokeTokenMutation.isPending}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
