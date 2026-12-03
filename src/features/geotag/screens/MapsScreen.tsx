import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { useApp } from '@/state/AppContext';
import {
  getLabActivitySummary,
  useDeviceLocation,
  useGeotagPoints,
  useLabActivities,
  type GeotagId,
  type GeotagPoint,
  type LabSessionActivity,
} from '@/features/geotag';
import { radius, shadows, spacing, typography, dimensions } from '@/theme';
import { createThemedStyles, usePalette, panelStyle } from '@/theme/styles';
import { APP_TIME_ZONE } from '@/utils/timeZone';

const LOCAL_MAP_URI = 'file:///android_asset/labcheckin-map/index.html';
const MAP_USER_AGENT = 'LabCheckInMobile/1.0 (Android; educational app)';
const MAP_ATTRIBUTION_URL = 'https://www.openstreetmap.org/copyright';

const mapWebViewProps = {
  source: { uri: LOCAL_MAP_URI },
  // A rejected originWhitelist entry is handed to Linking by react-native-webview.
  // Route every navigation through the exact URL check instead.
  originWhitelist: ['*'],
  onShouldStartLoadWithRequest: ({ url }: { url: string }) => {
    if (url === MAP_ATTRIBUTION_URL) {
      void Linking.openURL(MAP_ATTRIBUTION_URL).catch(() => undefined);
    }
    return url === LOCAL_MAP_URI;
  },
  allowFileAccess: false,
  allowFileAccessFromFileURLs: false,
  allowUniversalAccessFromFileURLs: false,
  domStorageEnabled: false,
  setSupportMultipleWindows: false,
  mixedContentMode: 'never' as const,
};

