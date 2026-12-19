import { useEffect, useState } from "react";
import { Building2, Loader2, ShieldAlert, UserCheck, Users } from "lucide-react";
import { TbApiError, type TbCustomer, type TbUser } from "@smartcity/tb-client";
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
    <div className="space-y-5">
      {/* Current Profile Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <UserCheck className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Tài khoản đang đăng nhập</h2>
            <p className="text-xs text-slate-500">{user?.email}</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-[11px] font-medium text-slate-500">Vai trò</p>
            <p className="mt-0.5 text-xs font-semibold text-slate-900">
              {AUTHORITY_LABEL[user?.authority ?? ""] ?? user?.authority ?? "—"}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-[11px] font-medium text-slate-500">Họ tên</p>
            <p className="mt-0.5 text-xs font-semibold text-slate-900">
              {[user?.firstName, user?.lastName].filter(Boolean).join(" ") || "Chưa cập nhật"}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-[11px] font-medium text-slate-500">Tenant ID</p>
            <p className="mt-0.5 truncate font-mono text-[11px] font-semibold text-slate-800">
              {user?.tenantId?.id ?? "—"}
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-12 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Đang tải danh sách khách hàng và người dùng...
        </div>
      ) : forbidden ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Giới hạn quyền truy cập (HTTP 403)</p>
            <p className="mt-0.5 text-xs">
              Tài khoản hiện tại không phải Tenant Admin nên không thể xem danh sách khách hàng và
              người dùng trên ThingsBoard.
            </p>
          </div>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {/* Customers */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
              <Building2 className="h-4 w-4 text-sky-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                Danh sách Khách hàng ({customers.length})
              </h3>
            </div>
            {customers.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-500">
                Chưa có khách hàng (Customer) nào được tạo.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Tên đơn vị</th>
                      <th className="px-5 py-2.5">Email</th>
                      <th className="px-5 py-2.5">Điện thoại</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customers.map((c) => (
                      <tr key={c.id.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 text-xs font-semibold text-slate-900">
                          {c.title}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">{c.email || "—"}</td>
                        <td className="tabular-nums px-5 py-3 text-xs text-slate-600">
                          {c.phone || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Users */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
              <Users className="h-4 w-4 text-sky-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                Danh sách Người dùng ({users.length})
              </h3>
            </div>
            {users.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-500">
                Chưa có người dùng nào khác.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Email</th>
                      <th className="px-5 py-2.5">Họ tên</th>
                      <th className="px-5 py-2.5">Vai trò</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.id.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 text-xs font-semibold text-slate-900">
                          {u.email}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">
                          {[u.firstName, u.lastName].filter(Boolean).join(" ") || "—"}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">
                          {AUTHORITY_LABEL[u.authority] ?? u.authority}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
