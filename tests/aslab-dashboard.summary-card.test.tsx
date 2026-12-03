import React from 'react';
import { SessionParticipationSummaryCard } from '@/features/aslab-dashboard/SessionParticipationSummaryCard';

const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (element: React.ReactElement) => string;
}>('react-dom/server');

jest.mock('react-native', () => {
  const ReactRuntime = jest.requireActual<typeof React>('react');
  const host = (tag: string) => (props: Record<string, unknown>) => {
    const { children, style: _style, ...rest } = props;
    return ReactRuntime.createElement(tag, rest, children as React.ReactNode);
  };

  return {
    ActivityIndicator: host('span'),
    StyleSheet: { create: (styles: unknown) => styles },
    Text: host('span'),
    View: host('div'),
  };
});

const summary = {
  attendanceCount: 8,
  lateCount: 2,
  pendingLeaveCount: 2,
  approvedLeaveCount: 3,
  rejectedLeaveCount: 1,
};

function renderCard(props: React.ComponentProps<typeof SessionParticipationSummaryCard>) {
  return renderToStaticMarkup(React.createElement(SessionParticipationSummaryCard, props));
}

describe('SRS24 SessionParticipationSummaryCard', () => {
  test('shows a loading state without summary numbers', () => {
    const markup = renderCard({ status: 'loading' });

    expect(markup).toContain('Memuat ringkasan');
    expect(markup).not.toContain('>0<');
  });

  test('explains unavailable access instead of presenting zero values', () => {
    const markup = renderCard({ status: 'unavailable' });

    expect(markup).toContain('akses data participation belum tersedia');
    expect(markup).not.toContain('>0<');
  });

  test('shows the supplied error message', () => {
    const markup = renderCard({ status: 'error', errorMessage: 'Akses participation ditolak.' });

    expect(markup).toContain('Akses participation ditolak.');
    expect(markup).not.toContain('>0<');
  });

  test('shows only values supplied by a ready summary', () => {
    const markup = renderCard({ status: 'ready', summary });

    expect(markup).toContain('>8<');
    expect(markup).toContain('>2<');
    expect(markup).toContain('>3<');
    expect(markup).toContain('>1<');
  });

  test('shows the late count when attendance status is available', () => {
    const markup = renderCard({ status: 'ready', summary });

    expect(markup).toContain('Terlambat');
    expect(markup).toContain('>2<');
    expect(markup).not.toContain('data keterlambatan belum tersedia');
  });

  test('keeps late data explicitly unavailable when the field is missing', () => {
    const markup = renderCard({ status: 'ready', summary: { ...summary, lateCount: null } });

    expect(markup).toContain('data keterlambatan belum tersedia');
    expect(markup).not.toContain('>0<');
  });
});
