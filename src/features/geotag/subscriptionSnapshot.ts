export function createSubscriptionSnapshot<T>(
  initialSnapshot: T,
  start: (publish: (update: (previous: T) => T) => void) => () => void,
) {
  let snapshot = initialSnapshot;

  return {
    getSnapshot: () => snapshot,
    getInitialSnapshot: () => initialSnapshot,
    subscribe: (onStoreChange: () => void) => {
      let active = true;
      const unsubscribe = start((update) => {
        if (!active) return;
        snapshot = update(snapshot);
        onStoreChange();
      });

      return () => {
        active = false;
        unsubscribe();
      };
    },
  };
}
