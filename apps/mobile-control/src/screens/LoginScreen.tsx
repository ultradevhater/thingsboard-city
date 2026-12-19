import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  TbApiError,
  createDemoClient,
  type TbUser,
  type ThingsBoardClient,
} from "@smartcity/tb-client";
import {
  DEFAULT_TB_HOST,
  createMobileTbClient,
  loadSavedEmail,
  loadSavedHost,
  normalizeTbHost,
  saveEmail,
  saveHost,
} from "../lib/storage";
import { theme } from "../theme";

interface LoginScreenProps {
  onSuccess: (client: ThingsBoardClient, user: TbUser, host: string) => void;
  onAuthExpired: () => void;
  expiredNotice?: string | null;
}

export function LoginScreen({
  onSuccess,
  onAuthExpired,
  expiredNotice,
}: LoginScreenProps) {
  const [host, setHost] = useState(DEFAULT_TB_HOST);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(expiredNotice ?? null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [savedHost, savedEmail] = await Promise.all([
        loadSavedHost(),
        loadSavedEmail(),
      ]);
      if (!alive) return;
      setHost(savedHost);
      if (savedEmail) setEmail(savedEmail);
    })();
    const handleDemoLogin = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const demoClient = createDemoClient();
      const user = await demoClient.getCurrentUser();
      onSuccess(demoClient, user, "demo.smartcity.local");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể khởi động chế độ Demo.");
    } finally {
      setSubmitting(false);
    }
  };

  return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (expiredNotice) setError(expiredNotice);
  }, [expiredNotice]);

  const handleLogin = async () => {
    const cleanHost = normalizeTbHost(host);
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError("Vui lòng nhập đầy đủ email và mật khẩu ThingsBoard.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const client = createMobileTbClient(cleanHost, onAuthExpired);
      await client.login(cleanEmail, password);
      const user = await client.getCurrentUser();
      await Promise.all([saveHost(cleanHost), saveEmail(cleanEmail)]);
      onSuccess(client, user, cleanHost);
    } catch (err) {
      if (err instanceof TbApiError) {
        if (err.status === 401) {
          setError("Sai email hoặc mật khẩu ThingsBoard.");
        } else if (err.status === 408) {
          setError("Hết thời gian chờ kết nối tới ThingsBoard. Vui lòng kiểm tra mạng.");
        } else {
          setError(`Lỗi kết nối (${err.status}): ${err.message}`);
        }
      } else if (err instanceof Error) {
        setError(`Không thể kết nối: ${err.message}`);
      } else {
        setError("Đăng nhập thất bại. Vui lòng thử lại.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const demoClient = createDemoClient();
      const user = await demoClient.getCurrentUser();
      onSuccess(demoClient, user, "demo.smartcity.local");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể khởi động chế độ Demo.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          <View style={styles.logoCircle}>
            <Ionicons name="business" size={34} color={theme.colors.white} />
          </View>
          <Text style={styles.brand}>SmartCity Field</Text>
          <Text style={styles.subtitle}>
            Ứng dụng điều khiển hiện trường – ThingsBoard
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Đăng nhập hệ thống</Text>
          <Text style={styles.cardHint}>
            Sử dụng tài khoản ThingsBoard Cloud để giám sát và gửi lệnh RPC trực tiếp.
          </Text>

          {error && (
            <View style={styles.errorBox}>
              <Ionicons
                name="alert-circle"
                size={18}
                color={theme.colors.danger}
                style={{ marginTop: 1 }}
              />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={styles.field}>
            <Text style={styles.label}>Địa chỉ ThingsBoard Host</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="globe-outline" size={18} color={theme.colors.muted} />
              <TextInput
                style={styles.input}
                value={host}
                onChangeText={setHost}
                placeholder={DEFAULT_TB_HOST}
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                editable={!submitting}
              />
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Email đăng nhập</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="mail-outline" size={18} color={theme.colors.muted} />
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="operator@smartcity.vn"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                editable={!submitting}
              />
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Mật khẩu</Text>
            <View style={styles.inputWrap}>
              <Ionicons
                name="lock-closed-outline"
                size={18}
                color={theme.colors.muted}
              />
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="Nhập mật khẩu"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!submitting}
                onSubmitEditing={() => void handleLogin()}
              />
              <Pressable
                onPress={() => setShowPassword((prev) => !prev)}
                hitSlop={10}
              >
                <Ionicons
                  name={showPassword ? "eye-off-outline" : "eye-outline"}
                  size={20}
                  color={theme.colors.muted}
                />
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={() => void handleLogin()}
            disabled={submitting}
            style={({ pressed }) => [
              styles.submitBtn,
              submitting && styles.submitBtnDisabled,
              pressed && !submitting && styles.submitBtnPressed,
            ]}
          >
            {submitting ? (
              <ActivityIndicator color={theme.colors.white} />
            ) : (
              <>
                <Ionicons
                  name="log-in-outline"
                  size={20}
                  color={theme.colors.white}
                />
                <Text style={styles.submitText}>Đăng nhập</Text>
              </>
            )}
          </Pressable>

          <Pressable
            onPress={() => void handleDemoLogin()}
            disabled={submitting}
            style={({ pressed }) => [
              styles.demoBtn,
              submitting && styles.submitBtnDisabled,
              pressed && !submitting && styles.demoBtnPressed,
            ]}
          >
            <Ionicons
              name="play-circle-outline"
              size={20}
              color={theme.colors.emerald}
            />
            <Text style={styles.demoBtnText}>Dùng thử Chế độ Demo (Mô phỏng)</Text>
          </Pressable>
        </View>

        <Text style={styles.footerText}>
          CTKT10 · Thiết kế Hệ thống Nhúng · Nhóm 3 Smart City
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.header,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 20,
    gap: 20,
  },
  hero: {
    alignItems: "center",
    gap: 8,
  },
  logoCircle: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
    shadowColor: theme.colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  brand: {
    fontSize: 28,
    fontWeight: "800",
    color: theme.colors.white,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    color: "#94A3B8",
    textAlign: "center",
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 20,
    gap: 14,
    ...theme.shadow.card,
  },
  cardTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: theme.colors.text,
  },
  cardHint: {
    fontSize: 13,
    color: theme.colors.muted,
    lineHeight: 18,
    marginTop: -6,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: theme.colors.dangerSoft,
    borderColor: "#FCA5A5",
    borderWidth: 1,
    borderRadius: theme.radius.sm,
    padding: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: theme.colors.danger,
    lineHeight: 18,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    height: 48,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: theme.colors.text,
  },
  submitBtn: {
    marginTop: 4,
    height: 50,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  submitBtnDisabled: {
    opacity: 0.7,
  },
  submitBtnPressed: {
    backgroundColor: theme.colors.primaryDark,
  },
  submitText: {
    fontSize: 16,
    fontWeight: "700",
    color: theme.colors.white,
  },
  demoBtn: {
    height: 46,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    backgroundColor: theme.colors.surfaceSubtle,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  demoBtnPressed: {
    backgroundColor: theme.colors.emeraldSoft,
    borderColor: theme.colors.emerald,
  },
  demoBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  footerText: {
    fontSize: 12,
    color: "#64748B",
    textAlign: "center",
  },
});
