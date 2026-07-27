import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { ApiError, customFetch } from "@workspace/api-client-react";
import {
  type AdminSession,
  readAdminSession,
  writeAdminSession,
  clearAdminSession,
  readAdminToken,
  writeAdminToken,
} from "@/lib/adminAuth";

export type AdminLoginResult =
  | { ok: true }
  | { ok: false; error: string; code?: string };

interface AdminAuthContextType {
  admin: AdminSession | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<AdminLoginResult>;
  logout: () => void;
}

const AdminAuthContext = createContext<AdminAuthContextType | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminSession | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function restore() {
      const session = readAdminSession();
      const storedToken = readAdminToken();

      if (!session || !storedToken) {
        clearAdminSession();
        if (!cancelled) {
          setAdmin(null);
          setToken(null);
          setIsLoading(false);
        }
        return;
      }

      try {
        await customFetch("/api/admin/me", {
          headers: { Authorization: `Bearer ${storedToken}` },
        });
        if (!cancelled) {
          setAdmin(session);
          setToken(storedToken);
        }
      } catch {
        clearAdminSession();
        if (!cancelled) {
          setAdmin(null);
          setToken(null);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = async (email: string, password: string): Promise<AdminLoginResult> => {
    try {
      const data = await customFetch<{
        token: string;
        admin: { email: string; name: string; role: "platform_admin" };
      }>("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const session: AdminSession = {
        email: data.admin.email,
        name: data.admin.name,
        role: data.admin.role,
        loggedInAt: new Date().toISOString(),
      };
      writeAdminSession(session);
      writeAdminToken(data.token);
      setAdmin(session);
      setToken(data.token);
      return { ok: true };
    } catch (err) {
      clearAdminSession();
      setAdmin(null);
      setToken(null);

      if (err instanceof ApiError) {
        const data = err.data as { error?: string; code?: string } | null;
        if (err.status === 403 || data?.code === "ADMIN_IP_DENIED") {
          return {
            ok: false,
            code: data?.code ?? "ADMIN_IP_DENIED",
            error:
              "Accès admin restreint : connectez-vous via le VPN / une IP autorisée.",
          };
        }
        if (err.status === 401) {
          return { ok: false, error: "Identifiants administrateur incorrects." };
        }
      }

      return { ok: false, error: "Connexion admin impossible. Réessayez." };
    }
  };

  const logout = () => {
    clearAdminSession();
    setAdmin(null);
    setToken(null);
  };

  return (
    <AdminAuthContext.Provider value={{ admin, token, isLoading, login, logout }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error("useAdminAuth must be used within an AdminAuthProvider");
  }
  return ctx;
}
