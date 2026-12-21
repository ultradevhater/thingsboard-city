import { useEffect, useState } from "react";
import { Building2, Loader2, UserCheck, Users } from "lucide-react";
import { TbApiError, type TbCustomer, type TbUser } from "@smartcity/tb-client";
import { NoticeBanner, SurfaceCard } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { AUTHORITY_LABEL } from "../lib/tb";

export function UsersPage() {
  const { client, user } = useAuth();
  const [customers, setCustomers] = useState<TbCustomer[]>([]);
  const [users, setUsers] = useState<TbUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      setForbidden(false);
      try {
        const [custPage, userPage] = await Promise.all([
          client.devices.listCustomers(50, 0),
          client.devices.listUsers(50, 0),
        ]);
        if (!active) return;
        setCustomers(custPage.data);
        setUsers(userPage.data);
      } catch (err) {
        if (!active) return;
        if (err instanceof TbApiError && err.status === 403) {
          setForbidden(true);
        } else {
          setError(err instanceof Error ? err.message : "Không thể tải dữ liệu người dùng");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [client]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-light leading-tight tracking-[-0.02em] text-light-on-surface sm:text-[36px]">
          Người dùng
        </h1>
        <p className="mt-1 text-sm text-light-on-surface-variant">
          Thông tin tài khoản hiện tại, khách hàng và danh sách người vận hành ThingsBoard
        </p>
      </div>

      {/* Obsidian Profile Card */}
      <div className="rounded-xl bg-light-inverse-surface p-5 text-light-inverse-on-surface">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-light-primary text-light-on-primary">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-light-inverse-on-surface">
              Tài khoản đang đăng nhập
            </h2>
            <p className="font-mono text-xs text-dark-on-surface-variant">{user?.email}</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-dark-surface-container-high p-3">
            <p className="text-[11px] text-dark-on-surface-variant">Vai trò</p>
            <p className="mt-0.5 text-xs font-semibold text-light-inverse-on-surface">
              {AUTHORITY_LABEL[user?.authority ?? ""] ?? user?.authority ?? "—"}
            </p>
          </div>
          <div className="rounded-lg bg-dark-surface-container-high p-3">
            <p className="text-[11px] text-dark-on-surface-variant">Họ tên</p>
            <p className="mt-0.5 text-xs font-semibold text-light-inverse-on-surface">
              {[user?.firstName, user?.lastName].filter(Boolean).join(" ") || "Chưa cập nhật"}
            </p>
          </div>
          <div className="rounded-lg bg-dark-surface-container-high p-3">
            <p className="text-[11px] text-dark-on-surface-variant">Tenant ID</p>
            <p className="mt-0.5 truncate font-mono text-[11px] font-medium text-light-inverse-on-surface">
              {user?.tenantId?.id ?? "—"}
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <SurfaceCard className="flex items-center justify-center py-12 text-sm text-light-on-surface-variant">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-light-primary" />
          Đang tải danh sách khách hàng và người dùng...
        </SurfaceCard>
      ) : forbidden ? (
        <NoticeBanner tone="warn">
          <strong>Giới hạn quyền truy cập (HTTP 403):</strong> Tài khoản hiện tại không phải Tenant
          Admin nên không thể xem danh sách khách hàng và người dùng trên ThingsBoard.
        </NoticeBanner>
      ) : error ? (
        <NoticeBanner tone="err">{error}</NoticeBanner>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <SurfaceCard className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-light-outline-variant px-5 py-3.5">
              <Building2 className="h-4 w-4 text-light-primary" />
              <h3 className="text-sm font-semibold text-light-on-surface">
                Danh sách Khách hàng ({customers.length})
              </h3>
            </div>
            {customers.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-light-on-surface-variant">
                Chưa có khách hàng (Customer) nào được tạo.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-light-outline-variant bg-light-surface-container-low text-xs font-medium uppercase tracking-wide text-light-on-surface-variant">
                    <tr>
                      <th className="px-5 py-2.5">Tên đơn vị</th>
                      <th className="px-5 py-2.5">Email</th>
                      <th className="px-5 py-2.5">Điện thoại</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-surface-container-high">
                    {customers.map((c) => (
                      <tr key={c.id.id} className="hover:bg-light-surface-container-low/60">
                        <td className="px-5 py-3 text-xs font-semibold text-light-on-surface">{c.title}</td>
                        <td className="px-5 py-3 text-xs text-light-on-surface-variant">{c.email || "—"}</td>
                        <td className="tabular-nums px-5 py-3 font-mono text-xs text-light-on-surface-variant">
                          {c.phone || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>

          <SurfaceCard className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-light-outline-variant px-5 py-3.5">
              <Users className="h-4 w-4 text-light-primary" />
              <h3 className="text-sm font-semibold text-light-on-surface">
                Danh sách Người dùng ({users.length})
              </h3>
            </div>
            {users.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-light-on-surface-variant">
                Chưa có người dùng nào khác.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-light-outline-variant bg-light-surface-container-low text-xs font-medium uppercase tracking-wide text-light-on-surface-variant">
                    <tr>
                      <th className="px-5 py-2.5">Email</th>
                      <th className="px-5 py-2.5">Họ tên</th>
                      <th className="px-5 py-2.5">Vai trò</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-surface-container-high">
                    {users.map((u) => (
                      <tr key={u.id.id} className="hover:bg-light-surface-container-low/60">
                        <td className="px-5 py-3 text-xs font-semibold text-light-on-surface">{u.email}</td>
                        <td className="px-5 py-3 text-xs text-light-on-surface-variant">
                          {[u.firstName, u.lastName].filter(Boolean).join(" ") || "—"}
                        </td>
                        <td className="px-5 py-3 text-xs text-light-on-surface-variant">
                          {AUTHORITY_LABEL[u.authority] ?? u.authority}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>
        </div>
      )}
    </div>
  );
}
