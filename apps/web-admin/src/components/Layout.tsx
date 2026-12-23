import { useEffect, useMemo, useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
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
import {
  formatAlarmTypeLabel,
  formatDeviceLabel,
  type TbAlarm,
} from "@smartcity/tb-client";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import { AUTHORITY_LABEL, formatRelativeTime } from "../lib/tb";
import { StatusBadge } from "./ui";

const SEVERITY_RANK: Record<string, number> = {
  CRITICAL: 4,
  MAJOR: 3,
  WARNING: 2,
  MINOR: 1,
  INDETERMINATE: 0,
};

function pickTopAlarm(alarms: TbAlarm[]): TbAlarm | null {
  if (alarms.length === 0) return null;
  return [...alarms].sort((a, b) => {
    const diff = (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0);
    if (diff !== 0) return diff;
    return b.createdTime - a.createdTime;
  })[0];
}

const NAV_ITEMS = [
  { to: "/", label: "Tổng quan", icon: LayoutDashboard },
  { to: "/devices", label: "Thiết bị", icon: Cpu },
  { to: "/analytics", label: "Biểu đồ", icon: Activity },
  { to: "/config", label: "Ngưỡng", icon: SlidersHorizontal },
  { to: "/alarms", label: "Cảnh báo", icon: Bell, showBadge: true },
  { to: "/users", label: "Người dùng", icon: Users },
] as const;

export function Layout({ children }: { children: ReactNode }) {
  const { client, user, isDemo, logout } = useAuth();
  const { activeAlarms, transport, lastUpdatedTs, refresh, refreshAlarms, loading } = useSmartCityData();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dismissedAlarmId, setDismissedAlarmId] = useState<string | null>(null);
  const [ackingBanner, setAckingBanner] = useState(false);
  const navigate = useNavigate();

  const topAlarm = useMemo(() => pickTopAlarm(activeAlarms), [activeAlarms]);

  useEffect(() => {
    if (topAlarm && dismissedAlarmId && topAlarm.id.id !== dismissedAlarmId) {
      setDismissedAlarmId(null);
    }
    if (!topAlarm && dismissedAlarmId) {
      setDismissedAlarmId(null);
    }
  }, [topAlarm, dismissedAlarmId]);

  const showTopAlert = Boolean(topAlarm && topAlarm.id.id !== dismissedAlarmId);
  const isCriticalBanner = topAlarm?.severity === "CRITICAL";

  const handleAckTopAlarm = async () => {
    if (!topAlarm) return;
    setAckingBanner(true);
    try {
      await client.alarms.ackAlarm(topAlarm.id.id);
      await refreshAlarms();
      setDismissedAlarmId(topAlarm.id.id);
    } finally {
      setAckingBanner(false);
    }
  };

  const statusMeta =
    transport === "websocket"
      ? { label: "Trực tuyến", variant: "success" as const }
      : transport === "polling"
        ? { label: isDemo ? "Demo" : "Polling 2.5s", variant: isDemo ? ("berry" as const) : ("warning" as const) }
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

            <div className="hidden items-center gap-2 border-l border-light-outline-variant pl-3 sm:flex">
              <p
                className="max-w-[150px] truncate font-mono text-[11px] text-light-on-surface-variant"
                title={AUTHORITY_LABEL[user?.authority ?? ""] ?? user?.authority}
              >
                {user?.email}
              </p>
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

      {/* High-Contrast Top Alert Notification Bar */}
      {showTopAlert && topAlarm && (
        <div
          role="alert"
          aria-live="assertive"
          className={`sticky top-16 z-20 border-b ${
            isCriticalBanner
              ? "border-light-error bg-light-error text-light-on-error"
              : "border-light-primary bg-light-primary text-light-on-primary"
          }`}
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5 text-sm font-semibold">
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                {isCriticalBanner && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                )}
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
              </span>
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {isCriticalBanner ? "KHẨN CẤP" : "CẢNH BÁO"} · {formatAlarmTypeLabel(topAlarm.type)} —{" "}
                {formatDeviceLabel(topAlarm.originatorName)}
              </span>
              {activeAlarms.length > 1 && (
                <span className="tabular-nums shrink-0 rounded-full bg-white/20 px-2 py-0.5 font-mono text-[11px] font-medium text-white">
                  +{activeAlarms.length - 1}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {topAlarm.status === "ACTIVE_UNACK" && (
                <button
                  type="button"
                  disabled={ackingBanner}
                  onClick={() => void handleAckTopAlarm()}
                  className="rounded-sm bg-white px-3 py-1 text-xs font-semibold text-light-on-surface transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  Xác nhận
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate("/alarms")}
                className="rounded-sm border border-white/40 bg-white/10 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-white/20"
              >
                Xem
              </button>
              <button
                type="button"
                onClick={() => setDismissedAlarmId(topAlarm.id.id)}
                aria-label="Ẩn thông báo cảnh báo"
                title="Ẩn thông báo"
                className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-white/90 transition-colors hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
