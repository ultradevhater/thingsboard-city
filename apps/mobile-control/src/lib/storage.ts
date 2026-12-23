import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import {
  ThingsBoardClient,
  type TbAuthTokens,
  type TokenStorage,
} from "@smartcity/tb-client";

const STORAGE_KEYS = {
  legacyTokens: "@smartcity/tb_tokens",
  host: "@smartcity/tb_host",
  email: "@smartcity/tb_email",
} as const;

// SecureStore keys allow only alphanumeric characters, ".", "-", and "_".
// Splitting access & refresh tokens keeps each value well under the 2048-byte limit.
const SECURE_ACCESS_TOKEN_KEY = "smartcity_tb_access_token";
const SECURE_REFRESH_TOKEN_KEY = "smartcity_tb_refresh_token";

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const DEFAULT_TB_HOST = "https://thingsboard.cloud";

function parseTokens(raw: string | null): TbAuthTokens | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TbAuthTokens>;
    if (typeof parsed.token === "string" && typeof parsed.refreshToken === "string") {
      return { token: parsed.token, refreshToken: parsed.refreshToken };
    }
    return null;
  } catch {
    return null;
  }
}

export class SecureTokenStorage implements TokenStorage {
  public async getTokens(): Promise<TbAuthTokens | null> {
    try {
      const secureAvailable = await SecureStore.isAvailableAsync();
      if (secureAvailable) {
        const [token, refreshToken] = await Promise.all([
          SecureStore.getItemAsync(SECURE_ACCESS_TOKEN_KEY),
          SecureStore.getItemAsync(SECURE_REFRESH_TOKEN_KEY),
        ]);
        if (token && refreshToken) {
          return { token, refreshToken };
        }

        // One-time migration from legacy plaintext AsyncStorage entry
        const legacy = parseTokens(await AsyncStorage.getItem(STORAGE_KEYS.legacyTokens));
        if (legacy) {
          await this.setTokens(legacy);
          return legacy;
        }
        return null;
      }

      // Fallback for platforms without SecureStore (e.g., web preview)
      return parseTokens(await AsyncStorage.getItem(STORAGE_KEYS.legacyTokens));
    } catch {
      return null;
    }
  }

  public async setTokens(tokens: TbAuthTokens): Promise<void> {
    const secureAvailable = await SecureStore.isAvailableAsync();
    if (secureAvailable) {
      await Promise.all([
        SecureStore.setItemAsync(SECURE_ACCESS_TOKEN_KEY, tokens.token, SECURE_STORE_OPTIONS),
        SecureStore.setItemAsync(SECURE_REFRESH_TOKEN_KEY, tokens.refreshToken, SECURE_STORE_OPTIONS),
      ]);
      await AsyncStorage.removeItem(STORAGE_KEYS.legacyTokens);
      return;
    }

    await AsyncStorage.setItem(STORAGE_KEYS.legacyTokens, JSON.stringify(tokens));
  }

  public async clearTokens(): Promise<void> {
    const secureAvailable = await SecureStore.isAvailableAsync();
    if (secureAvailable) {
      await Promise.all([
        SecureStore.deleteItemAsync(SECURE_ACCESS_TOKEN_KEY),
        SecureStore.deleteItemAsync(SECURE_REFRESH_TOKEN_KEY),
      ]);
    }
    await AsyncStorage.removeItem(STORAGE_KEYS.legacyTokens);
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
    storage: new SecureTokenStorage(),
    defaultTimeoutMs: 12000,
    onAuthExpired,
  });
}
