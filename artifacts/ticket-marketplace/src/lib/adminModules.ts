import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Users,
  Building2,
  CalendarDays,
  ShoppingBag,
  Wallet,
  Banknote,
  TrendingUp,
  RotateCcw,
  AlertTriangle,
  ScrollText,
  Smartphone,
} from "lucide-react";

export type AdminModule = {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  match: "exact" | "prefix";
};

/**
 * Modules admin branchés sur l'API.
 * Focus organisateur : vérification, ventes, remboursements, litiges, reversements, audit.
 */
export const ADMIN_MODULES: AdminModule[] = [
  {
    href: "/adminBillet",
    label: "Vue d'ensemble",
    description: "KPI plateforme — ventes, users, events, incidents",
    icon: LayoutDashboard,
    match: "exact",
  },
  {
    href: "/adminBillet/utilisateurs",
    label: "Utilisateurs",
    description: "Comptes acheteurs, rôles, suspension / ban",
    icon: Users,
    match: "prefix",
  },
  {
    href: "/adminBillet/organisateurs",
    label: "Organisateurs",
    description: "Vérification, suspension, commissions",
    icon: Building2,
    match: "prefix",
  },
  {
    href: "/adminBillet/ventes",
    label: "Ventes",
    description: "Surveillance CA, orga, types de billets",
    icon: TrendingUp,
    match: "prefix",
  },
  {
    href: "/adminBillet/portefeuilles",
    label: "Portefeuilles",
    description: "Demandes KYC, validation accès payout",
    icon: Wallet,
    match: "prefix",
  },
  {
    href: "/adminBillet/versements",
    label: "Versements",
    description: "Validation des reversements organisateurs",
    icon: Banknote,
    match: "prefix",
  },
  {
    href: "/adminBillet/remboursements",
    label: "Remboursements",
    description: "File remboursements — clawback ledger",
    icon: RotateCcw,
    match: "prefix",
  },
  {
    href: "/adminBillet/litiges",
    label: "Litiges",
    description: "Incidents commande liés aux organisateurs",
    icon: AlertTriangle,
    match: "prefix",
  },
  {
    href: "/adminBillet/evenements",
    label: "Événements",
    description: "Modération, publication, suspension, signalements",
    icon: CalendarDays,
    match: "prefix",
  },
  {
    href: "/adminBillet/commandes",
    label: "Commandes",
    description: "Suivi détaillé, billets, actions",
    icon: ShoppingBag,
    match: "prefix",
  },
  {
    href: "/adminBillet/mobile",
    label: "App mobile",
    description: "Clients Ticket-Booker — achats, transferts, config",
    icon: Smartphone,
    match: "prefix",
  },
  {
    href: "/adminBillet/journal",
    label: "Journal d'audit",
    description: "Historique global des actions admin",
    icon: ScrollText,
    match: "prefix",
  },
];

export function isAdminModuleActive(location: string, mod: AdminModule) {
  const path = location.split("?")[0];
  if (mod.match === "exact") return path === mod.href;
  return path === mod.href || path.startsWith(`${mod.href}/`);
}

export function getAdminModule(path: string): AdminModule | undefined {
  const p = path.split("?")[0];
  if (p === "/adminBillet" || p === "/adminBillet/") {
    return ADMIN_MODULES[0];
  }
  return ADMIN_MODULES.find(
    (m) => m.href !== "/adminBillet" && (p === m.href || p.startsWith(`${m.href}/`)),
  );
}
