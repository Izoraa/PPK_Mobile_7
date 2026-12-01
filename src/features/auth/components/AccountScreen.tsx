import { Inter_400Regular, Inter_500Medium } from "@expo-google-fonts/inter";
import { Poppins_600SemiBold } from "@expo-google-fonts/poppins";
import { useFonts } from "expo-font";
import { getPermissionsAsync } from "expo-notifications";
import { Redirect, usePreventRemove } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ConfirmModal } from "@/components/common/ConfirmModal";
import { TabBarDivider } from "@/components/TabBarDivider";
import { logout } from "@/features/auth/authService";
import {
  allowsPushNotifications,
  supportsPushNotifications,
} from "@/features/notifications/tokenService";
import { useApp } from "@/state/AppContext";
import { dimensions, radius, spacing, typography } from "@/theme";
import { createThemedStyles, panelStyle, usePalette } from "@/theme/styles";

export default function AccountScreen() {
  const styles = useStyles();
  const colors = usePalette();
  const [fontsLoaded] = useFonts({
    Poppins_600SemiBold,
    Inter_400Regular,
    Inter_500Medium,
  });
  const { currentUser, clearAuthenticatedUser } = useApp();
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [notificationsDisabled, setNotificationsDisabled] = useState(false);
  const logoutLocked = useRef(false);
  usePreventRemove(isSigningOut && currentUser !== null);

  useEffect(() => {
    if (!supportsPushNotifications()) return;
    let active = true;
    const readPermission = () => {
      void getPermissionsAsync()
        .then((settings) => {
          if (active)
            setNotificationsDisabled(!allowsPushNotifications(settings));
        })
        .catch(() => undefined);
    };
    readPermission();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") readPermission();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  async function handleLogout(): Promise<void> {
    if (logoutLocked.current) return;

    logoutLocked.current = true;
    setShowLogoutConfirmation(false);
    setIsSigningOut(true);
    setLogoutFailed(false);

    const result = await logout();
    if (result.ok) {
      setIsSigningOut(false);
      clearAuthenticatedUser();
      return;
    }

    setLogoutFailed(true);
    setIsSigningOut(false);
    logoutLocked.current = false;
  }

  if (!currentUser) return <Redirect href="./login" />;

  const initials = currentUser.name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase() ?? "")
    .join("");
  const roleLabel =
    currentUser.role === "coordinator"
      ? "Koordinator Laboratorium"
      : currentUser.role === "assistant"
        ? "Asisten Praktikum"
        : "Praktikan";

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <View style={styles.topBar}>
        <Text
          accessibilityRole="header"
          style={[styles.topBarTitle, fontsLoaded && styles.poppins]}
        >
          Profil akun
        </Text>
      </View>
      <ScrollView style={styles.body} contentContainerStyle={styles.content}>
        <View style={styles.profileCard}>
          <View aria-hidden pointerEvents="none" style={styles.profileAccent} />
          <View style={styles.avatar}>
            <Text style={[styles.avatarText, fontsLoaded && styles.poppins]}>
              {initials || "L"}
            </Text>
          </View>
          <View style={styles.profileCopy}>
            <Text style={[styles.name, fontsLoaded && styles.poppins]}>
              {currentUser.name}
            </Text>
            <View style={styles.roleBadge}>
              <Text
                style={[styles.roleText, fontsLoaded && styles.interMedium]}
              >
                {roleLabel}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.detailsCard}>
          <Text
            accessibilityRole="header"
            style={[styles.sectionTitle, fontsLoaded && styles.poppins]}
          >
            Informasi pribadi
          </Text>
          <View style={styles.detailRow}>
            <View style={styles.detailCopy}>
              <Text
                style={[styles.detailLabel, fontsLoaded && styles.interMedium]}
              >
                Nama lengkap
              </Text>
              <Text style={[styles.detailValue, fontsLoaded && styles.inter]}>
                {currentUser.name}
              </Text>
            </View>
          </View>
          {currentUser.studentNumber ? (
            <View style={styles.detailRow}>
              <View style={styles.detailCopy}>
                <Text
                  style={[
                    styles.detailLabel,
                    fontsLoaded && styles.interMedium,
                  ]}
                >
                  NIM
                </Text>
                <Text style={[styles.detailValue, fontsLoaded && styles.inter]}>
                  {currentUser.studentNumber}
                </Text>
              </View>
            </View>
          ) : null}
          <View style={styles.detailRow}>
            <View style={styles.detailCopy}>
              <Text
                style={[styles.detailLabel, fontsLoaded && styles.interMedium]}
              >
                Jenis akun
              </Text>
              <Text style={[styles.detailValue, fontsLoaded && styles.inter]}>
                {roleLabel}
              </Text>
            </View>
          </View>
        </View>

        {notificationsDisabled ? (
          <View style={styles.detailsCard}>
            <Text
              accessibilityRole="header"
              style={[styles.sectionTitle, fontsLoaded && styles.poppins]}
            >
              Notifikasi
            </Text>
            <Text style={[styles.detailLabel, fontsLoaded && styles.inter]}>
              Izinkan notifikasi LabCheckIn di pengaturan perangkat untuk
              menerima pembaruan praktikum.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void Linking.openSettings().catch(() => undefined);
              }}
              style={styles.settingsAction}
            >
              <Text style={[styles.link, fontsLoaded && styles.interMedium]}>
                Buka pengaturan
              </Text>
            </Pressable>
          </View>
        ) : null}

        {logoutFailed && (
          <Text
            accessibilityRole="alert"
            style={[styles.error, fontsLoaded && styles.inter]}
          >
            Gagal keluar dari akun. Coba lagi.
          </Text>
        )}
        <Pressable
          accessibilityLabel="Keluar dari akun"
          accessibilityRole="button"
          accessibilityState={{ busy: isSigningOut, disabled: isSigningOut }}
          disabled={isSigningOut}
          onPress={() => setShowLogoutConfirmation(true)}
          style={({ pressed }) => [
            styles.logoutButton,
            (pressed || isSigningOut) && styles.inactiveButton,
          ]}
        >
          {({ pressed }) => (
            <>
              {isSigningOut && <ActivityIndicator color={colors.disabledText} />}
              <Text
                style={[
                  styles.logoutLabel,
                  fontsLoaded && styles.interMedium,
                  (pressed || isSigningOut) && styles.inactiveLabel,
                ]}
              >
                {isSigningOut ? "Sedang keluar..." : "Keluar dari akun"}
              </Text>
            </>
          )}
        </Pressable>
      </ScrollView>
      <TabBarDivider />
      <ConfirmModal
        visible={showLogoutConfirmation}
        title="Yakin ingin keluar dari akun?"
        message="Anda perlu masuk kembali untuk menggunakan LabCheckIn."
        confirmLabel="Keluar"
        cancelLabel="Batal"
        isDestructive
        onConfirm={() => void handleLogout()}
        onCancel={() => setShowLogoutConfirmation(false)}
      />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1, backgroundColor: colors.background },
  topBar: {
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 2,
    borderBottomColor: colors.accent,
  },
  topBarTitle: {
    ...typography.sectionTitle,
    textAlign: "center",
    color: colors.text,
  },
  content: {
    alignSelf: "center",
    width: "100%",
    maxWidth: dimensions.formWidth,
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  poppins: { fontFamily: "Poppins_600SemiBold" },
  inter: { fontFamily: "Inter_400Regular" },
  interMedium: { fontFamily: "Inter_500Medium" },
  profileCard: {
    ...panelStyle(colors),
    backgroundColor: colors.brandSurface,
    borderColor: colors.brandSurface,
    minHeight: 154,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
  },
  profileAccent: {
    position: "absolute",
    width: 124,
    height: 124,
    right: -30,
    top: -88,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
  },
  avatar: {
    minWidth: 66,
    minHeight: 66,
    padding: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    backgroundColor: colors.accent,
  },
  avatarText: { ...typography.sectionTitle, color: colors.onAccent },
  profileCopy: { flex: 1, gap: spacing.xs },
  name: { ...typography.sectionTitle, color: colors.onBrand },
  roleBadge: {
    alignSelf: "flex-start",
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  roleText: { ...typography.caption, color: colors.onAccent, fontWeight: "600" },
  detailsCard: { ...panelStyle(colors), gap: spacing.sm },
  sectionTitle: { ...typography.sectionTitle, color: colors.text },
  detailRow: {
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  detailCopy: {
    gap: spacing.xs,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    paddingLeft: spacing.sm,
  },
  detailLabel: { ...typography.body, color: colors.textMuted },
  detailValue: { ...typography.control, color: colors.text },
  error: {
    ...typography.body,
    color: colors.dangerText,
    backgroundColor: colors.dangerBg,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  logoutButton: {
    minHeight: dimensions.touchTarget,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  logoutLabel: {
    ...typography.control,
    color: colors.dangerText,
    textAlign: "center",
    flexShrink: 1,
  },
  inactiveButton: { backgroundColor: colors.disabledBg, borderColor: colors.border },
  inactiveLabel: { color: colors.disabledText },
  settingsAction: {
    minHeight: dimensions.touchTarget,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  link: {
    ...typography.control,
    minHeight: dimensions.touchTarget,
    color: colors.primary,
    paddingVertical: spacing.sm,
    textAlign: "center",
  },
}));
