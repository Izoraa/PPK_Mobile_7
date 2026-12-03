import { timestampToDate } from '@/utils/format';
import { APP_TIME_ZONE } from '@/utils/timeZone';

export function formatAttendanceTimestamp(timestamp: string) {
  const date = timestampToDate(timestamp);

  if (!date) {
    return 'Waktu presensi tidak valid';
  }

  return new Intl.DateTimeFormat('id-ID', {
    timeZone: APP_TIME_ZONE,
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
    timeZone: APP_TIME_ZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}