function formatSessionTime(date: Date): string {
  return date.toLocaleString('id-ID', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function sessionStatusLabel(status: LabSessionActivity['status']): string {
  if (status === 'open') return 'Berlangsung';
  if (status === 'closed') return 'Ditutup';
  return 'Akan berlangsung';
}

function ActivityItem({ title, session }: { title: string; session: LabSessionActivity | null }) {
  const styles = useStyles();
  if (!session) {
    return (
      <View style={styles.activityItem}>
        <Text style={styles.activityTitle}>{title}</Text>
        <Text style={styles.mutedText}>Tidak ada sesi</Text>
      </View>
    );
  }

  return (
    <View style={styles.activityItem}>
      <View style={styles.activityHeading}>
        <Text style={styles.activityTitle}>{title}</Text>
        <Text style={[styles.statusChip, session.status === 'open' ? styles.openChip : styles.upcomingChip]}>
          {sessionStatusLabel(session.status)}
        </Text>
      </View>
      <Text style={styles.sessionName}>{session.title}</Text>
      <Text style={styles.mutedText}>
        {session.className}{session.classCode ? ` · ${session.classCode}` : ''}
      </Text>
      <Text style={styles.mutedText}>
        {formatSessionTime(session.startsAt)}–{formatSessionTime(session.endsAt)}
      </Text>
    </View>
  );
}

export default function MapsScreen({ embedded = false }: { embedded?: boolean }) {
  const styles = useStyles();
  const colors = usePalette();
  const router = useRouter();
  const { currentUser } = useApp();
  const geotags = useGeotagPoints();
  const activities = useLabActivities(currentUser?.id ?? null, currentUser?.role ?? null);
  const deviceLocation = useDeviceLocation();
  const webViewRef = useRef<WebView<unknown>>(null);
  const fullscreenWebViewRef = useRef<WebView<unknown>>(null);
  const [mapReady, setMapReady] = useState(false);
  const [fullscreenMapReady, setFullscreenMapReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [selectedGeotagId, setSelectedGeotagId] = useState<GeotagId | null>(null);
  const [tileFailed, setTileFailed] = useState(false);
  const [fullscreenTileFailed, setFullscreenTileFailed] = useState(false);
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!mapReady && !fullscreenMapReady) return;

    const mapColors = {
      background: colors.surfaceSubtle,
      surface: colors.surface,
      text: colors.text,
      muted: colors.textMuted,
      link: colors.link,
      action: colors.infoBg,
      border: colors.border,
    };
    const script = `window.setMapTheme?.(${JSON.stringify(mapColors)}); true;`;

    if (mapReady) webViewRef.current?.injectJavaScript(script);
    if (fullscreenMapReady) fullscreenWebViewRef.current?.injectJavaScript(script);
  }, [colors, mapReady, fullscreenMapReady]);

  useEffect(() => {
    if (!mapReady) return;
    const script = `window.setGeotagPoints(${JSON.stringify(geotags.points)}); true;`;
    webViewRef.current?.injectJavaScript(script);
  }, [geotags.points, mapReady]);

  useEffect(() => {
    if (!fullscreenMapReady) return;
    fullscreenWebViewRef.current?.injectJavaScript(`window.setGeotagPoints(${JSON.stringify(geotags.points)}); true;`);
  }, [geotags.points, fullscreenMapReady]);

  useEffect(() => {
    if (!mapReady || !deviceLocation.location) return;
    const script = `window.setUserLocation(${JSON.stringify(deviceLocation.location)}); true;`;
    webViewRef.current?.injectJavaScript(script);
  }, [deviceLocation.location, mapReady]);

  useEffect(() => {
    if (!fullscreenMapReady || !deviceLocation.location) return;
    fullscreenWebViewRef.current?.injectJavaScript(`window.setUserLocation(${JSON.stringify(deviceLocation.location)}); true;`);
  }, [deviceLocation.location, fullscreenMapReady]);

  const selectedPoint = useMemo<GeotagPoint | null>(
    () =>
      geotags.points.find((point) => point.geotagId === selectedGeotagId) ??
      geotags.points.find((point) => point.id === selectedGeotagId) ??
      null,
    [geotags.points, selectedGeotagId],
  );

  useEffect(() => {
    if (!selectedPoint || !mapReady) return;
    webViewRef.current?.injectJavaScript(`window.selectGeotag(${JSON.stringify(selectedPoint.geotagId)}); true;`);
  }, [selectedPoint, mapReady]);

  useEffect(() => {
    if (!selectedPoint || !fullscreenMapReady) return;
    fullscreenWebViewRef.current?.injectJavaScript(`window.selectGeotag(${JSON.stringify(selectedPoint.geotagId)}); true;`);
  }, [selectedPoint, fullscreenMapReady]);

  const handleMapMessage = useCallback((event: WebViewMessageEvent, fullScreen: boolean) => {
    try {
      const message: unknown = JSON.parse(event.nativeEvent.data);
      if (!message || typeof message !== 'object'
        || !('documentUrl' in message) || message.documentUrl !== LOCAL_MAP_URI
        || !('type' in message)) return;

      if (message.type === 'map-ready') {
        if (fullScreen) setFullscreenMapReady(true);
        else setMapReady(true);
      }
      if (message.type === 'geotag-select' && 'geotagId' in message) {
        const { geotagId } = message;
        const point = geotags.points.find((point) => point.geotagId === geotagId);
        if (point) setSelectedGeotagId(point.geotagId);
      }
      const setFailed = fullScreen ? setFullscreenTileFailed : setTileFailed;
      if (message.type === 'tile-error') setFailed(true);
      if (message.type === 'tile-ready') setFailed(false);
    } catch {
      // Ignore malformed messages from the embedded map document.
    }
  }, [geotags.points]);

  const retryMap = (fullScreen: boolean) => {
    const view = fullScreen ? fullscreenWebViewRef.current : webViewRef.current;
    const ready = fullScreen ? fullscreenMapReady : mapReady;
    const setFailed = fullScreen ? setFullscreenTileFailed : setTileFailed;
    setFailed(false);
    if (ready) view?.injectJavaScript('window.retryMapTiles(); true;');
    else view?.reload();
  };

  if (geotags.status === 'loading') {
    return <StatePanel title="Memuat titik laboratorium…" loading />;
  }

  if (geotags.status === 'error' && geotags.points.length === 0) {
    return (
      <StatePanel
        title={geotags.error?.message ?? 'Titik laboratorium gagal dimuat.'}
        actionLabel={geotags.error?.retryable ? 'Coba lagi' : undefined}
        onAction={geotags.error?.retryable ? geotags.retry : undefined}
        secondaryActionLabel={currentUser?.role === 'coordinator' ? 'Kelola Ruang Lab' : undefined}
        onSecondaryAction={
          currentUser?.role === 'coordinator'
            ? () => router.push('/(coordinator)/manage-laboratories' as any)
            : undefined
        }
      />
    );
  }

  if (Platform.OS !== 'android') {
    return (
      <StatePanel
        title="Peta LabCheckIn interaktif tersedia pada aplikasi Android."
        actionLabel={currentUser?.role === 'coordinator' ? 'Kelola Ruang Lab' : undefined}
        onAction={
          currentUser?.role === 'coordinator'
            ? () => router.push('/(coordinator)/manage-laboratories' as any)
            : undefined
        }
      />
    );
  }

  return (
    <SafeAreaView edges={embedded ? [] : ['top', 'left', 'right']} style={[styles.screen, embedded && styles.embeddedScreen]}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>Peta Laboratorium</Text>
        <Text style={styles.subheading}>
          Pilih marker untuk melihat lokasi, radius presensi, dan aktivitas praktikum.
        </Text>
        {currentUser?.role === 'coordinator' ? (
          <View style={styles.adminActions}>
            <Pressable
              accessibilityRole="button"
              style={[styles.manageButton, styles.secondaryManageButton]}
              onPress={() => router.push('/(coordinator)/manage-laboratories' as any)}
            >
              <Text style={[styles.manageButtonText, styles.secondaryManageButtonText]}>Kelola Ruang</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={styles.manageButton}
              onPress={() => router.push('/(coordinator)/geotags' as any)}
            >
              <Text style={styles.manageButtonText}>Atur Geotag</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {geotags.status === 'error' ? (
        <InlineNotice
          message={geotags.error?.message ?? 'Data geotag terbaru gagal dimuat.'}
          actionLabel="Coba lagi"
          onAction={geotags.retry}
        />
      ) : null}

      {deviceLocation.status === 'idle' ? (
        <InlineNotice
          message="Izinkan lokasi saat digunakan untuk menampilkan posisi perangkat pada peta."
          actionLabel="Tampilkan posisi saya"
          onAction={() => {
            void deviceLocation.start();
          }}
        />
      ) : null}
      {deviceLocation.status === 'loading' ? (
        <InlineNotice message="Mengambil posisi perangkat…" loading />
      ) : null}
      {deviceLocation.status === 'denied' ? (
        <InlineNotice
          message={
            deviceLocation.canAskAgain
              ? 'Izin lokasi ditolak. Peta laboratorium tetap tersedia tanpa posisi perangkat.'
              : 'Izin lokasi dimatikan untuk aplikasi. Aktifkan dari pengaturan aplikasi.'
          }
          actionLabel={deviceLocation.canAskAgain ? 'Coba minta izin' : 'Buka pengaturan'}
          onAction={() => {
            if (deviceLocation.canAskAgain) void deviceLocation.start();
            else void Linking.openSettings();
          }}
        />
      ) : null}
      {deviceLocation.status === 'services-disabled' ? (
        <InlineNotice
          message="Layanan lokasi perangkat mati."
          actionLabel="Aktifkan lokasi"
          onAction={() => {
            void deviceLocation.enableLocationServices();
          }}
        />
      ) : null}
      {deviceLocation.status === 'error' ? (
        <InlineNotice
          message="Posisi perangkat belum dapat diperoleh. Periksa GPS dan koneksi, lalu coba lagi."
          actionLabel="Coba lagi"
          onAction={() => {
            void deviceLocation.start();
          }}
        />
      ) : null}
      {tileFailed ? (
        <InlineNotice
          message="Peta dasar gagal dimuat. Periksa koneksi internet."
          actionLabel="Muat ulang peta"
          onAction={() => retryMap(false)}
        />
      ) : null}

      <View style={[styles.mapFrame, embedded && styles.embeddedMapFrame]}>
        <WebView<unknown>
          {...mapWebViewProps}
          ref={webViewRef}
          style={styles.map}
          nestedScrollEnabled
          javaScriptEnabled
          cacheEnabled
          cacheMode="LOAD_DEFAULT"
          userAgent={MAP_USER_AGENT}
          onMessage={(event) => handleMapMessage(event, false)}
          onLoadStart={() => setMapReady(false)}
          onError={() => setTileFailed(true)}
          onHttpError={() => setTileFailed(true)}
          accessibilityLabel="Peta interaktif OpenStreetMap titik laboratorium"
        />
        {!mapReady && !tileFailed ? (
          <View style={styles.mapLoading} pointerEvents="none">
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.mutedText}>Menyiapkan peta…</Text>
          </View>
        ) : null}
        <View style={styles.attribution}>
          <Text style={styles.attributionText}>© OpenStreetMap contributors</Text>
        </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tampilkan peta layar penuh"
        onPress={() => {
          setFullscreenMapReady(false);
          setFullscreenTileFailed(false);
          setFullscreen(true);
        }}
        style={({ pressed }) => [styles.fullscreenButton, pressed && styles.fullscreenButtonPressed]}
      >
        <Text style={styles.fullscreenButtonText}>⛶</Text>
      </Pressable>
      </View>

      <Modal visible={fullscreen} animationType="fade" onRequestClose={() => setFullscreen(false)} statusBarTranslucent>
        <SafeAreaProvider>
          <SafeAreaView style={styles.fullscreenScreen}>
            <View style={styles.fullscreenHeader}>
              <Text style={styles.fullscreenTitle}>Peta Laboratorium</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Tutup peta layar penuh" onPress={() => setFullscreen(false)} style={styles.fullscreenCloseButton}>
                <Text style={styles.fullscreenCloseText}>×</Text>
              </Pressable>
            </View>
            {fullscreenTileFailed ? (
              <InlineNotice
                message="Peta dasar gagal dimuat. Periksa koneksi internet."
                actionLabel="Muat ulang peta"
                onAction={() => retryMap(true)}
              />
            ) : null}
            <View style={styles.fullscreenMapFrame}>
              <WebView<unknown>
                {...mapWebViewProps}
                ref={fullscreenWebViewRef}
                style={styles.map}
                nestedScrollEnabled
                javaScriptEnabled
                cacheEnabled
                cacheMode="LOAD_DEFAULT"
                userAgent={MAP_USER_AGENT}
                onMessage={(event) => handleMapMessage(event, true)}
                onLoadStart={() => setFullscreenMapReady(false)}
                onError={() => setFullscreenTileFailed(true)}
                onHttpError={() => setFullscreenTileFailed(true)}
                accessibilityLabel="Peta interaktif OpenStreetMap layar penuh"
              />
              {!fullscreenMapReady && !fullscreenTileFailed ? (
                <View style={styles.mapLoading} pointerEvents="none">
                  <ActivityIndicator color={colors.primary} />
                  <Text style={styles.mutedText}>Menyiapkan petaâ€¦</Text>
                </View>
              ) : null}
            </View>
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>

      {selectedPoint ? (
        <View style={styles.detailCard}>
          <View style={styles.detailHeader}>
            <View style={styles.geotagBadge}>
              <Text style={styles.geotagBadgeText}>{selectedPoint.geotagId}</Text>
            </View>
            <View style={styles.detailTitleWrap}>
              <Text style={styles.detailTitle}>{selectedPoint.name}</Text>
              <Text style={styles.mutedText}>Radius presensi {selectedPoint.radiusMeters} m</Text>
            </View>
          </View>
          <Text style={styles.coordinateText}>
            {selectedPoint.latitude.toFixed(7)}, {selectedPoint.longitude.toFixed(7)}
          </Text>
          <View style={styles.separator} />
          {activities.status === 'loading' ? (
            <View style={styles.activityLoading}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.mutedText}>Memuat aktivitas…</Text>
            </View>
          ) : activities.status === 'error' ? (
            <View style={styles.activityItem}>
              <Text style={styles.mutedText}>{activities.error?.message}</Text>
              {activities.error?.retryable ? (
                <Text onPress={activities.retry} style={styles.retryText}>
                  Coba lagi
                </Text>
              ) : null}
            </View>
          ) : (
            (() => {
              const summary = getLabActivitySummary(selectedPoint, activities.sessions, new Date(clock));
              return (
                <>
                  <ActivityItem title="Sedang berlangsung" session={summary.current} />
                  <ActivityItem title="Berikutnya" session={summary.next} />
                </>
              );
            })()
          )}
        </View>
      ) : (
        <View style={styles.selectionHint}>
          <Text style={styles.mutedText}>Pilih marker untuk melihat detail lokasi dan aktivitas.</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

function StatePanel({
  title,
  loading = false,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
}: {
  title: string;
  loading?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}) {
  const styles = useStyles();
  const colors = usePalette();
  return (
    <SafeAreaView style={styles.statePanel} edges={['top', 'left', 'right']}>
      {loading ? <ActivityIndicator color={colors.primary} /> : null}
      <Text accessibilityRole={loading ? undefined : 'alert'} style={styles.stateText}>
        {title}
      </Text>
      {actionLabel && onAction ? <ActionButton label={actionLabel} onPress={onAction} /> : null}
      {secondaryActionLabel && onSecondaryAction ? (
        <ActionButton label={secondaryActionLabel} onPress={onSecondaryAction} />
      ) : null}
    </SafeAreaView>
  );
}

function InlineNotice({
  message,
  actionLabel,
  onAction,
  loading = false,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  loading?: boolean;
}) {
  const styles = useStyles();
  const colors = usePalette();
  return (
    <View style={styles.notice}>
      {loading ? <ActivityIndicator size="small" color={colors.primary} /> : null}
      <Text style={styles.noticeText}>{message}</Text>
      {actionLabel && onAction ? <ActionButton label={actionLabel} onPress={onAction} compact /> : null}
    </View>
  );
}

function ActionButton({ label, onPress, compact = false }: { label: string; onPress: () => void; compact?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.actionButton, compact && styles.actionButtonCompact]}
    >
      <Text style={styles.actionButtonText}>{label}</Text>
    </Pressable>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  embeddedScreen: {
    flex: 0,
    paddingHorizontal: 0,
    paddingBottom: spacing.md,
  },
  header: { paddingTop: spacing.sm, paddingBottom: spacing.xs },
  adminActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  manageButton: {
    minHeight: dimensions.touchTarget,
    flex: 1,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryManageButton: { backgroundColor: colors.primaryLight },
  secondaryManageButtonText: { color: colors.primary },
  manageButtonText: { color: colors.onPrimary, fontSize: 12, fontWeight: '700' },
  heading: { ...typography.sectionTitle, color: colors.text },
  subheading: { color: colors.textMuted, fontSize: 13, marginTop: 3 },
  mapFrame: {
    flex: 1,
    minHeight: 240,
    overflow: 'hidden',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.neutralBg,
    ...shadows.sm,
  },
  embeddedMapFrame: {
    flex: 0,
    height: 340,
  },
  fullscreenButton: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    zIndex: 3,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.md,
  },
  fullscreenButtonPressed: { opacity: 0.75 },
  fullscreenButtonText: { color: colors.text, fontSize: 28, fontWeight: '700', lineHeight: 32 },
  fullscreenScreen: { flex: 1, paddingTop: spacing.md, paddingHorizontal: spacing.md, paddingBottom: spacing.md, backgroundColor: colors.background },
  fullscreenHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: spacing.md },
  fullscreenTitle: { ...typography.sectionTitle, color: colors.text, flexShrink: 1 },
  fullscreenCloseButton: { width: dimensions.touchTarget, height: dimensions.touchTarget, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: colors.surface },
  fullscreenCloseText: { color: colors.text, fontSize: 30, lineHeight: 34 },
  fullscreenMapFrame: { flex: 1, overflow: 'hidden', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.neutralBg },
  map: { flex: 1, backgroundColor: colors.neutralBg },
  mapLoading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.neutralBg,
  },
  attribution: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    zIndex: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: colors.surface,
  },
  attributionText: { color: colors.textMuted, fontSize: 10 },
  detailCard: { ...panelStyle(colors), gap: spacing.sm },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  detailTitleWrap: { flex: 1 },
  geotagBadge: {
    minWidth: 38,
    height: 38,
    paddingHorizontal: 6,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  geotagBadgeText: { color: colors.onPrimary, fontWeight: '800', fontSize: 14 },
  detailTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  coordinateText: { color: colors.textMuted, fontSize: 12, fontVariant: ['tabular-nums'] },
  separator: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  activityItem: { gap: 2, paddingVertical: spacing.xs },
  activityHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  activityTitle: { color: colors.text, fontSize: 12, fontWeight: '700' },
  sessionName: { color: colors.text, fontSize: 14, fontWeight: '600' },
  mutedText: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  statusChip: {
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    fontSize: 10,
    fontWeight: '700',
  },
  openChip: { color: colors.successText, backgroundColor: colors.successBg },
  upcomingChip: { color: colors.primary, backgroundColor: colors.primaryLight },
  activityLoading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  retryText: { alignSelf: 'flex-start', marginTop: 4, color: colors.primary, fontSize: 13, fontWeight: '700' },
  selectionHint: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    alignItems: 'center',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  noticeText: { flex: 1, color: colors.text, fontSize: 12, lineHeight: 17 },
  actionButton: {
    minHeight: dimensions.touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonCompact: { minHeight: dimensions.touchTarget, paddingHorizontal: spacing.sm },
  actionButtonText: { color: colors.onPrimary, fontSize: 12, fontWeight: '700' },
  statePanel: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.background,
  },
  stateText: { color: colors.text, fontSize: 15, textAlign: 'center', lineHeight: 22 },
}));
