import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { readAttendanceLocation } from '@/features/attendance/location';
import { checkSessionQrPayload } from '@/features/attendance/qrPayload';
import {
  getAttendanceApiErrorMessage,
  requestSessionAttendanceCheckIn,
  verifySessionAttendanceQr,
} from '@/features/attendance/qrService';
import { radius, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, contentColumn, panelStyle } from '@/theme/styles';
import { ActionButton } from '@/components/common/ActionButton';
import { APP_TIME_ZONE } from '@/utils/timeZone';

type ScanResult = { kind: 'success'; message: string } | { kind: 'failure'; message: string };

type Props = {
  sessionId?: string;
  sessionTitle?: string;
  confirmedMessage?: string;
  unavailableMessage?: string;
};

export function AttendanceQrScan({ sessionId: expectedSessionId, sessionTitle, confirmedMessage, unavailableMessage }: Props) {
  const styles = useStyles();
  const colors = usePalette();
  const [completedMessage, setCompletedMessage] = useState<string | null>(null);
  const successMessage = confirmedMessage ?? completedMessage;
  const canScan = !successMessage && !unavailableMessage;
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const focused = useIsFocused();
  const scanLocked = useRef(false);
  const request = useRef<AbortController | null>(null);
  const permissionRequested = useRef(false);

  const closeResult = () => {
    setResult(null);
    scanLocked.current = false;
    if (permissionDenied || !canScan) return;
    setScanning(Boolean(focused && permission?.granted));
  };

  const beginScan = async () => {
    if (!canScan) return;
    setCameraError(null);
    if (!permission?.granted) return requestCameraAccess();
    setResult(null);
    scanLocked.current = false;
    setScanning(true);
  };

  const requestCameraAccess = useCallback(async () => {
    permissionRequested.current = true;
    const next = await requestPermission();
    if (next.granted) {
      setPermissionDenied(false);
      setResult(null);
      scanLocked.current = false;
      setScanning(true);
      return;
    }
    setScanning(false);
    setPermissionDenied(true);
    setResult({
      kind: 'failure',
      message: next.canAskAgain
        ? 'Izin kamera belum diberikan. Izinkan akses kamera untuk memindai QR presensi.'
        : 'Izin kamera diblokir. Buka pengaturan perangkat dan aktifkan akses kamera untuk LabCheckIn.',
    });
  }, [requestPermission]);

  useEffect(() => {
    if (!focused || !canScan) {
      setScanning(false);
      return;
    }
    if (permission?.granted) {
      setPermissionDenied(false);
      if (!result && !processing && !cameraError) {
        scanLocked.current = false;
        setScanning(true);
      }
    } else if (permission?.canAskAgain && !permissionRequested.current) {
      void requestCameraAccess();
    }
  }, [focused, permission?.granted, permission?.canAskAgain, result, processing, cameraError, requestCameraAccess, canScan]);

  useEffect(() => () => request.current?.abort(), []);

  const handleScan = async ({ type, data }: BarcodeScanningResult) => {
    if (type !== 'qr' || scanLocked.current || !canScan) return;
    scanLocked.current = true;
    setScanning(false);

    let payload: unknown;
    try {
      payload = JSON.parse(data);
    } catch {
      setResult({ kind: 'failure', message: 'Format kode QR presensi tidak valid.' });
      return;
    }
    if (typeof payload !== 'object' || payload === null || !('sessionId' in payload)
      || typeof payload.sessionId !== 'string' || !payload.sessionId) {
      setResult({ kind: 'failure', message: 'QR tidak memuat sesi presensi yang valid.' });
      return;
    }

    const sessionId = payload.sessionId;
    if (expectedSessionId && expectedSessionId !== sessionId) {
      setResult({ kind: 'failure', message: 'Kode QR ini berasal dari sesi lain. Pindai QR untuk sesi yang Anda buka.' });
      return;
    }
    const payloadCheck = checkSessionQrPayload(data, sessionId);
    if (payloadCheck !== 'matching') {
      setResult({ kind: 'failure', message: getAttendanceApiErrorMessage('QR_INVALID') });
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setProcessing(true);
    try {
      const verified = await verifySessionAttendanceQr(sessionId, data, controller.signal);
      if (controller.signal.aborted) return;
      if (!verified.ok) {
        setResult({ kind: 'failure', message: getAttendanceApiErrorMessage(verified.error.code) });
        return;
      }

      const location = await readAttendanceLocation(controller.signal);
      if (controller.signal.aborted) return;
      if (!location.ok) {
        setResult({ kind: 'failure', message: location.message });
        return;
      }

      if (AppState.currentState && AppState.currentState !== 'active') {
        setResult({ kind: 'failure', message: 'Buka kembali aplikasi untuk melanjutkan presensi.' });
        return;
      }

      const checkIn = await requestSessionAttendanceCheckIn(
        { sessionId, qrPayload: data, location: location.location },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (checkIn.ok) {
        const time = new Date(checkIn.data.checkedInAt).toLocaleTimeString('id-ID', { timeZone: APP_TIME_ZONE, hour: '2-digit', minute: '2-digit' });
        const message = 'Presensi berhasil tercatat pada ' + time + '.';
        if (expectedSessionId) setCompletedMessage(message);
        setResult({ kind: 'success', message });
      } else {
        setResult({ kind: 'failure', message: checkIn.error.message });
      }
    } catch {
      if (!controller.signal.aborted) {
        setResult({ kind: 'failure', message: 'Presensi belum dapat diproses. Periksa koneksi lalu coba lagi.' });
      }
    } finally {
      if (request.current === controller) request.current = null;
      setProcessing(false);
    }
  };

  return (
    <SafeAreaView edges={expectedSessionId ? [] : ['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Pindai QR Presensi</Text>
        <Text style={styles.subtitle}>Arahkan kamera ke QR dinamis yang ditampilkan asisten.</Text>
        {sessionTitle ? <Text style={styles.sessionTitle}>{sessionTitle}</Text> : null}
      </View>

      {permission?.granted && scanning && focused && canScan ? (
        <View style={styles.cameraFrame}>
          <CameraView
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            facing="back"
            onBarcodeScanned={handleScan}
            onMountError={() => setCameraError('Kamera tidak dapat dibuka. Periksa izin kamera lalu coba lagi.')}
            style={styles.camera}
          />
          <View pointerEvents="none" style={styles.scanOverlay}>
            <View style={styles.scanFrame} />
            <Text style={styles.scanHint}>Pindai QR sesi praktikum</Text>
          </View>
        </View>
      ) : processing ? (
        <View style={styles.processingBox}>
          <ActivityIndicator color={colors.primary} size="large" />
          <Text style={styles.bodyText}>Memverifikasi QR, lokasi, dan presensi…</Text>
        </View>
      ) : successMessage ? (
        <View style={[styles.permissionCard, styles.confirmationCard]}>
          <View aria-hidden style={[styles.resultIcon, styles.successIcon]}>
            <Text style={styles.successIconText}>✓</Text>
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.confirmationMessage}>{successMessage}</Text>
        </View>
      ) : unavailableMessage ? (
        <View style={styles.permissionCard}>
          <Text accessibilityLiveRegion="polite" style={styles.bodyText}>{unavailableMessage}</Text>
        </View>
      ) : (
        <View style={styles.permissionCard}>
          {!permission?.granted ? (
            <>
              <Text style={styles.bodyText}>
                Izin kamera diperlukan untuk memindai QR presensi sesi praktikum.
              </Text>
              {permission?.canAskAgain !== false ? (
                <ActionButton label="Izinkan Kamera" onPress={() => { void requestCameraAccess(); }} />
              ) : (
                <ActionButton label="Buka Pengaturan" onPress={() => { void Linking.openSettings(); }} />
              )}
            </>
          ) : (
            <>
              <Text style={styles.bodyText}>Kamera siap digunakan untuk memindai QR presensi.</Text>
              <ActionButton label="Mulai Pindai QR" onPress={() => { void beginScan(); }} />
            </>
          )}
        </View>
      )}

      <Modal transparent animationType="fade" visible={focused && result !== null} onRequestClose={closeResult}>
        <SafeAreaView style={styles.modalBackdrop}>
          <View accessibilityViewIsModal style={styles.resultCard}>
            <View aria-hidden style={[styles.resultIcon, result?.kind === 'success' ? styles.successIcon : styles.failureIcon]}>
              <Text style={result?.kind === 'success' ? styles.successIconText : styles.resultIconText}>
                {result?.kind === 'success' ? '✓' : '!'}
              </Text>
            </View>
            <Text accessibilityRole="header" style={styles.resultTitle}>
              {result?.kind === 'success' ? 'Presensi Berhasil' : 'Presensi Gagal'}
            </Text>
            <Text style={styles.resultMessage}>{result?.message}</Text>
            {permissionDenied && !permission?.granted ? (
              <>
                {permission?.canAskAgain !== false ? (
                  <ActionButton label="Coba Izinkan Lagi" onPress={() => { setResult(null); void requestCameraAccess(); }} />
                ) : (
                  <ActionButton label="Buka Pengaturan" onPress={() => { void Linking.openSettings(); }} />
                )}
                <Pressable accessibilityRole="button" onPress={() => setResult(null)} style={styles.dismissButton}>
                  <Text style={styles.dismissLabel}>Tutup</Text>
                </Pressable>
              </>
            ) : (
              <ActionButton label={result?.kind === 'success' ? 'Selesai' : 'Coba Pindai Lagi'} onPress={closeResult} />
            )}
          </View>
        </SafeAreaView>
      </Modal>

      <Modal transparent animationType="fade" visible={focused && Boolean(cameraError)} onRequestClose={() => setCameraError(null)}>
        <SafeAreaView style={styles.modalBackdrop}>
          <View accessibilityViewIsModal style={styles.resultCard}>
            <View aria-hidden style={[styles.resultIcon, styles.failureIcon]}>
              <Text style={styles.resultIconText}>!</Text>
            </View>
            <Text accessibilityRole="header" style={styles.resultTitle}>Kamera Tidak Tersedia</Text>
            <Text style={styles.resultMessage}>{cameraError}</Text>
            <ActionButton label="Coba Lagi" onPress={() => { setCameraError(null); void beginScan(); }} />
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { ...contentColumn, padding: spacing.lg, gap: spacing.xs },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  sessionTitle: { ...typography.control, color: colors.primary, marginTop: spacing.xs },
  permissionCard: { ...panelStyle(colors), margin: spacing.md, padding: spacing.lg, gap: spacing.md },
  bodyText: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  cameraFrame: { flex: 1, margin: spacing.md, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#101828' },
  camera: { flex: 1 },
  scanOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  scanFrame: { width: '76%', maxWidth: 250, maxHeight: '72%', aspectRatio: 1, borderWidth: 3, borderColor: colors.accent, borderRadius: radius.xl, backgroundColor: 'transparent' },
  scanHint: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', textShadowColor: '#000000', textShadowRadius: 6 },
  processingBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  dismissButton: { minHeight: dimensions.touchTarget, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  dismissLabel: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  modalBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg, backgroundColor: colors.scrim },
  resultCard: { ...panelStyle(colors), width: '100%', maxWidth: dimensions.panelWidth, alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  resultIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  confirmationCard: { alignItems: 'center', borderColor: colors.successBorder },
  confirmationMessage: { ...typography.control, color: colors.successText, textAlign: 'center' },
  successIcon: { width: 72, height: 72, borderRadius: radius.full, backgroundColor: colors.successBg },
  successIconText: { color: colors.successText, fontSize: 42, fontWeight: '800' },
  failureIcon: { backgroundColor: colors.dangerBg },
  resultIconText: { color: colors.text, fontSize: 30, fontWeight: '800' },
  resultTitle: { ...typography.sectionTitle, color: colors.text, textAlign: 'center' },
  resultMessage: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: spacing.xs },
}));
