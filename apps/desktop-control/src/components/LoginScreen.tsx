import { useState, type FormEvent } from "react";
import { Loader2, Lock, Mail, Monitor, Play, Server } from "lucide-react";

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
    <div className="flex min-h-screen items-center justify-center bg-[#0b1120] p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#111827] p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-600/20 text-sky-400 ring-1 ring-sky-500/40">
            <Monitor className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">
              Trung tâm Điều khiển Đô thị
            </h1>
            <p className="text-xs text-slate-400">
              Desktop Command Center · ThingsBoard (CTKT10)
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="tb-url" className="mb-1.5 block text-xs font-semibold text-slate-300">
              Địa chỉ máy chủ ThingsBoard
            </label>
            <div className="relative">
              <Server className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="tb-url"
                type="text"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://thingsboard.cloud"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2.5 pl-9 pr-3 font-mono text-xs text-slate-100 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/25"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tb-email" className="mb-1.5 block text-xs font-semibold text-slate-300">
              Email tài khoản
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="tb-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@thingsboard.cloud"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2.5 pl-9 pr-3 text-sm text-slate-100 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/25"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tb-pass" className="mb-1.5 block text-xs font-semibold text-slate-300">
              Mật khẩu
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="tb-pass"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2.5 pl-9 pr-3 text-sm text-slate-100 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/25"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-500 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Kết nối Trung tâm Điều hành
          </button>
        </form>

        {onDemoLogin && (
          <div className="mt-4">
            <div className="relative my-3 flex items-center justify-center">
              <div className="w-full border-t border-slate-800" />
              <span className="bg-[#111827] px-2.5 text-[11px] text-slate-500">hoặc</span>
              <div className="w-full border-t border-slate-800" />
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setError(null);
                setSubmitting(true);
                void onDemoLogin().finally(() => setSubmitting(false));
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-sky-500/60 hover:bg-slate-800 hover:text-white disabled:opacity-60"
            >
              <Play className="h-4 w-4 text-emerald-400" />
              Dùng thử Chế độ Demo (Dữ liệu mô phỏng)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
