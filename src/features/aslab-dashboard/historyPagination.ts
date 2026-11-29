export const HISTORY_PAGE_SIZE = 10;

export function resetHistoryVisibleCount(): number {
  return HISTORY_PAGE_SIZE;
}

export function clampHistoryVisibleCount(current: number, available: number): number {
  return Math.min(Math.max(current, 0), Math.max(available, 0));
}

export function getNextHistoryVisibleCount(current: number, available: number): number {
  return Math.min(current + HISTORY_PAGE_SIZE, Math.max(available, 0));
}

export function getVisibleHistoryItems<T>(items: readonly T[], visibleCount: number): T[] {
  return items.slice(0, Math.max(visibleCount, 0));
}
