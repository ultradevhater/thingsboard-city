import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createDemoClient, type TbUser, type ThingsBoardClient } from "@smartcity/tb-client";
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
  isDemo: boolean;
  loading: boolean;
  login: (email: string, password: string, customBaseUrl?: string) => Promise<void>;
  loginDemo: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [baseUrl, setBaseUrl] = useState<string>(() => getSavedBaseUrl());
  const [isDemo, setIsDemo] = useState<boolean>(false);
  const [user, setUser] = useState<TbUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const handleAuthExpired = useCallback(() => {
    setIsDemo(false);
    setUser(null);
  }, []);

  const client = useMemo(
    () => (isDemo ? createDemoClient() : createWebTbClient(baseUrl, handleAuthExpired)),
    [baseUrl, handleAuthExpired, isDemo]
  );

  useEffect(() => {
    if (isDemo) {
      setLoading(false);
      return;
    }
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
  }, [client, isDemo]);

  const login = useCallback(
    async (email: string, password: string, customBaseUrl?: string) => {
      const normalizedUrl = (customBaseUrl ?? baseUrl).trim().replace(/\/+$/, "");
      const targetClient =
        normalizedUrl === baseUrl && !isDemo
          ? client
          : createWebTbClient(normalizedUrl, handleAuthExpired);

      await targetClient.login(email.trim(), password);
      const currentUser = await targetClient.getCurrentUser();

      saveBaseUrl(normalizedUrl);
      setIsDemo(false);
      if (normalizedUrl !== baseUrl) {
        setBaseUrl(normalizedUrl);
      }
      setUser(currentUser);
    },
    [baseUrl, client, handleAuthExpired, isDemo]
  );

  const loginDemo = useCallback(async () => {
    const demoClient = createDemoClient();
    const currentUser = await demoClient.getCurrentUser();
    setIsDemo(true);
    setUser(currentUser);
  }, []);

  const logout = useCallback(async () => {
    if (!isDemo) {
      await client.logout();
    }
    setIsDemo(false);
    setUser(null);
  }, [client, isDemo]);

  const value = useMemo<AuthContextValue>(
    () => ({ client, user, baseUrl, isDemo, loading, login, loginDemo, logout }),
    [client, user, baseUrl, isDemo, loading, login, loginDemo, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
