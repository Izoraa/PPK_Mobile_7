jest.mock("@/lib/firebase/client", () => ({
  getFirebaseFirestore: jest.fn(),
}));

jest.mock("firebase/firestore", () => {
  const actual = jest.requireActual("firebase/firestore");
  return {
    ...actual,
    doc: jest.fn(),
    serverTimestamp: jest.fn(),
    updateDoc: jest.fn(),
  };
});

import { doc, GeoPoint, serverTimestamp, updateDoc, type QuerySnapshot } from "firebase/firestore";

import { getFirebaseFirestore } from "@/lib/firebase/client";
import { parseGeotagSnapshot, updateGeotagPoint } from "@/features/geotag/geotagService";

const database = {} as ReturnType<typeof getFirebaseFirestore>;
const documentReference = {};

function makeSnapshot(
  items: Array<{ id: string; data: Record<string, unknown> }>,
): QuerySnapshot {
  return {
    empty: items.length === 0,
    docs: items.map((item) => ({
      id: item.id,
      data: () => item.data,
    })),
  } as unknown as QuerySnapshot;
}

describe("updateGeotagPoint", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getFirebaseFirestore as jest.Mock).mockReturnValue(database);
    (doc as jest.Mock).mockReturnValue(documentReference);
    (serverTimestamp as jest.Mock).mockReturnValue("server-timestamp");
    (updateDoc as jest.Mock).mockResolvedValue(undefined);
  });

  it.each([
    ["latitude out of range", 90.1, 110.4, 50],
    ["longitude out of range", -7, 180.1, 50],
    ["zero radius", -7, 110.4, 0],
    ["empty document id", -7, 110.4, 50, ""],
  ])("rejects %s without writing", async (_caseName, latitude, longitude, radiusMeters, id = "lab-a") => {
    const result = await updateGeotagPoint(id, latitude, longitude, radiusMeters);

    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("writes only the geotag fields and update timestamp", async () => {
    const result = await updateGeotagPoint("lab-a", -7.0490375, 110.441484375, 50);

    expect(result).toEqual({ ok: true, data: undefined });
    expect(doc).toHaveBeenCalledWith(database, "laboratories", "lab-a");
    expect(updateDoc).toHaveBeenCalledWith(documentReference, {
      geoPoint: expect.any(GeoPoint),
      radiusMeters: 50,
      updatedAt: "server-timestamp",
    });
    const writtenGeoPoint = (updateDoc as jest.Mock).mock.calls[0][1].geoPoint as GeoPoint;
    expect(writtenGeoPoint.latitude).toBe(-7.0490375);
    expect(writtenGeoPoint.longitude).toBe(110.441484375);
  });
});

describe("parseGeotagSnapshot", () => {
  it("returns NOT_FOUND when there are no active laboratories", () => {
    const result = parseGeotagSnapshot(makeSnapshot([]));
    expect(result).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("dynamically supports 5 active labs (A-D canonical order then custom ids) and deduplicates geotagIds", () => {
    const snapshot = makeSnapshot([
      {
        id: "lab-e",
        data: {
          name: "Lab Riset E",
          geotagId: "e",
          geoPoint: new GeoPoint(-7.05, 110.44),
          radiusMeters: 70,
        },
      },
      {
        id: "lab-c",
        data: {
          name: "Lab C",
          geotagId: "C",
          geoPoint: { latitude: -7.0492, longitude: 110.4411 },
          radiusMeters: 50,
        },
      },
      {
        id: "lab-a",
        data: {
          name: "Lab A",
          geotagId: "A",
          geoPoint: new GeoPoint(-7.049, 110.441),
          radiusMeters: 45,
        },
      },
      {
        id: "lab-dup-a",
        data: {
          name: "Lab A Ekstensi",
          geotagId: "A",
          geoPoint: new GeoPoint(-7.0495, 110.4415),
          radiusMeters: 40,
        },
      },
      {
        id: "lab-invalid",
        data: {
          name: "Lab Belum Siap",
          geotagId: "X",
          geoPoint: null,
          radiusMeters: 0,
        },
      },
    ]);

    const result = parseGeotagSnapshot(snapshot);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data).toHaveLength(4);
    expect(result.data.map((p) => p.geotagId)).toEqual(["A", "C", "A2", "E"]);
    expect(result.data.find((p) => p.id === "lab-e")).toMatchObject({
      geotagId: "E",
      name: "Lab Riset E",
      radiusMeters: 70,
    });
  });

  it("returns VALIDATION_ERROR when active labs exist but none have valid coordinates and positive radius", () => {
    const snapshot = makeSnapshot([
      {
        id: "lab-broken",
        data: {
          name: "Lab Rusak",
          geotagId: "Z",
          geoPoint: { latitude: 120, longitude: 110 },
          radiusMeters: -5,
        },
      },
    ]);

    const result = parseGeotagSnapshot(snapshot);
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
  });
});
