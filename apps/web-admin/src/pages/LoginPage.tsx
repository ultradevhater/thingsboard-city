import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ChevronDown, ChevronUp, Loader2, Lock, Mail, Network, Play } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { NoticeBanner } from "../components/ui";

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
    <div className="flex min-h-screen items-center justify-center bg-light-surface p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest">
        {/* Obsidian Brand Header Strip */}
        <div className="flex items-center gap-3.5 bg-light-inverse-surface px-7 py-6 text-light-inverse-on-surface">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-light-primary text-light-on-primary">
            <Network className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-light-inverse-on-surface">
              SmartCity HVKTMM
            </h1>
            <p className="text-xs text-dark-on-surface-variant">
              Cổng Quản trị Đô thị Thông minh · ThingsBoard
            </p>
          </div>
        </div>

        <div className="p-7">
          {error && (
            <div className="mb-4">
              <NoticeBanner tone="err" onClose={() => setError(null)}>
                {error}
              </NoticeBanner>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-light-on-surface">
                Email ThingsBoard
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@thingsboard.cloud"
                  className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low py-2.5 pl-9 pr-3 text-sm text-light-on-surface outline-none transition focus:border-light-primary focus:bg-white focus:ring-2 focus:ring-light-primary/20"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-light-on-surface">
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low py-2.5 pl-9 pr-3 text-sm text-light-on-surface outline-none transition focus:border-light-primary focus:bg-white focus:ring-2 focus:ring-light-primary/20"
                />
              </div>
            </div>

            <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-light-on-surface-variant hover:text-light-on-surface"
              >
                <span>Cấu hình nâng cao (API Base URL)</span>
                {showAdvanced ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
              {showAdvanced && (
                <div className="border-t border-light-outline-variant bg-light-surface-container-lowest p-3">
                  <input
                    id="tb-api-url"
                    type="text"
                    aria-label="API Base URL"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="Để trống để dùng proxy /api (khuyến nghị)"
                    className="w-full rounded-sm border border-light-outline-variant bg-light-surface-container-low px-2.5 py-1.5 font-mono text-xs text-light-on-surface outline-none focus:border-light-primary"
                  />
                  <p className="mt-1.5 text-[11px] leading-relaxed text-light-on-surface-variant">
                    Mặc định để trống để gọi qua proxy <code className="font-mono">/api</code> (tránh
                    lỗi CORS trên trình duyệt). Chỉ nhập URL tuyệt đối nếu ThingsBoard bật CORS.
                  </p>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-light-primary px-4 py-2.5 text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Đăng nhập hệ thống
            </button>
          </form>

          <div className="mt-4">
            <div className="relative my-3 flex items-center justify-center">
              <div className="w-full border-t border-light-outline-variant" />
              <span className="bg-light-surface-container-lowest px-2.5 text-[11px] text-light-on-surface-muted">
                hoặc
              </span>
              <div className="w-full border-t border-light-outline-variant" />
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
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-light-outline-variant bg-light-surface-container-low px-4 py-2.5 text-sm font-medium text-light-on-surface transition-colors hover:border-light-primary hover:bg-light-surface-container disabled:opacity-60"
            >
              <Play className="h-4 w-4 text-success" />
              Dùng thử Chế độ Demo (Không cần tài khoản)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
