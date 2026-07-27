/** Pages navbar « billetterie » (une route par entrée). */
export type BrowsePageId = "decouvrir" | "concerts" | "festivals" | "sports";

export const BROWSE_NAV = [
  { id: "decouvrir" as const, label: "Découvrir", href: "/decouvrir" },
  { id: "concerts" as const, label: "Concerts", href: "/concerts" },
  { id: "festivals" as const, label: "Festivals", href: "/festivals" },
  { id: "sports" as const, label: "Sports", href: "/sports" },
];

export const BROWSE_PAGE_CONFIG: Record<
  BrowsePageId,
  {
    title: string;
    subtitle: string;
    icon?: string;
    /** Catégorie API ; null = page Découvrir (toutes catégories) */
    category: string | null;
  }
> = {
  decouvrir: {
    title: "Découvrir les événements",
    subtitle: "Concerts, festivals, sports et plus — réservez en quelques clics.",
    category: null,
  },
  concerts: {
    title: "Concerts",
    subtitle: "Les meilleures scènes live et artistes de Côte d'Ivoire.",
    icon: "🎵",
    category: "Concert",
  },
  festivals: {
    title: "Festivals",
    subtitle: "Grands rassemblements, musique et culture — ne manquez rien.",
    icon: "🎪",
    category: "Festival",
  },
  sports: {
    title: "Sports",
    subtitle: "Matchs, compétitions et événements sportifs à réserver.",
    icon: "⚽",
    category: "Sports",
  },
};

const CATEGORY_TO_PAGE: Record<string, string> = {
  Concert: "/concerts",
  Festival: "/festivals",
  Sports: "/sports",
};

export function categorySeeAllHref(category: string): string {
  return CATEGORY_TO_PAGE[category] ?? "/decouvrir";
}

export function browsePageIdFromPath(path: string): BrowsePageId | null {
  const p = path.split("?")[0];
  if (p === "/decouvrir") return "decouvrir";
  if (p === "/concerts") return "concerts";
  if (p === "/festivals") return "festivals";
  if (p === "/sports") return "sports";
  return null;
}

export function hrefForCategory(category: string): string {
  return categorySeeAllHref(category);
}
