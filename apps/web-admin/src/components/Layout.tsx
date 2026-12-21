import { useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  Cpu,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  RefreshCw,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import { AUTHORITY_LABEL, formatRelativeTime } from "../lib/tb";
import { StatusBadge } from "./ui";

const NAV_ITEMS = [
  { to: "/", label: "Tổng quan", icon: LayoutDashboard },
  { to: "/devices", label: "Thiết bị", icon: Cpu },
  { to: "/analytics", label: "Biểu đồ", icon: Activity },
  { to: "/config", label: "Ngưỡng", icon: SlidersHorizontal },
  { to: "/alarms", label: "Cảnh báo", icon: Bell, showBadge: true },
  { to: "/users", label: "Người dùng", icon: Users },
] as const;

export function Layout({ children }: { children: ReactNode }) {
  const { user, isDemo, logout } = useAuth();
  const { activeAlarms, transport, lastUpdatedTs, refresh, loading } = useSmartCityData();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const navigate = useNavigate();

  const statusMeta =
    transport === "websocket"
      ? { label: "Trực tuyến", variant: "success" as const }
      : transport === "polling"
        ? { label: isDemo ? "Demo trực tuyến" : "Polling 2.5s", variant: isDemo ? ("berry" as const) : ("warning" as const) }
        : { label: "Ngoại tuyến", variant: "neutral" as const };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-light-surface text-light-on-surface">
      {/* Stitch Top Navigation Shell */}
      <header className="sticky top-0 z-30 border-b border-light-outline-variant bg-light-surface-container-lowest">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low lg:hidden"
              aria-label="Mở điều hướng"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <NavLink to="/" className="flex shrink-0 items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-light-inverse-surface text-light-inverse-on-surface">
                <Network className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-base font-semibold tracking-tight text-light-on-surface">
                SmartCity HVKTMM
              </span>
            </NavLink>

            <nav aria-label="Điều hướng quản trị" className="hidden items-center gap-1 lg:flex">
              {NAV_ITEMS.map((item) => {
                const badgeCount = "showBadge" in item && item.showBadge ? activeAlarms.length : 0;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium tracking-[0.02em] transition-colors duration-100 ${
                        isActive
                          ? "bg-light-primary text-light-on-primary"
                          : "text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface"
                      }`
                    }
                  >
                    <span>{item.label}</span>
                    {badgeCount > 0 && (
                      <span
                        className="tabular-nums inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-light-primary-container px-1.5 font-mono text-[11px] font-medium text-white ring-1 ring-white/25"
                      >
                        {badgeCount}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <span className="hidden font-mono text-[11px] text-light-on-surface-variant xl:inline tabular-nums">
              {formatRelativeTime(lastUpdatedTs ?? undefined)}
            </span>

            <StatusBadge label={statusMeta.label} variant={statusMeta.variant} dot />

            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing || loading}
              title="Làm mới dữ liệu"
              aria-label="Làm mới dữ liệu"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50 lg:h-9 lg:w-9"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            </button>

            <div className="hidden items-center gap-2.5 border-l border-light-outline-variant pl-3 sm:flex">
              <div className="text-right leading-tight">
                <p className="text-xs font-semibold text-light-on-surface">Quản trị viên</p>
                <p className="max-w-[140px] truncate font-mono text-[11px] text-light-on-surface-variant" title={AUTHORITY_LABEL[user?.authority ?? ""] ?? user?.authority}>
                  {user?.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant transition-colors hover:border-light-error/40 hover:bg-light-error-container hover:text-light-on-error-container lg:h-9 lg:w-9"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Responsive mobile/tablet dropdown navigation */}
        {mobileMenuOpen && (
          <div className="border-t border-light-outline-variant bg-light-surface-container-lowest px-4 py-3 lg:hidden">
            <nav className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const badgeCount = "showBadge" in item && item.showBadge ? activeAlarms.length : 0;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                        isActive
                          ? "bg-light-primary text-light-on-primary"
                          : "bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface"
                      }`
                    }
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </span>
                    {badgeCount > 0 && (
                      <span className="tabular-nums rounded-full bg-warning-container px-1.5 font-mono text-[11px] text-on-warning-container">
                        {badgeCount}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
            <div className="mt-3 flex items-center justify-between border-t border-light-outline-variant pt-3 sm:hidden">
              <span className="truncate font-mono text-xs text-light-on-surface-variant">
                {user?.email}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-light-outline-variant px-3 py-1.5 text-xs font-medium text-light-on-surface"
              >
                <LogOut className="h-3.5 w-3.5" />
                Đăng xuất
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
