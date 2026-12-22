import { AlarmsApi } from "./alarms.js";
import { AssetsApi } from "./assets.js";
import { DevicesApi } from "./devices.js";
import { RpcApi } from "./rpc.js";
import { TelemetryApi } from "./telemetry.js";
import {
  MemoryTokenStorage,
  type TbAuthTokens,
  type TbUser,
  type TokenStorage,
} from "./types.js";

export class TbApiError extends Error {
  public readonly status: number;
  public readonly errorCode?: number;
  public readonly rawBody?: string;

  constructor(message: string, status: number, errorCode?: number, rawBody?: string) {
    super(message);
    this.name = "TbApiError";
    this.status = status;
    this.errorCode = errorCode;
    this.rawBody = rawBody;
  }
}

export interface TbClientOptions {
  baseUrl: string;
  wsUrl?: string | null;
  storage?: TokenStorage;
  fetchImpl?: typeof fetch;
  WebSocketImpl?: typeof WebSocket;
  defaultTimeoutMs?: number;
  onAuthExpired?: () => void;
}

export interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  timeoutMs?: number;
  skipAuth?: boolean;
  _retried?: boolean;
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function deriveWsUrl(baseUrl: string): string | null {
  if (!baseUrl) return null;
  if (baseUrl.startsWith("https://")) {
    return "wss://" + baseUrl.slice("https://".length);
  }
  if (baseUrl.startsWith("http://")) {
    return "ws://" + baseUrl.slice("http://".length);
  }
  return null;
}

function parseErrorPayload(rawBody: string, fallbackStatus: number): { message: string; errorCode?: number } {
  if (!rawBody) {
    return { message: `ThingsBoard API request failed with HTTP ${fallbackStatus}` };
  }
  try {
    const parsed = JSON.parse(rawBody) as { message?: string; errorCode?: number };
    return {
      message: parsed.message ?? `ThingsBoard API request failed with HTTP ${fallbackStatus}`,
      errorCode: parsed.errorCode,
    };
  } catch {
    return { message: rawBody };
  }
}

export class ThingsBoardClient {
  public readonly baseUrl: string;
  public readonly wsUrl: string | null;
  public readonly defaultTimeoutMs: number;
  public readonly devices: DevicesApi;
  public readonly assets: AssetsApi;
  public readonly telemetry: TelemetryApi;
  public readonly rpc: RpcApi;
  public readonly alarms: AlarmsApi;

  private readonly storage: TokenStorage;
  private readonly fetchFn: typeof fetch;
  private readonly wsCtor: typeof WebSocket | undefined;
  private readonly onAuthExpired?: () => void;
  private refreshPromise: Promise<TbAuthTokens> | null = null;

  constructor(options: TbClientOptions) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.wsUrl = options.wsUrl !== undefined ? options.wsUrl : deriveWsUrl(this.baseUrl);
    this.storage = options.storage ?? new MemoryTokenStorage();
    this.fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.wsCtor = options.WebSocketImpl ?? (typeof globalThis.WebSocket === "function" ? globalThis.WebSocket : undefined);
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 12000;
    this.onAuthExpired = options.onAuthExpired;

    this.devices = new DevicesApi(this);
    this.assets = new AssetsApi(this);
    this.telemetry = new TelemetryApi(this, () => this.wsCtor);
    this.rpc = new RpcApi(this);
    this.alarms = new AlarmsApi(this);
  }

  public async login(username: string, password: string): Promise<TbAuthTokens> {
    const tokens = await this.request<TbAuthTokens>("/api/auth/login", {
      method: "POST",
      body: { username, password },
      skipAuth: true,
    });
    await this.storage.setTokens(tokens);
    return tokens;
  }

  public async refreshAccessToken(): Promise<TbAuthTokens> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = (async () => {
      const current = await this.storage.getTokens();
      if (!current?.refreshToken) {
        await this.storage.clearTokens();
        this.onAuthExpired?.();
        throw new TbApiError("No refresh token available", 401);
      }

      try {
        const next = await this.request<TbAuthTokens>("/api/auth/token", {
          method: "POST",
          body: { refreshToken: current.refreshToken },
          skipAuth: true,
        });
        await this.storage.setTokens(next);
        return next;
      } catch (err) {
        await this.storage.clearTokens();
        this.onAuthExpired?.();
        throw err;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  public async logout(): Promise<void> {
    try {
      const token = await this.getAccessToken();
      if (token) {
        await this.request<void>("/api/auth/logout", {
          method: "POST",
          _retried: true,
        });
      }
    } catch {
      // Clear local session even if server logout fails
    } finally {
      await this.storage.clearTokens();
    }
  }

  public async getCurrentUser(): Promise<TbUser> {
    return this.request<TbUser>("/api/auth/user");
  }

  public async getAccessToken(): Promise<string | null> {
    const tokens = await this.storage.getTokens();
    return tokens?.token ?? null;
  }

  public async isAuthenticated(): Promise<boolean> {
    return (await this.getAccessToken()) !== null;
  }

  public async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const {
      body,
      timeoutMs = this.defaultTimeoutMs,
      skipAuth = false,
      _retried = false,
      headers: rawHeaders,
      signal: externalSignal,
      ...rest
    } = options;

    const url = `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    const headers = new Headers(rawHeaders);

    if (body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    if (!skipAuth) {
      const token = await this.getAccessToken();
      if (token) {
        headers.set("X-Authorization", `Bearer ${token}`);
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        ...rest,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new TbApiError(`Request timed out after ${timeoutMs}ms: ${path}`, 408);
      }
      throw err;
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    }

    if (
      response.status === 401 &&
      !skipAuth &&
      !_retried &&
      !path.startsWith("/api/auth/login") &&
      !path.startsWith("/api/auth/token")
    ) {
      await this.refreshAccessToken();
      return this.request<T>(path, { ...options, _retried: true });
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const rawBody = await response.text();
    if (!response.ok) {
      const { message, errorCode } = parseErrorPayload(rawBody, response.status);
      throw new TbApiError(message, response.status, errorCode, rawBody);
    }

    if (!rawBody) {
      return undefined as T;
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      return JSON.parse(rawBody) as T;
    }
    try {
      return JSON.parse(rawBody) as T;
    } catch {
      return rawBody as T;
    }
  }
}
