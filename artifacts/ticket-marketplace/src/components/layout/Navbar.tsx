import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { ShoppingCart, Menu, LayoutDashboard } from "lucide-react";
import { useGetCart } from "@workspace/api-client-react";
import { getGetCartQueryKey } from "@workspace/api-client-react";
import { useState, useEffect } from "react";
import { isCinematicRoute } from "@/lib/pageTheme";
import { Sheet, SheetContent, SheetTrigger, SheetTitle, SheetHeader } from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { BROWSE_NAV } from "@/lib/eventsNav";

const NAV_LINKS = BROWSE_NAV.map(({ href, label }) => ({ href, label }));

export function Navbar() {
  const { user, logout } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [location] = useLocation();

  const isCinematic = isCinematicRoute(location);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, [location]);

  const { data: cart } = useGetCart({
    query: {
      queryKey: getGetCartQueryKey(),
    },
  });

  const cartItemsCount = cart?.items.reduce((acc, item) => acc + item.quantity, 0) ?? 0;
  const isOrganizer = user?.role === "organizer";
  const isTransparent = isCinematic && !scrolled;

  const linkClass = cn(
    "text-sm font-medium transition-colors whitespace-nowrap",
    isTransparent || (isCinematic && scrolled)
      ? "text-white/80 hover:text-white"
      : "text-muted-foreground hover:text-foreground",
  );

  return (
    <header
      className={cn(
        "fixed top-0 left-0 right-0 z-50 w-full h-[72px] transition-all duration-500",
        isTransparent
          ? "bg-transparent border-transparent"
          : isCinematic
            ? "border-b border-white/10 glass-dark shadow-md"
            : "border-b border-border/40 bg-background/95 backdrop-blur-md shadow-sm",
      )}
    >
      <div className="page-container h-full">
        <div className="grid h-full grid-cols-[1fr_auto_1fr] items-center gap-4">
          {/* Logo */}
          <div className="flex items-center min-w-0">
            <Link href="/" className="flex items-center shrink-0">
              <span
                className={cn(
                  "text-2xl font-bold tracking-tighter transition-colors",
                  isTransparent || (isCinematic && scrolled) ? "text-white" : "text-primary",
                )}
              >
                BilletCI
              </span>
            </Link>
          </div>

          {/* Navigation centrée */}
          <nav className="hidden md:flex items-center justify-center gap-8">
            {NAV_LINKS.map(({ href, label }) => {
              const path = location.split("?")[0];
              const isActive = path === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(linkClass, isActive && "text-white font-semibold")}
                >
                  {label}
                </Link>
              );
            })}
          </nav>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 md:gap-3 min-w-0">
            <Link
              href="/cart"
              className={cn(
                "relative p-2 rounded-full transition-colors",
                isTransparent || (isCinematic && scrolled)
                  ? "text-white hover:bg-white/15"
                  : "text-foreground hover:bg-muted",
              )}
              aria-label={
                cartItemsCount > 0
                  ? `Panier, ${cartItemsCount} billet${cartItemsCount > 1 ? "s" : ""}`
                  : "Panier"
              }
            >
              <ShoppingCart className="h-5 w-5" />
              {cartItemsCount > 0 && (
                <span
                  className="absolute -top-0.5 -right-0.5 min-h-[1.125rem] min-w-[1.125rem] px-1 rounded-full bg-[#FF6B00] text-[10px] font-bold leading-none text-white flex items-center justify-center ring-2 ring-[#050505] shadow-md"
                  aria-hidden
                >
                  {cartItemsCount > 99 ? "99+" : cartItemsCount}
                </span>
              )}
            </Link>

            <div className="hidden md:flex items-center gap-3">
              {user ? (
                <>
                  {isOrganizer && (
                    <Link href="/organizer" className={cn(linkClass, "flex items-center gap-1.5")}>
                      <LayoutDashboard className="h-4 w-4" />
                      <span className="hidden lg:inline">Organiser</span>
                    </Link>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" className="relative h-9 w-9 rounded-full p-0">
                        <Avatar className="h-9 w-9">
                          <AvatarImage src={user.avatarUrl || ""} alt={user.name} />
                          <AvatarFallback>{user.name.charAt(0).toUpperCase()}</AvatarFallback>
                        </Avatar>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-56" align="end" forceMount>
                      <div className="flex items-center justify-start gap-2 p-2">
                        <div className="flex flex-col space-y-1 leading-none">
                          <p className="font-medium">{user.name}</p>
                          <p className="w-[200px] truncate text-sm text-muted-foreground">
                            {user.email}
                          </p>
                        </div>
                      </div>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/account" className="w-full cursor-pointer">
                          Profil
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href="/account/tickets" className="w-full cursor-pointer">
                          Mes billets
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href="/staff" className="w-full cursor-pointer">
                          Espace contrôle
                        </Link>
                      </DropdownMenuItem>
                      {isOrganizer && (
                        <DropdownMenuItem asChild>
                          <Link href="/organizer" className="w-full cursor-pointer">
                            Espace organisateur
                          </Link>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="cursor-pointer text-destructive focus:text-destructive"
                        onClick={() => logout()}
                      >
                        Se déconnecter
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              ) : (
                <>
                  <Link href="/login" className={linkClass}>
                    Connexion
                  </Link>
                  <Button
                    asChild
                    size="sm"
                    variant="accent"
                    className="rounded-full h-9 px-5"
                  >
                    <Link href="/register">S&apos;inscrire</Link>
                  </Button>
                </>
              )}
            </div>

            <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "md:hidden",
                    isTransparent || (isCinematic && scrolled)
                      ? "text-white hover:bg-white/15"
                      : "",
                  )}
                >
                  <Menu className="h-6 w-6" />
                  <span className="sr-only">Menu</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="pr-0">
                <SheetHeader>
                  <SheetTitle className="text-left">Menu</SheetTitle>
                </SheetHeader>
                <div className="flex flex-col gap-4 py-4 pr-6">
                  {NAV_LINKS.map(({ href, label }) => (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="block px-2 py-1 text-lg"
                    >
                      {label}
                    </Link>
                  ))}
                  {(isOrganizer || !user) && (
                    <Link
                      href="/organizer"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="block px-2 py-1 text-lg flex items-center gap-2"
                    >
                      <LayoutDashboard className="h-5 w-5" /> Espace organisateur
                    </Link>
                  )}
                  <div className="my-4 h-px bg-border" />
                  {user ? (
                    <>
                      <Link
                        href="/account"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="block px-2 py-1 text-lg"
                      >
                        Profil
                      </Link>
                      <Link
                        href="/account/tickets"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="block px-2 py-1 text-lg"
                      >
                        Mes billets
                      </Link>
                      <Link
                        href="/staff"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="block px-2 py-1 text-lg"
                      >
                        Espace contrôle
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          logout();
                          setIsMobileMenuOpen(false);
                        }}
                        className="block w-full text-left px-2 py-1 text-lg text-destructive"
                      >
                        Se déconnecter
                      </button>
                    </>
                  ) : (
                    <div className="flex flex-col gap-2 mt-4">
                      <Button asChild variant="outline" className="w-full justify-start">
                        <Link href="/login" onClick={() => setIsMobileMenuOpen(false)}>
                          Connexion
                        </Link>
                      </Button>
                      <Button asChild variant="accent" className="w-full justify-start text-white">
                        <Link href="/register" onClick={() => setIsMobileMenuOpen(false)}>
                          S&apos;inscrire
                        </Link>
                      </Button>
                    </div>
                  )}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </header>
  );
}
