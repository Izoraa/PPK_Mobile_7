import { Poppins_600SemiBold } from "@expo-google-fonts/poppins";
import { useFonts } from "expo-font";
import { useFocusEffect } from "expo-router";
import { openBrowserAsync, WebBrowserResultType } from "expo-web-browser";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  FlatList,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AsyncState } from "@/components/common/AsyncState";
import { useSnackbar } from "@/components/common/Snackbar";
import {
  createPaymentCheckout,
  type PaymentCheckout,
} from "@/features/payments/paymentCheckoutService";
import type { PaymentOrder } from "@/features/payments/paymentStatusService";
import { usePaymentStatusChecks } from "@/features/payments/usePaymentStatusChecks";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { useApp } from "@/state/AppContext";
import { dimensions, radius, spacing, typography } from "@/theme";
import { contentColumn, createThemedStyles, topBarStyle } from "@/theme/styles";
import type { Result } from "@/types";
import { getErrorMessage } from "@/utils/errors";

import { StudentFineCard } from "../components/StudentFineCard";
import {
  createFineSessionReader,
  subscribeStudentFines,
  type StudentFinesSnapshot,
} from "../studentFinesService";

const PAGE_SIZE = 20;

type CheckoutState =
  | { kind: "creating"; fineId: string }
  | { kind: "ready" | "opened"; payment: PaymentCheckout };

export default function StudentFinesScreen() {
  const { currentUser } = useApp();
  if (currentUser?.role !== "student") return null;

  return <StudentFinesList key={currentUser.id} studentId={currentUser.id} />;
}

