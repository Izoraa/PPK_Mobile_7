export const APP_TIME_ZONE = 'Asia/Jakarta';

const dateInputFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const timeInputFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: APP_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function formatWibDateInput(date: Date): string {
  const parts = dateInputFormatter.formatToParts(date);
  const part = (type: 'year' | 'month' | 'day') => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`;
}

export function formatWibTimeInput(date: Date): string {
  return timeInputFormatter.format(date);
}

export function parseWibDateTime(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000') || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return null;
  }
  const value = new Date(`${date}T${time}:00+07:00`);
  return Number.isFinite(value.getTime()) && formatWibDateInput(value) === date ? value : null;
}
