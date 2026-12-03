import { useCallback, useState, useSyncExternalStore } from "react";

import { createSubscriptionSnapshot } from "./subscriptionSnapshot";

import { subscribeActiveGeotagPoints, type GeotagPoint } from "./geotagService";

type GeotagError = {
  code:
    | "UNAUTHENTICATED"
    | "FORBIDDEN"
    | "NETWORK_ERROR"
    | "SERVICE_UNAVAILABLE"
    | "NOT_FOUND"
    | "VALIDATION_ERROR";
  retryable: boolean;
  message: string;
};

export type GeotagPointsState = {
  status: "loading" | "ready" | "error";
  points: GeotagPoint[];
  error: GeotagError | null;
  retry: () => void;
};

type Snapshot = Omit<GeotagPointsState, "retry">;
const loading: Snapshot = { status: "loading", points: [], error: null };

function createStore() {
  return createSubscriptionSnapshot<Snapshot>(loading, (publish) => {
    try {
      return subscribeActiveGeotagPoints(
        (points) => publish(() => ({ status: "ready", points, error: null })),
        (error) => publish((previous) => ({ status: "error", points: previous.points, error })),
      );
    } catch {
      publish(() => ({
        status: "error",
        points: [],
        error: {
          code: "SERVICE_UNAVAILABLE",
          retryable: true,
          message: "Listener lokasi gagal dimulai.",
        },
      }));
      return () => {};
    }
  });
}

export function useGeotagPoints(): GeotagPointsState {
  const [store, setStore] = useState(createStore);
  const retry = useCallback(() => setStore(createStore()), []);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getInitialSnapshot);

  return { ...state, retry };
}
