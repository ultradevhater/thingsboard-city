import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ThingsBoardClient,
  type TbAuthTokens,
  type TokenStorage,
} from "@smartcity/tb-client";

const STORAGE_KEYS = {
  tokens: "@smartcity/tb_tokens",
  host: "@smartcity/tb_host",
  email: "@smartcity/tb_email",
} as const;

export const DEFAULT_TB_HOST = "https://thingsboard.cloud";

export class AsyncTokenStorage implements TokenStorage {
  public async getTokens(): Promise<TbAuthTokens | null> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.tokens);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<TbAuthTokens>;
      if (typeof parsed.token === "string" && typeof parsed.refreshToken === "string") {
        return { token: parsed.token, refreshToken: parsed.refreshToken };
      }
      return null;
    } catch {
      return null;
    }
  }

  public async setTokens(tokens: TbAuthTokens): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.tokens, JSON.stringify(tokens));
  }

  public async clearTokens(): Promise<void> {
    await AsyncStorage.removeItem(STORAGE_KEYS.tokens);
  }
}

export function normalizeTbHost(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return DEFAULT_TB_HOST;
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export async function loadSavedHost(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEYS.host);
    return saved ? normalizeTbHost(saved) : DEFAULT_TB_HOST;
  } catch {
    return DEFAULT_TB_HOST;
  }
}

export async function saveHost(url: string): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.host, normalizeTbHost(url));
}

export async function loadSavedEmail(): Promise<string> {
  try {
    return (await AsyncStorage.getItem(STORAGE_KEYS.email)) ?? "";
  } catch {
    return "";
  }
}

export async function saveEmail(email: string): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.email, email.trim());
}

export function createMobileTbClient(
  baseUrl: string,
  onAuthExpired?: () => void
): ThingsBoardClient {
  return new ThingsBoardClient({
    baseUrl: normalizeTbHost(baseUrl),
    storage: new AsyncTokenStorage(),
    defaultTimeoutMs: 12000,
    onAuthExpired,
  });
}
