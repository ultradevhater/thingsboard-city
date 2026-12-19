import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Building2, ChevronDown, ChevronUp, Loader2, Lock, Mail, Play } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function LoginPage() {
  const { user, baseUrl, login, loginDemo } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [customUrl, setCustomUrl] = useState(baseUrl);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Vui lòng nhập đầy đủ email và mật khẩu ThingsBoard.");
      return;
    }
    setSubmitting(true);
    try {
      await login(email, password, customUrl);
      navigate("/", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Đăng nhập thất bại. Vui lòng kiểm tra thông tin tài khoản."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-sky-950 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-7 shadow-2xl sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
            <Building2 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              Cổng Quản trị Đô thị Thông minh
            </h1>
            <p className="text-xs text-slate-500">
              Kết nối trực tiếp ThingsBoard Cloud (CTKT10 · Nhóm 3)
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Email ThingsBoard
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@thingsboard.cloud"
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Mật khẩu
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <span>Cấu hình nâng cao (API Base URL)</span>
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            {showAdvanced && (
              <div className="border-t border-slate-200 p-3">
                <input
                  type="text"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="Để trống để dùng proxy /api (khuyến nghị)"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                  Mặc định để trống để gọi qua proxy <code className="font-mono">/api</code> (tránh
                  lỗi CORS trên trình duyệt). Chỉ nhập URL tuyệt đối nếu ThingsBoard bật CORS.
                </p>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Đăng nhập hệ thống
          </button>
        </form>

        <div className="mt-4">
          <div className="relative my-3 flex items-center justify-center">
            <div className="w-full border-t border-slate-200" />
            <span className="bg-white px-2.5 text-[11px] text-slate-400">hoặc</span>
            <div className="w-full border-t border-slate-200" />
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setError(null);
              setSubmitting(true);
              void loginDemo()
                .then(() => navigate("/", { replace: true }))
                .finally(() => setSubmitting(false));
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-sky-400 hover:bg-sky-50 hover:text-sky-800 disabled:opacity-60"
          >
            <Play className="h-4 w-4 text-emerald-600" />
            Dùng thử Chế độ Demo (Không cần tài khoản)
          </button>
        </div>
      </div>
    </div>
  );
}
