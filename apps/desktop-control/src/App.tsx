import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { createDemoClient, type TbUser } from "@smartcity/tb-client";
import { ConsoleApp } from "./components/ConsoleApp";
import { LoginScreen } from "./components/LoginScreen";
import {
  DesktopTokenStorage,
  createDesktopTbClient,
  getSavedDesktopBaseUrl,
  saveDesktopBaseUrl,
} from "./lib/tbDesktop";

export function App() {
  const [baseUrl, setBaseUrl] = useState<string>(() => getSavedDesktopBaseUrl());
  const [demoMode, setDemoMode] = useState(false);
  const [user, setUser] = useState<TbUser | null>(null);
  const [booting, setBooting] = useState(true);

  const handleAuthExpired = useCallback(() => {
    setDemoMode(false);
    setUser(null);
  }, []);

  const client = useMemo(
    () => (demoMode ? createDemoClient() : createDesktopTbClient(baseUrl, handleAuthExpired)),
    [baseUrl, demoMode, handleAuthExpired]
  );

  useEffect(() => {
    if (demoMode) {
      setBooting(false);
      return;
    }
    let active = true;
    const restore = async () => {
      setBooting(true);
      try {
        if (!(await client.isAuthenticated())) {
          if (active) setUser(null);
          return;
        }
        const current = await client.getCurrentUser();
        if (active) setUser(current);
      } catch {
        new DesktopTokenStorage().clearTokens();
        if (active) setUser(null);
      } finally {
        if (active) setBooting(false);
      }
    };
    void restore();
    return () => {
      active = false;
    };
  }, [client, demoMode]);

  const handleLogin = useCallback(
    async (nextUrl: string, email: string, password: string) => {
      const normalized = nextUrl.trim().replace(/\/+$/, "");
      const targetClient =
        normalized === baseUrl && !demoMode
          ? client
          : createDesktopTbClient(normalized, handleAuthExpired);
      await targetClient.login(email, password);
      const current = await targetClient.getCurrentUser();
      saveDesktopBaseUrl(normalized);
      setDemoMode(false);
      if (normalized !== baseUrl) {
        setBaseUrl(normalized);
      }
      setUser(current);
    },
    [baseUrl, client, demoMode, handleAuthExpired]
  );

  const handleDemoLogin = useCallback(async () => {
    const demoClient = createDemoClient();
    const current = await demoClient.getCurrentUser();
    setDemoMode(true);
    setUser(current);
  }, []);

  const handleLogout = useCallback(async () => {
    if (!demoMode) {
      await client.logout();
    }
    setDemoMode(false);
    setUser(null);
  }, [client, demoMode]);

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-light-surface text-sm text-light-on-surface-variant">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-light-primary" />
        Đang khởi động Trung tâm Điều khiển...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        defaultBaseUrl={baseUrl}
        onLogin={handleLogin}
        onDemoLogin={handleDemoLogin}
      />
    );
  }

  return <ConsoleApp client={client} user={user} onLogout={handleLogout} />;
}

export default App;
