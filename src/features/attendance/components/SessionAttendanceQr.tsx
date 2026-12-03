import { useSnackbar } from '@/components/common/Snackbar';
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import { Bytes } from "firebase/firestore";
import { encodeQR } from "qr";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";

import { mediaColors, radius, spacing, typography, dimensions } from "@/theme";
import { createThemedStyles, panelStyle } from "@/theme/styles";
import type { AppErrorCode } from "@/types";
import { getErrorMessage } from "@/utils/errors";

import { requestSessionAttendanceQr, restoreSessionAttendanceQr } from "../qrService";
import { APP_TIME_ZONE } from '@/utils/timeZone';

type DisplayState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; imageUri: string; expiresAt: string; displayUntil: number }
  | { status: "expired" }
  | { status: "unavailable" }
  | { status: "restore-error"; message: string }
  | { status: "error" };

const qrErrorMessages: Partial<Record<AppErrorCode, string>> = {
  CLASS_ARCHIVED: "Kelas sudah diarsipkan.",
  SESSION_ARCHIVED: "Sesi sudah diarsipkan.",
  SESSION_CLOSED: "Sesi sudah ditutup.",
};

export function SessionAttendanceQr({ sessionId }: { sessionId: string }) {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const [display, setDisplay] = useState<DisplayState>({ status: "idle" });
  const request = useRef<AbortController | null>(null);

  const displayUntil = display.status === "ready" ? display.displayUntil : null;
  useEffect(() => {
    if (displayUntil === null) return;

    const timeout = setTimeout(() => {
      setDisplay((current) =>
        current.status === "ready" && current.displayUntil === displayUntil
          ? { status: "expired" }
          : current,
      );
    }, Math.ceil(Math.max(0, displayUntil - performance.now())));

    return () => clearTimeout(timeout);
  }, [displayUntil]);

  const showImageError = () => {
    setDisplay({ status: "error" });
    showSnackbar("error", "Kode QR presensi gagal ditampilkan.");
  };

  const showQr = useCallback(async (mode: "restore" | "issue") => {
    if (request.current) return;

    const controller = new AbortController();
    request.current = controller;
    setDisplay({ status: "loading" });

    try {
      const result = await (mode === "restore"
        ? restoreSessionAttendanceQr(sessionId, controller.signal)
        : requestSessionAttendanceQr(sessionId, controller.signal));
      if (controller.signal.aborted) return;

      if (!result.ok) {
        const { code } = result.error;
        const message = qrErrorMessages[code] ?? getErrorMessage(code);
        if (mode === "restore") setDisplay({ status: "restore-error", message });
        else {
          setDisplay({ status: "error" });
          showSnackbar("error", message);
        }
        return;
      }

      if (result.data === null) {
        setDisplay({ status: "unavailable" });
        return;
      }
      const { qrPayload, expiresAt, displayUntil } = result.data;
      if (displayUntil <= performance.now()) {
        setDisplay({ status: "expired" });
        if (mode === "issue") showSnackbar("error", "Masa berlaku QR sudah berakhir.");
        return;
      }

      const gif = encodeQR(qrPayload, "gif", { border: 4, scale: 4 });
      const base64 = Bytes.fromUint8Array(gif).toBase64();
      setDisplay({
        status: "ready",
        imageUri: `data:image/gif;base64,${base64}`,
        expiresAt,
        displayUntil,
      });
      if (mode === "issue") showSnackbar("success", "Kode QR presensi siap ditampilkan.");
    } catch {
      if (controller.signal.aborted) return;
      const message = "Pengambilan kode QR bermasalah.";
      if (mode === "restore") setDisplay({ status: "restore-error", message });
      else {
        setDisplay({ status: "error" });
        showSnackbar("error", message);
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
      }
    }
  }, [sessionId, showSnackbar]);

  useFocusEffect(useCallback(() => {
    function clearDisplay() {
      request.current?.abort();
      request.current = null;
      setDisplay({ status: "idle" });
    }

    if (AppState.currentState === null || AppState.currentState === "active") {
      void showQr("restore");
    }
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void showQr("restore");
      else clearDisplay();
    });
    return () => {
      subscription.remove();
      clearDisplay();
    };
  }, [showQr]));

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        Tiket Presensi QR Sesi
      </Text>
      <Text style={styles.subtitle}>
        Tampilkan kode QR ini kepada praktikan di laboratorium. Memuat ulang tampilan akan menampilkan kode yang sama selama masih aktif.
      </Text>

      {display.status === "ready" && (
        <View style={styles.qrContainer}>
          <View style={styles.qrFrame}>
            <Image
              accessibilityLabel="Kode QR presensi sesi"
              contentFit="contain"
              cachePolicy="none"
              onError={showImageError}
              source={{ uri: display.imageUri }}
              style={styles.qrImage}
            />
          </View>
          <View style={styles.activeBadge}>
            <View style={styles.activeDot} />
            <Text style={styles.activeBadgeText}>
              Kode aktif hingga {new Date(display.expiresAt).toLocaleTimeString("id-ID", { timeZone: APP_TIME_ZONE })}
            </Text>
          </View>
        </View>
      )}

      {display.status === "expired" && (
        <View style={styles.expiredBox}>
          <Text style={styles.expiredText}>Masa berlaku kode QR telah berakhir. Tampilkan kembali untuk mendapatkan kode aktif.</Text>
        </View>
      )}

      {display.status === "unavailable" && (
        <Text style={styles.subtitle}>Tidak ada kode QR aktif untuk sesi ini.</Text>
      )}
      {display.status === "restore-error" && (
        <Text accessibilityLiveRegion="polite" style={styles.subtitle}>{display.message}</Text>
      )}

      <Pressable
        accessibilityRole="button"
        disabled={display.status === "loading"}
        onPress={() => void showQr(display.status === "ready" ? "restore" : "issue")}
        style={({ pressed }) => [
          styles.button,
          display.status === "loading" && styles.disabledButton,
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.buttonText}>
          {display.status === "loading"
            ? "Menyiapkan Kode QR…"
            : display.status === "ready"
              ? "Muat Ulang Tampilan QR"
              : "Tampilkan Kode QR Presensi"}
        </Text>
      </Pressable>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  card: { ...panelStyle(colors), padding: spacing.lg, gap: spacing.sm, marginBottom: spacing.md },
  title: { ...typography.sectionTitle, color: colors.text },
  subtitle: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 19,
  },
  qrContainer: {
    alignItems: "center",
    marginVertical: spacing.sm,
    gap: spacing.sm,
  },
  qrFrame: {
    padding: spacing.md,
    backgroundColor: mediaColors.qrBackground,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  qrImage: {
    width: 220,
    height: 220,
  },
  activeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    backgroundColor: colors.successBg,
    borderWidth: 1,
    borderColor: colors.successBorder,
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.success,
  },
  activeBadgeText: {
    color: colors.successText,
    fontSize: 12,
    fontWeight: "700",
  },
  expiredBox: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
  },
  expiredText: {
    color: colors.warningText,
    fontSize: 13,
    fontWeight: "600",
  },
  button: {
    minHeight: dimensions.touchTarget,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xs,
  },
  disabledButton: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.85,
  },
  buttonText: {
    color: colors.onPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
}));
