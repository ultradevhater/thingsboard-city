import { useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  Building2,
  Cpu,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import { AUTHORITY_LABEL, formatRelativeTime } from "../lib/tb";

const NAV_ITEMS = [
  { to: "/", label: "Tổng quan & Bản đồ", icon: LayoutDashboard },
  { to: "/devices", label: "Quản lý Thiết bị", icon: Cpu },
  { to: "/analytics", label: "Biểu đồ Lịch sử", icon: Activity },
  { to: "/config", label: "Cấu hình Ngưỡng", icon: SlidersHorizontal },
  { to: "/alarms", label: "Quản lý Cảnh báo", icon: Bell, showBadge: true },
  { to: "/users", label: "Người dùng & Khách hàng", icon: Users },
] as const;

const PAGE_TITLES: Record<string, string> = {
  "/": "Tổng quan & Bản đồ Đô thị",
  "/devices": "Quản lý Thiết bị IoT",
  "/analytics": "Biểu đồ Dữ liệu Lịch sử",
  "/config": "Cấu hình Ngưỡng Tự động",
  "/alarms": "Quản lý Cảnh báo Hệ thống",
  "/users": "Người dùng & Khách hàng",
};

export function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { activeAlarms, transport, lastUpdatedTs, refresh, loading } = useSmartCityData();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const pageTitle = PAGE_TITLES[location.pathname] ?? "Smart City Admin";

  const transportMeta =
    transport === "websocket"
      ? { label: "WebSocket trực tiếp", dot: "bg-emerald-500", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" }
      : transport === "polling"
        ? { label: "Polling 2.5s", dot: "bg-sky-500", cls: "bg-sky-50 text-sky-700 border-sky-200" }
        : { label: "Ngoại tuyến", dot: "bg-slate-400", cls: "bg-slate-100 text-slate-600 border-slate-200" };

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

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 text-white shadow-sm">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-white">SmartCity HVKTMM</p>
            <p className="text-[11px] font-medium text-slate-400">ThingsBoard Admin</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Đóng menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const badgeCount = "showBadge" in item && item.showBadge ? activeAlarms.length : 0;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-sky-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`
              }
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {badgeCount > 0 && (
                <span className="tabular-nums rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {badgeCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <div className="rounded-lg bg-slate-800/70 p-3">
          <p className="truncate text-xs font-semibold text-white">{user?.email}</p>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">
            {AUTHORITY_LABEL[user?.authority ?? ""] ?? user?.authority ?? "—"}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Đăng xuất
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 shadow-xl">{sidebarContent}</aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Mở menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">
                {pageTitle}
              </h1>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                Cập nhật gần nhất: {formatRelativeTime(lastUpdatedTs ?? undefined)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${transportMeta.cls}`}
            >
              <span className={`h-2 w-2 rounded-full ${transportMeta.dot}`} />
              <span className="hidden sm:inline">{transportMeta.label}</span>
            </span>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
