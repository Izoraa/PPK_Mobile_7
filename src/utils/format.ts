export function timestampToDate(value: unknown): Date | null {
  let date: unknown = value;
  if (typeof value === 'string' || typeof value === 'number') {
    if (typeof value === 'string' && !value.trim()) return null;
    date = new Date(value);
  } else if (value && typeof value === 'object' && !(value instanceof Date)) {
    try {
      if ('toDate' in value && typeof value.toDate === 'function') {
        date = value.toDate();
      } else if ('toMillis' in value && typeof value.toMillis === 'function') {
        const millis: unknown = value.toMillis();
        date = typeof millis === 'number' ? new Date(millis) : null;
      }
    } catch {
      return null;
    }
  }
  return date instanceof Date && Number.isFinite(date.getTime()) ? date : null;
}

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

export const formatDate = (yyyyMmDd: string) =>
  new Date(yyyyMmDd).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export function formatSessionDateTime(value: unknown): string {
  const date = timestampToDate(value);
  return date?.toLocaleString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }) ?? 'Jadwal belum tersedia';
}
