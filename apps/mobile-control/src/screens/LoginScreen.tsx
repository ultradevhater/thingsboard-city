import { useEffect, useMemo, useState } from "react";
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
import Ionicons from "@expo/vector-icons/Ionicons";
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
import { useAppTheme, TOUCH_TARGET_MIN, type AppTheme } from "../theme";
import { triggerImpactHaptic } from "../lib/haptics";

interface LoginScreenProps {
  onSuccess: (client: ThingsBoardClient, user: TbUser, host: string) => void;
  onAuthExpired: () => void;
  expiredNotice?: string | null;
  reduceMotion?: boolean;
}

export function LoginScreen({
  onSuccess,
  onAuthExpired,
  expiredNotice,
  reduceMotion = false,
}: LoginScreenProps) {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);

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
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          {/* Obsidian Brand Strip */}
          <View style={styles.cardHeader}>
            <View style={styles.logoBox}>
              <Ionicons name="business" size={24} color={t.colors.white} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.brand}>SmartCity HVKTMM</Text>
              <Text style={styles.subtitle}>Kỹ thuật viên hiện trường · ThingsBoard</Text>
            </View>
          </View>

          <View style={styles.cardBody}>
            {error && (
              <View style={styles.errorBox} accessibilityRole="alert">
                <Ionicons
                  name="alert-circle"
                  size={18}
                  color={t.colors.dangerText}
                  style={{ marginTop: 1 }}
                />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <View style={styles.field}>
              <Text style={styles.label}>Địa chỉ ThingsBoard Host</Text>
              <View style={styles.inputWrap}>
                <Ionicons name="globe-outline" size={18} color={t.colors.muted} />
                <TextInput
                  style={styles.input}
                  accessibilityLabel="Địa chỉ ThingsBoard Host"
                  value={host}
                  onChangeText={setHost}
                  placeholder={DEFAULT_TB_HOST}
                  placeholderTextColor={t.colors.muted}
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
                <Ionicons name="mail-outline" size={18} color={t.colors.muted} />
                <TextInput
                  style={styles.input}
                  accessibilityLabel="Email đăng nhập"
                  value={email}
                  onChangeText={setEmail}
                  placeholder="operator@smartcity.vn"
                  placeholderTextColor={t.colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  editable={!submitting}
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Mật khẩu</Text>
              <View style={styles.inputWrapPassword}>
                <Ionicons name="lock-closed-outline" size={18} color={t.colors.muted} />
                <TextInput
                  style={styles.input}
                  accessibilityLabel="Mật khẩu"
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Nhập mật khẩu"
                  placeholderTextColor={t.colors.muted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!submitting}
                  onSubmitEditing={() => void handleLogin()}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  onPress={() => setShowPassword((p) => !p)}
                  android_ripple={{ color: t.colors.ripple, borderless: true }}
                  style={styles.eyeBtn}
                >
                  <Ionicons
                    name={showPassword ? "eye-off-outline" : "eye-outline"}
                    size={20}
                    color={t.colors.muted}
                  />
                </Pressable>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đăng nhập"
              accessibilityState={{ disabled: submitting, busy: submitting }}
              onPress={() => {
                triggerImpactHaptic(false);
                void handleLogin();
              }}
              android_ripple={{ color: t.colors.rippleOnPrimary }}
              disabled={submitting}
              style={({ pressed }) => [
                styles.submitBtn,
                submitting && styles.submitBtnDisabled,
                pressed && !submitting && styles.submitBtnPressed,
              ]}
            >
              {submitting ? (
                reduceMotion ? (
                  <Text style={styles.submitText}>Đang đăng nhập...</Text>
                ) : (
                  <ActivityIndicator color={t.colors.white} />
                )
              ) : (
                <>
                  <Ionicons name="log-in-outline" size={18} color={t.colors.white} />
                  <Text style={styles.submitText}>Đăng nhập</Text>
                </>
              )}
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>hoặc</Text>
              <View style={styles.dividerLine} />
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dùng thử Chế độ Demo mô phỏng"
              accessibilityState={{ disabled: submitting, busy: submitting }}
              onPress={() => {
                triggerImpactHaptic(false);
                void handleDemoLogin();
              }}
              android_ripple={{ color: t.colors.ripple }}
              disabled={submitting}
              style={({ pressed }) => [
                styles.demoBtn,
                submitting && styles.submitBtnDisabled,
                pressed && !submitting && styles.demoBtnPressed,
              ]}
            >
              <Ionicons name="play-circle-outline" size={18} color={t.colors.emerald} />
              <Text style={styles.demoBtnText}>Dùng thử Chế độ Demo (Mô phỏng)</Text>
            </Pressable>
          </View>
        </View>

        <Text style={styles.footerText}>CTKT10 · Nhóm 3 Smart City</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(t: AppTheme) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: t.colors.canvas,
    },
    scrollContent: {
      flexGrow: 1,
      justifyContent: "center",
      padding: 20,
      gap: 16,
    },
    card: {
      width: "100%",
      maxWidth: 460,
      alignSelf: "center",
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xl,
      borderWidth: 1,
      borderColor: t.colors.border,
      overflow: "hidden",
    },
    cardHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: t.colors.obsidian,
      paddingHorizontal: 20,
      paddingVertical: 18,
    },
    logoBox: {
      width: 44,
      height: 44,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    brand: {
      fontSize: 18,
      fontWeight: "700",
      color: t.colors.obsidianText,
    },
    subtitle: {
      fontSize: 12,
      color: t.colors.obsidianMuted,
      marginTop: 1,
    },
    cardBody: {
      padding: 20,
      gap: 14,
    },
    errorBox: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      backgroundColor: t.colors.dangerSoft,
      borderRadius: t.radius.md,
      padding: 10,
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      color: t.colors.dangerText,
      lineHeight: 18,
    },
    field: {
      gap: 6,
    },
    label: {
      fontSize: 12.5,
      fontWeight: "600",
      color: t.colors.text,
    },
    inputWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: t.colors.surfaceLow,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.md,
      paddingHorizontal: 12,
      minHeight: 46,
      paddingVertical: 8,
    },
    inputWrapPassword: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: t.colors.surfaceLow,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.md,
      paddingLeft: 12,
      paddingRight: 2,
      minHeight: 46,
      paddingVertical: 2,
    },
    input: {
      flex: 1,
      fontSize: 14,
      color: t.colors.text,
    },
    eyeBtn: {
      minWidth: TOUCH_TARGET_MIN,
      minHeight: TOUCH_TARGET_MIN,
      alignItems: "center",
      justifyContent: "center",
    },
    submitBtn: {
      marginTop: 2,
      minHeight: 48,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.primary,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    submitBtnDisabled: {
      opacity: 0.65,
    },
    submitBtnPressed: {
      backgroundColor: t.colors.primaryDark,
    },
    submitText: {
      fontSize: 15,
      fontWeight: "600",
      color: t.colors.white,
    },
    dividerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    dividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: t.colors.border,
    },
    dividerText: {
      fontSize: 11.5,
      color: t.colors.muted,
    },
    demoBtn: {
      minHeight: TOUCH_TARGET_MIN,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surfaceLow,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    demoBtnPressed: {
      borderColor: t.colors.primary,
      backgroundColor: t.colors.surfaceMid,
    },
    demoBtnText: {
      fontSize: 13.5,
      fontWeight: "600",
      color: t.colors.text,
    },
    footerText: {
      fontSize: 12,
      color: t.colors.muted,
      textAlign: "center",
    },
  });
}
