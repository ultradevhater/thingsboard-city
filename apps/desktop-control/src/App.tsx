import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import type { TbUser } from "@smartcity/tb-client";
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
  const [user, setUser] = useState<TbUser | null>(null);
  const [booting, setBooting] = useState(true);

  const handleAuthExpired = useCallback(() => {
    setUser(null);
  }, []);

  const client = useMemo(
    () => createDesktopTbClient(baseUrl, handleAuthExpired),
    [baseUrl, handleAuthExpired]
  );

  useEffect(() => {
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
  }, [client]);

  const handleLogin = useCallback(
    async (nextUrl: string, email: string, password: string) => {
      const normalized = nextUrl.trim().replace(/\/+$/, "");
      const targetClient =
        normalized === baseUrl
          ? client
          : createDesktopTbClient(normalized, handleAuthExpired);
      await targetClient.login(email, password);
      const current = await targetClient.getCurrentUser();
      saveDesktopBaseUrl(normalized);
      if (normalized !== baseUrl) {
        setBaseUrl(normalized);
      }
      setUser(current);
    },
    [baseUrl, client, handleAuthExpired]
  );

  const handleLogout = useCallback(async () => {
    await client.logout();
    setUser(null);
  }, [client]);

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b1120] text-sm text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-sky-400" />
        Đang khởi động Trung tâm Điều khiển...
      </div>
    );
  }

  if (!user) {
    return <LoginScreen defaultBaseUrl={baseUrl} onLogin={handleLogin} />;
  }

  return <ConsoleApp client={client} user={user} onLogout={handleLogout} />;
}

export default App;