function StudentFinesList({ studentId }: { studentId: string }) {
  const styles = useStyles();
  const showSnackbar = useSnackbar();
  const [fontsLoaded] = useFonts({ Poppins_600SemiBold });
  const [attempt, setAttempt] = useState(0);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadedCount, setLoadedCount] = useState(0);
  const [result, setResult] = useState<Result<StudentFinesSnapshot> | null>(
    null,
  );
  const [checkout, setCheckout] = useState<CheckoutState | null>(null);
  const activeCheckout = useRef<string | null>(null);
  const browserOrder = useRef<PaymentOrder | null>(null);
  const { checks, checkStatus } = usePaymentStatusChecks(studentId);
  const readSession = useMemo(
    () => createFineSessionReader(studentId),
    [studentId],
  );

  const reportPaymentStatus = useCallback(
    async (order: PaymentOrder) => {
      const outcome = await checkStatus(order);
      if (!outcome) return;
      if (outcome.error) showSnackbar("error", outcome.error);
      else if (outcome.status === "success")
        showSnackbar("success", "Pembayaran denda terverifikasi.");
      else if (outcome.status === "failed")
        showSnackbar(
          "error",
          "Pembayaran gagal atau kedaluwarsa. Anda dapat mencoba lagi.",
        );
      else if (outcome.status === "pending")
        showSnackbar("info", "Pembayaran masih menunggu konfirmasi.");
    },
    [checkStatus, showSnackbar],
  );

  const reconcileReturnedOrder = useCallback(() => {
    const order = browserOrder.current;
    if (!order) return;
    browserOrder.current = null;
    setCheckout((previous) =>
      previous?.kind === "ready" && previous.payment.orderId === order.orderId
        ? { kind: "opened", payment: previous.payment }
        : previous,
    );
    void reportPaymentStatus(order);
  }, [reportPaymentStatus]);

  useFocusEffect(useCallback(() => {
    let active = true;
    const unsubscribe = subscribeStudentFines(
      studentId,
      visibleCount,
      (next) => {
        if (!active) return;
        setResult(next);
        setLoadedCount(visibleCount);
      },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [attempt, studentId, visibleCount]));

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") reconcileReturnedOrder();
    });
    return () => {
      subscription?.remove();
      activeCheckout.current = null;
      browserOrder.current = null;
    };
  }, [reconcileReturnedOrder]);

  function reload() {
    setResult(null);
    setAttempt((value) => value + 1);
  }

  async function payFine(fineId: string, orderId: string | null) {
    if (activeCheckout.current !== null) return;
    activeCheckout.current = fineId;
    setCheckout({ kind: "creating", fineId });
    const checkoutFailed = (message: string) => {
      setCheckout(null);
      showSnackbar("error", message);
    };

    let failureMessage = "Pembayaran belum dapat disiapkan. Silakan coba lagi.";
    try {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;
      if (!user || user.uid !== studentId) {
        checkoutFailed(getErrorMessage("UNAUTHENTICATED"));
        return;
      }

      const response = await createPaymentCheckout(fineId, user);
      if (activeCheckout.current !== fineId) return;
      if (auth.currentUser !== user) {
        checkoutFailed(getErrorMessage("UNAUTHENTICATED"));
        return;
      }
      if (!response.ok) {
        const code = response.error.code;
        if (code === "CONFLICT" && orderId)
          void checkStatus({ fineId, orderId });
        const message =
          code === "NOT_FOUND"
            ? "Tagihan denda tidak ditemukan."
            : code === "CONFLICT"
              ? "Pembayaran sedang diproses atau tagihan telah berubah."
              : getErrorMessage(code);
        checkoutFailed(message);
        return;
      }

      const payment = response.data;
      if (Platform.OS === "web") {
        setCheckout({ kind: "ready", payment });
        showSnackbar("success", "Halaman pembayaran siap dibuka.");
        return;
      }

      failureMessage = "Halaman pembayaran tidak dapat dibuka.";
      browserOrder.current = { fineId, orderId: payment.orderId };
      const browser = await openBrowserAsync(payment.redirectUrl);
      if (browser.type === WebBrowserResultType.LOCKED)
        throw new Error(failureMessage);

      if (activeCheckout.current === fineId) {
        if (auth.currentUser !== user) {
          browserOrder.current = null;
          checkoutFailed(getErrorMessage("UNAUTHENTICATED"));
          return;
        }
        setCheckout({ kind: "opened", payment });
        // On Android the promise resolves at launch. AppState handles the return.
        if (
          browser.type === WebBrowserResultType.CANCEL ||
          browser.type === WebBrowserResultType.DISMISS
        ) {
          reconcileReturnedOrder();
        }
      }
    } catch {
      if (browserOrder.current?.fineId === fineId) browserOrder.current = null;
      if (activeCheckout.current === fineId) {
        checkoutFailed(failureMessage);
      }
    } finally {
      if (activeCheckout.current === fineId) activeCheckout.current = null;
    }
  }

  const snapshot = result?.ok ? result.data : null;
  const fromCache = snapshot?.fromCache ?? false;
  const loadingMore = loadedCount < visibleCount;
  const status = !result
    ? "loading"
    : !result.ok
      ? "error"
      : result.data.fines.length === 0
        ? "empty"
        : "ready";

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <View style={styles.header}>
        <Text
          accessibilityRole="header"
          style={[styles.title, fontsLoaded && styles.poppins]}
        >
          Tagihan Denda
        </Text>
      </View>

      {/* <View style={styles.noticeColumn}>
        <View style={styles.notice}>
          <Text style={styles.body}>
            Membayar denda keterlambatan tidak mengubah catatan presensi Anda.
          </Text>
          <Link href="/(student)/payments/history" asChild>
            <Pressable
              accessibilityRole="link"
              style={({ pressed }) => [styles.historyLink, pressed && styles.pressed]}
            >
              <Text style={styles.historyLinkText}>Riwayat Pembayaran</Text>
            </Pressable>
          </Link>
        </View>
      </View> */}

      <AsyncState
        status={status}
        error={result?.ok === false ? result.error : null}
        fromCache={fromCache}
        onRetry={reload}
        emptyTitle={
          fromCache
            ? "Tagihan belum dapat diperiksa"
            : "Belum ada tagihan denda"
        }
        emptyMessage={
          fromCache
            ? "Periksa koneksi internet untuk memuat tagihan."
            : "Tagihan keterlambatan Anda akan muncul di sini."
        }
      >
        <FlatList
          data={snapshot?.fines ?? []}
          keyExtractor={(fine) => fine.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListFooterComponent={
            snapshot?.hasMore || (snapshot && loadingMore) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{
                  disabled: loadingMore,
                  busy: loadingMore,
                }}
                disabled={loadingMore}
                onPress={() =>
                  setVisibleCount((count) =>
                    count === loadedCount ? count + PAGE_SIZE : count,
                  )
                }
                style={styles.loadMore}
              >
                <Text style={styles.historyLinkText}>
                  {loadingMore ? "Memuat tagihan…" : "Muat tagihan lainnya"}
                </Text>
              </Pressable>
            ) : undefined
          }
          renderItem={({ item }) => {
            const payment =
              (checkout?.kind === "ready" || checkout?.kind === "opened") &&
              checkout.payment.fineId === item.id
                ? checkout.payment
                : null;
            const orderId = item.orderId ?? payment?.orderId ?? null;
            const checkoutBusy = checkout?.kind === "creating";

            return (
              <StudentFineCard
                key={orderId ?? item.id}
                fine={item}
                studentId={studentId}
                orderId={orderId}
                checkoutLink={
                  checkout?.kind === "ready" && payment?.orderId === orderId
                    ? payment
                    : null
                }
                creating={checkoutBusy && checkout.fineId === item.id}
                checkoutBusy={checkoutBusy}
                fromCache={fromCache}
                readSession={readSession}
                check={orderId ? checks.get(orderId) : undefined}
                onPay={() => {
                  void payFine(item.id, orderId);
                }}
                onOpenCheckout={(opening) => {
                  browserOrder.current = {
                    fineId: opening.fineId,
                    orderId: opening.orderId,
                  };
                }}
                onCheckStatus={() => {
                  if (orderId)
                    void reportPaymentStatus({ fineId: item.id, orderId });
                }}
              />
            );
          }}
        />
      </AsyncState>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { ...topBarStyle(colors), alignItems: "center" },
  pressed: { opacity: 0.7 },
  title: {
    ...typography.sectionTitle,
    color: colors.text,
    textAlign: "center",
  },
  poppins: { fontFamily: "Poppins_600SemiBold" },
  noticeColumn: {
    ...contentColumn,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  notice: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    borderRadius: radius.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    backgroundColor: colors.surfaceSubtle,
  },
  body: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  historyLink: {
    alignSelf: "flex-start",
    justifyContent: "center",
    minHeight: dimensions.touchTarget,
  },
  historyLinkText: { color: colors.primary, fontSize: 14, fontWeight: "700" },
  list: { ...contentColumn, padding: spacing.md, paddingBottom: spacing.xl },
  separator: { height: spacing.sm },
  loadMore: {
    minHeight: dimensions.touchTarget,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.sm,
  },
}));
