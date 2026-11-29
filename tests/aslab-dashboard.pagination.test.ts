import {
  clampHistoryVisibleCount,
  getNextHistoryVisibleCount,
  getVisibleHistoryItems,
  HISTORY_PAGE_SIZE,
  resetHistoryVisibleCount,
} from '@/features/aslab-dashboard/historyPagination';

describe('SRS24 history pagination', () => {
  const sessions = Array.from({ length: 25 }, (_, index) => `session-${index + 1}`);

  test('starts with the ten newest items and preserves order', () => {
    expect(HISTORY_PAGE_SIZE).toBe(10);
    expect(getVisibleHistoryItems(sessions, resetHistoryVisibleCount())).toEqual(sessions.slice(0, 10));
  });

  test('adds ten items per page without duplicates', () => {
    const firstPage = getVisibleHistoryItems(sessions, 10);
    const secondPage = getVisibleHistoryItems(sessions, getNextHistoryVisibleCount(10, sessions.length));

    expect(secondPage).toHaveLength(20);
    expect(secondPage.slice(10)).toEqual(sessions.slice(10, 20));
    expect(new Set(secondPage).size).toBe(secondPage.length);
    expect(firstPage).toEqual(secondPage.slice(0, 10));
  });

  test('hides the next-page range when all available items are visible', () => {
    expect(getNextHistoryVisibleCount(10, 10)).toBe(10);
    expect(getNextHistoryVisibleCount(10, 11)).toBe(11);
    expect(getNextHistoryVisibleCount(10, 20)).toBe(20);
  });

  test('clamps visible items when the snapshot becomes smaller', () => {
    expect(clampHistoryVisibleCount(20, 7)).toBe(7);
    expect(getVisibleHistoryItems(sessions.slice(0, 7), clampHistoryVisibleCount(20, 7))).toHaveLength(7);
  });

  test('resets to ten when the selected period changes', () => {
    expect(resetHistoryVisibleCount()).toBe(10);
  });
});
