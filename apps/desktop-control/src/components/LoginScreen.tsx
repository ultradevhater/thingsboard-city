import { useState, type FormEvent } from "react";
import { Loader2, Lock, Mail, Play, Server, Terminal } from "lucide-react";

interface LoginScreenProps {
  defaultBaseUrl: string;
  onLogin: (baseUrl: string, email: string, password: string) => Promise<void>;
  onDemoLogin?: () => Promise<void>;
}

export function LoginScreen({ defaultBaseUrl, onLogin, onDemoLogin }: LoginScreenProps) {
  const [baseUrl, setBaseUrl] = useState(defaultBaseUrl);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Vui lòng nhập đầy đủ email và mật khẩu ThingsBoard.");
      return;
    }
    setSubmitting(true);
    try {
      await onLogin(baseUrl.trim().replace(/\/+$/, ""), email.trim(), password);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể kết nối ThingsBoard Cloud. Vui lòng kiểm tra URL và tài khoản."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-light-surface p-6">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest">
        <div className="flex items-center gap-3.5 bg-light-inverse-surface px-7 py-6 text-light-inverse-on-surface">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-light-primary text-light-on-primary">
            <Terminal className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-light-inverse-on-surface">
              Trung tâm Điều khiển
            </h1>
            <p className="text-xs text-dark-on-surface-variant">
              Desktop Command Center · SmartCity HVKTMM
            </p>
          </div>
        </div>

        <div className="p-7">
          {error && (
            <div className="mb-4 rounded-lg border border-light-error/30 bg-light-error-container px-3.5 py-2.5 text-sm text-light-on-error-container">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="tb-url" className="mb-1.5 block text-xs font-medium text-light-on-surface">
                Địa chỉ máy chủ ThingsBoard
              </label>
              <div className="relative">
                <Server className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  id="tb-url"
                  type="text"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://thingsboard.cloud"
                  className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low py-2.5 pl-9 pr-3 font-mono text-xs text-light-on-surface outline-none transition focus:border-light-primary focus:bg-white focus:ring-2 focus:ring-light-primary/20"
                />
              </div>
            </div>

            <div>
              <label htmlFor="tb-email" className="mb-1.5 block text-xs font-medium text-light-on-surface">
                Email tài khoản
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  id="tb-email"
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
              <label htmlFor="tb-pass" className="mb-1.5 block text-xs font-medium text-light-on-surface">
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  id="tb-pass"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low py-2.5 pl-9 pr-3 text-sm text-light-on-surface outline-none transition focus:border-light-primary focus:bg-white focus:ring-2 focus:ring-light-primary/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-light-primary px-4 py-2.5 text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Kết nối Trung tâm Điều hành
            </button>
          </form>

          {onDemoLogin && (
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
                  void onDemoLogin().finally(() => setSubmitting(false));
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-light-outline-variant bg-light-surface-container-low px-4 py-2.5 text-sm font-medium text-light-on-surface transition-colors hover:border-light-primary hover:bg-light-surface-container disabled:opacity-60"
              >
                <Play className="h-4 w-4 text-success" />
                Dùng thử Chế độ Demo (Dữ liệu mô phỏng)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
