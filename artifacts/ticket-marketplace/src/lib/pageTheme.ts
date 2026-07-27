/** Routes that use the dark cinematic + glassmorphism shell */
export const CINEMATIC_ROUTES = [
  "/",
  "/decouvrir",
  "/concerts",
  "/festivals",
  "/sports",
  "/events",
  "/cart",
  "/checkout",
  "/organizer",
];

const CINEMATIC_PREFIXES = ["/events", "/organizer", "/checkout", "/account"];

export function isCinematicRoute(path: string): boolean {
  const p = path.split("?")[0];
  if (p === "/" || p === "") return true;
  if (
    p === "/decouvrir" ||
    p === "/concerts" ||
    p === "/festivals" ||
    p === "/sports" ||
    p === "/cart"
  ) {
    return true;
  }
  return CINEMATIC_PREFIXES.some((prefix) => p.startsWith(prefix));
}

export function isOrganizerRoute(path: string): boolean {
  return path.split("?")[0].startsWith("/organizer");
}

/** Lien magique bénévole — plein écran sans navbar */
export function isVolunteerScanRoute(path: string): boolean {
  const p = path.split("?")[0];
  return p.startsWith("/scan/");
}

/** Espace super admin — layout dédié, hors shell marketplace */
export function isAdminRoute(path: string): boolean {
  const p = path.split("?")[0];
  return p === "/adminBillet" || p.startsWith("/adminBillet/");
}
