import React from 'react';
import DashboardOverview from '@/features/aslab-dashboard/DashboardOverview';
import { mapLaboratory } from '@/features/aslab-dashboard/service';
import { useAslabDashboard } from '@/features/aslab-dashboard/hooks';
import type { DashboardSnapshot } from '@/features/aslab-dashboard/types';

const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (element: React.ReactElement) => string;
}>('react-dom/server');

jest.mock('react-native', () => {
  const ReactRuntime = jest.requireActual<typeof React>('react');
  const host = (tag: string) => (props: Record<string, unknown>) => {
    const {
      children,
      style: _style,
      accessibilityRole: _accessibilityRole,
      accessibilityState: _accessibilityState,
      ...rest
    } = props;
    return ReactRuntime.createElement(tag, rest, children as React.ReactNode);
  };

  return {
    ActivityIndicator: host('span'),
    Pressable: host('button'),
    StyleSheet: { create: (styles: unknown) => styles },
    Text: host('span'),
    View: host('div'),
  };
});

jest.mock('@/lib/firebase/client', () => ({
  getFirebaseFirestore: jest.fn(() => ({})),
}));

jest.mock('@/features/aslab-dashboard/hooks', () => ({
  useAslabDashboard: jest.fn(),
  useAslabFinance: jest.fn(() => ({
    snapshot: { fines: [], paymentTransactions: [], sourceStatus: { fines: 'ready', paymentTransactions: 'ready' }, sourceErrors: {} },
    retry: jest.fn(),
  })),
}));

const mockedUseAslabDashboard = useAslabDashboard as jest.MockedFunction<typeof useAslabDashboard>;

function dateFromNow(offsetMs: number) {
  return new Date(Date.now() + offsetMs);
}

function snapshot(): DashboardSnapshot {
  return {
    laboratories: [
      {
        id: 'lab-description',
        name: 'Laboratorium Jaringan',
        description: 'Gedung A lantai 2',
        course: 'Jaringan Komputer',
        latitude: null,
        longitude: null,
        isActive: true,
      },
      {
        id: 'lab-coordinates',
        name: 'Laboratorium Basis Data',
        description: '',
        course: 'Basis Data',
        latitude: -6.2,
        longitude: 106.8,
        isActive: true,
      },
      {
        id: 'lab-inactive',
        name: 'Laboratorium Arsip',
        description: 'Tidak ditampilkan',
        course: 'Arsip',
        latitude: null,
        longitude: null,
        isActive: false,
      },
    ],
    classes: [
      {
        id: 'class-1',
        name: 'Kelas Jaringan',
        course: 'Jaringan Komputer',
        labId: 'lab-description',
        isArchived: false,
      },
    ],
    sessions: [
      {
        id: 'session-open',
        classId: 'class-1',
        labId: 'lab-description',
        title: 'Sesi Open',
        room: 'Ruang A',
        status: 'open',
        isArchived: false,
        startsAt: dateFromNow(-30 * 60 * 1000),
        endsAt: dateFromNow(60 * 60 * 1000),
      },
      {
        id: 'session-upcoming',
        classId: 'class-1',
        labId: 'lab-coordinates',
        title: 'Sesi Mendatang',
        room: 'Ruang B',
        status: 'not_open',
        isArchived: false,
        startsAt: dateFromNow(60 * 60 * 1000),
        endsAt: dateFromNow(2 * 60 * 60 * 1000),
      },
      {
        id: 'session-closed',
        classId: 'class-1',
        labId: 'lab-description',
        title: 'Sesi Closed',
        room: 'Ruang C',
        status: 'closed',
        isArchived: false,
        startsAt: dateFromNow(-60 * 60 * 1000),
        endsAt: dateFromNow(-30 * 60 * 1000),
      },
    ],
    memberships: [],
    sourceStatus: {
      laboratories: 'ready',
      classes: 'ready',
      sessions: 'ready',
      memberships: 'ready',
    },
    sourceErrors: {},
  };
}

function renderDashboard() {
  mockedUseAslabDashboard.mockReturnValue({ snapshot: snapshot(), retry: jest.fn() });
  return renderToStaticMarkup(React.createElement(DashboardOverview));
}

