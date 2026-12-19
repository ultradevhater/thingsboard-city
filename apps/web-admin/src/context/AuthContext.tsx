import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { TbUser, ThingsBoardClient } from "@smartcity/tb-client";
import {
  LocalStorageTokenStorage,
  createWebTbClient,
  getSavedBaseUrl,
  saveBaseUrl,
} from "../lib/tb";

interface AuthContextValue {
  client: ThingsBoardClient;
  user: TbUser | null;
  baseUrl: string;
  loading: boolean;
  login: (email: string, password: string, customBaseUrl?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [baseUrl, setBaseUrl] = useState<string>(() => getSavedBaseUrl());
  const [user, setUser] = useState<TbUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const handleAuthExpired = useCallback(() => {
    setUser(null);
  }, []);

  const client = useMemo(
    () => createWebTbClient(baseUrl, handleAuthExpired),
    [baseUrl, handleAuthExpired]
  );

  useEffect(() => {
    let active = true;
    const restore = async () => {
      setLoading(true);
      try {
        const authed = await client.isAuthenticated();
        if (!authed) {
          if (active) setUser(null);
          return;
        }
        const currentUser = await client.getCurrentUser();
        if (active) setUser(currentUser);
      } catch {
        new LocalStorageTokenStorage().clearTokens();
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    void restore();
    return () => {
      active = false;
    };
  }, [client]);

  const login = useCallback(
    async (email: string, password: string, customBaseUrl?: string) => {
      const normalizedUrl = (customBaseUrl ?? baseUrl).trim().replace(/\/+$/, "");
      const targetClient =
        normalizedUrl === baseUrl
          ? client
          : createWebTbClient(normalizedUrl, handleAuthExpired);

      await targetClient.login(email.trim(), password);
      const currentUser = await targetClient.getCurrentUser();

      saveBaseUrl(normalizedUrl);
      if (normalizedUrl !== baseUrl) {
        setBaseUrl(normalizedUrl);
      }
      setUser(currentUser);
    },
    [baseUrl, client, handleAuthExpired]
  );

  const logout = useCallback(async () => {
    await client.logout();
    setUser(null);
  }, [client]);

  const value = useMemo<AuthContextValue>(
    () => ({ client, user, baseUrl, loading, login, logout }),
    [client, user, baseUrl, loading, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
