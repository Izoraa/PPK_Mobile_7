import { timestampToDate } from '@/utils/format';

export function formatAttendanceTimestamp(timestamp: string) {
  const date = timestampToDate(timestamp);

  if (!date) {
    return 'Waktu presensi tidak valid';
  }

  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatAttendanceDate(timestamp: string) {
  const date = timestampToDate(timestamp);

  if (!date) {
    return 'Tanggal sesi tidak valid';
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}