describe('S4-SRS-23 DashboardOverview laboratory monitoring', () => {
  beforeEach(() => mockedUseAslabDashboard.mockReset());

  test('shows laboratory names and description/coordinate location fallback', () => {
    const markup = renderDashboard();

    expect(markup).toContain('Laboratorium Jaringan');
    expect(markup).toContain('Gedung A lantai 2');
    expect(markup).toContain('Laboratorium Basis Data');
    expect(markup).toContain('Koordinat -6.2, 106.8');
    expect(markup).not.toContain('Laboratorium Arsip');
  });

  test('shows session room and formatted schedule time', () => {
    const markup = renderDashboard();

    expect(markup).toContain('Ruang A');
    expect(markup).toContain('Ruang B');
    expect(markup).toMatch(/\d{2}[.:]\d{2}/);
  });

  test('labels open and upcoming sessions correctly', () => {
    const markup = renderDashboard();

    expect(markup).toContain('Sesi Open');
    expect(markup).toContain('Sedang berlangsung');
    expect(markup).toContain('Sesi Mendatang');
    expect(markup).toContain('Akan datang');
  });

  test('does not put closed sessions in active monitoring', () => {
    const markup = renderDashboard();
    const monitoringMarkup = markup.split('<span>Jadwal berjalan')[0];

    expect(monitoringMarkup).not.toContain('Sesi Closed');
    expect(monitoringMarkup).not.toContain('Closed');
    expect(markup).toContain('Sesi Closed');
  });

  test('shows the correct idle status when a laboratory has no active or upcoming session', () => {
    const dashboard = snapshot();
    dashboard.sessions = [];
    mockedUseAslabDashboard.mockReturnValue({ snapshot: dashboard, retry: jest.fn() });

    const markup = renderToStaticMarkup(React.createElement(DashboardOverview));

    expect(markup).toContain('Laboratorium Jaringan');
    expect(markup).toContain('Tidak aktif');
    expect(markup).toContain('Belum ada sesi open atau jadwal mendatang.');
  });

  test('maps GeoPoint coordinates and laboratory metadata', () => {
    expect(mapLaboratory('lab-geopoint', {
      name: 'Laboratorium Geo',
      description: 'Gedung Geo',
      geoPoint: { latitude: -6.175, longitude: 106.827 },
      radiusMeters: 40,
      geotagId: 'A',
      isActive: true,
    })).toMatchObject({
      latitude: -6.175,
      longitude: 106.827,
      radiusMeters: 40,
      geotagId: 'A',
    });
  });

  test('falls back to legacy top-level coordinates when GeoPoint is unavailable', () => {
    expect(mapLaboratory('lab-legacy', {
      latitude: -6.2,
      longitude: 106.8,
      isActive: true,
    })).toMatchObject({ latitude: -6.2, longitude: 106.8 });
  });

  test('maps invalid coordinates as null', () => {
    expect(mapLaboratory('lab-invalid', {
      geoPoint: { latitude: 'invalid', longitude: Number.NaN },
      latitude: Infinity,
      longitude: null,
      isActive: true,
    })).toMatchObject({ latitude: null, longitude: null });
  });

  test('uses courses from classes assigned to the matching laboratory only', () => {
    const dashboard = snapshot();
    dashboard.classes = [
      { id: 'class-a', name: 'Kelas A', course: 'Jaringan Komputer', labId: 'lab-description', isArchived: false },
      { id: 'class-b', name: 'Kelas B', course: 'Basis Data', labId: 'lab-description', isArchived: false },
      { id: 'class-other', name: 'Kelas Lain', course: 'Sistem Operasi', labId: 'lab-coordinates', isArchived: false },
    ];
    mockedUseAslabDashboard.mockReturnValue({ snapshot: dashboard, retry: jest.fn() });

    const markup = renderToStaticMarkup(React.createElement(DashboardOverview));

    expect(markup).toContain('Jaringan Komputer, Basis Data');
    expect(markup).toContain('Sistem Operasi');
    expect(markup).not.toContain('Jaringan Komputer, Sistem Operasi');
  });
});
