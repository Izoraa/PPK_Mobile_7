import {
  collection,
  doc,
  GeoPoint,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type FirestoreError,
  type QuerySnapshot,
  type Unsubscribe,
} from "firebase/firestore";

import { getFirebaseFirestore } from "@/lib/firebase/client";

export type GeotagId = string;

export interface GeotagPoint {
  id: string; // Firestore document ID
  geotagId: GeotagId;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export type GeotagErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NETWORK_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "NOT_FOUND"
  | "VALIDATION_ERROR";

export type GeotagError = {
  code: GeotagErrorCode;
  retryable: boolean;
  message: string;
};

export type GeotagResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: GeotagError };

const CANONICAL_ORDER = ["A", "B", "C", "D"];

function mapFirestoreError(error: unknown): GeotagErrorCode {
  const code = (error as FirestoreError | undefined)?.code;

  if (code === "permission-denied") return "FORBIDDEN";
  if (code === "unauthenticated") return "UNAUTHENTICATED";
  if (code === "unavailable" || code === "deadline-exceeded")
    return "NETWORK_ERROR";
  return "SERVICE_UNAVAILABLE";
}

function readGeoPointCoordinates(
  raw: unknown,
): { latitude: number; longitude: number } | null {
  if (raw instanceof GeoPoint) {
    return { latitude: raw.latitude, longitude: raw.longitude };
  }
  if (
    raw &&
    typeof raw === "object" &&
    "latitude" in raw &&
    "longitude" in raw &&
    typeof (raw as { latitude: unknown }).latitude === "number" &&
    typeof (raw as { longitude: unknown }).longitude === "number"
  ) {
    const point = raw as { latitude: number; longitude: number };
    if (
      Number.isFinite(point.latitude) &&
      point.latitude >= -90 &&
      point.latitude <= 90 &&
      Number.isFinite(point.longitude) &&
      point.longitude >= -180 &&
      point.longitude <= 180
    ) {
      return { latitude: point.latitude, longitude: point.longitude };
    }
  }
  return null;
}

function deriveFallbackGeotagId(name: string, docId: string, used: Set<string>): string {
  const initial = name.trim().replace(/[^a-zA-Z0-9]/g, "").slice(0, 3).toUpperCase();
  const base = initial || docId.slice(0, 3).toUpperCase() || "LAB";
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}${suffix}`)) suffix += 1;
  return `${base}${suffix}`;
}

export function parseGeotagSnapshot(
  snapshot: QuerySnapshot,
): GeotagResult<GeotagPoint[]> {
  if (snapshot.empty) {
    return {
      ok: false,
      error: {
        code: "NOT_FOUND",
        retryable: false,
        message: "Tidak ada ruang laboratorium aktif.",
      },
    };
  }

  const points: GeotagPoint[] = [];
  const seen = new Set<string>();
  let invalidCount = 0;

  for (const document of snapshot.docs) {
    const data = document.data();
    const coords = readGeoPointCoordinates(data.geoPoint);
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const radiusMeters =
      typeof data.radiusMeters === "number" &&
      Number.isFinite(data.radiusMeters) &&
      data.radiusMeters > 0
        ? data.radiusMeters
        : null;

    if (!name || !coords || radiusMeters === null) {
      invalidCount += 1;
      continue;
    }

    const rawGeotagId =
      typeof data.geotagId === "string" && data.geotagId.trim()
        ? data.geotagId.trim().toUpperCase()
        : deriveFallbackGeotagId(name, document.id, seen);

    const uniqueGeotagId = seen.has(rawGeotagId)
      ? deriveFallbackGeotagId(rawGeotagId, document.id, seen)
      : rawGeotagId;

    seen.add(uniqueGeotagId);
    points.push({
      id: document.id,
      geotagId: uniqueGeotagId,
      name,
      latitude: coords.latitude,
      longitude: coords.longitude,
      radiusMeters,
    });
  }

  if (points.length === 0) {
    return {
      ok: false,
      error: {
        code: invalidCount > 0 ? "VALIDATION_ERROR" : "NOT_FOUND",
        retryable: false,
        message:
          invalidCount > 0
            ? "Data koordinat dan radius ruang laboratorium aktif belum lengkap atau tidak valid."
            : "Tidak ada titik laboratorium aktif.",
      },
    };
  }

  points.sort((a, b) => {
    const indexA = CANONICAL_ORDER.indexOf(a.geotagId);
    const indexB = CANONICAL_ORDER.indexOf(b.geotagId);
    if (indexA !== -1 && indexB !== -1) return indexA - indexB;
    if (indexA !== -1) return -1;
    if (indexB !== -1) return 1;
    return a.geotagId.localeCompare(b.geotagId, "id") || a.name.localeCompare(b.name, "id");
  });

  return { ok: true, data: points };
}

export async function getActiveGeotagPoints(): Promise<
  GeotagResult<GeotagPoint[]>
> {
  try {
    const db = getFirebaseFirestore();
    const snapshot = await getDocs(
      query(collection(db, "laboratories"), where("isActive", "==", true)),
    );

    return parseGeotagSnapshot(snapshot);
  } catch (error) {
    const code = mapFirestoreError(error);
    return {
      ok: false,
      error: {
        code,
        retryable: code === "NETWORK_ERROR" || code === "SERVICE_UNAVAILABLE",
        message: "Gagal membaca titik laboratorium dari Firestore.",
      },
    };
  }
}

export function subscribeActiveGeotagPoints(
  onChange: (points: GeotagPoint[]) => void,
  onError: (error: GeotagError) => void,
): Unsubscribe {
  const db = getFirebaseFirestore();
  const pointsQuery = query(
    collection(db, "laboratories"),
    where("isActive", "==", true),
  );

  return onSnapshot(
    pointsQuery,
    (snapshot) => {
      const result = parseGeotagSnapshot(snapshot);

      if (result.ok) {
        onChange(result.data);
      } else {
        onError(result.error);
      }
    },
    (error) => {
      const code = mapFirestoreError(error);
      onError({
        code,
        retryable: code === "NETWORK_ERROR" || code === "SERVICE_UNAVAILABLE",
        message: "Gagal membaca titik laboratorium dari Firestore.",
      });
    },
  );
}

export async function updateGeotagPoint(
  laboratoryDocumentId: string,
  latitude: number,
  longitude: number,
  radiusMeters: number,
): Promise<GeotagResult<void>> {
  if (
    !laboratoryDocumentId.trim() ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    !Number.isFinite(radiusMeters) ||
    radiusMeters <= 0
  ) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        retryable: false,
        message: "Koordinat harus berada dalam rentang valid dan radius harus lebih dari 0 meter.",
      },
    };
  }

  try {
    const db = getFirebaseFirestore();
    await updateDoc(doc(db, "laboratories", laboratoryDocumentId), {
      geoPoint: new GeoPoint(latitude, longitude),
      radiusMeters,
      updatedAt: serverTimestamp(),
    });

    return { ok: true, data: undefined };
  } catch (error) {
    const code = mapFirestoreError(error);
    return {
      ok: false,
      error: {
        code,
        retryable: code === "NETWORK_ERROR" || code === "SERVICE_UNAVAILABLE",
        message:
          code === "FORBIDDEN"
            ? "Hanya Aslab (coordinator) yang dapat mengubah titik geotag."
            : "Gagal menyimpan perubahan titik geotag.",
      },
    };
  }
}
