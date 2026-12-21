import type { VercelRequest, VercelResponse } from "@vercel/node";

const BASE_URL = "https://aviationweather.gov/api/data";


const VERO_BOUNDS = {
  minLat: 23.5,
  maxLat: 31.8,
  minLon: -85.3,
  maxLon: -75.6,
};

type Position = [number, number];

function pointInBounds([lon, lat]: Position) {
  return (
    lon >= VERO_BOUNDS.minLon &&
    lon <= VERO_BOUNDS.maxLon &&
    lat >= VERO_BOUNDS.minLat &&
    lat <= VERO_BOUNDS.maxLat
  );
}


function segmentsIntersect(
  a: Position,
  b: Position,
  c: Position,
  d: Position,
) {
  const cross = (
    p: Position,
    q: Position,
    r: Position,
  ) =>
    (q[0] - p[0]) * (r[1] - p[1]) -
    (q[1] - p[1]) * (r[0] - p[0]);

  const onSegment = (
    p: Position,
    q: Position,
    r: Position,
  ) =>
    q[0] >= Math.min(p[0], r[0]) &&
    q[0] <= Math.max(p[0], r[0]) &&
    q[1] >= Math.min(p[1], r[1]) &&
    q[1] <= Math.max(p[1], r[1]);

  const o1 = cross(a, b, c);
  const o2 = cross(a, b, d);
  const o3 = cross(c, d, a);
  const o4 = cross(c, d, b);

  if (
    ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) &&
    ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))
  ) {
    return true;
  }

  if (o1 === 0 && onSegment(a, c, b)) return true;
  if (o2 === 0 && onSegment(a, d, b)) return true;
  if (o3 === 0 && onSegment(c, a, d)) return true;
  if (o4 === 0 && onSegment(c, b, d)) return true;

  return false;
}


function segmentIntersectsBounds(a: Position, b: Position) {
  if (pointInBounds(a) || pointInBounds(b)) return true;

  const corners: Position[] = [
    [VERO_BOUNDS.minLon, VERO_BOUNDS.minLat],
    [VERO_BOUNDS.maxLon, VERO_BOUNDS.minLat],
    [VERO_BOUNDS.maxLon, VERO_BOUNDS.maxLat],
    [VERO_BOUNDS.minLon, VERO_BOUNDS.maxLat],
  ];

  return corners.some((corner, index) =>
    segmentsIntersect(
      a,
      b,
      corner,
      corners[(index + 1) % corners.length],
    ),
  );
}

function isRelevantToVero(feature: {
  geometry?: {
    type?: string;
    coordinates?: unknown;
  };
}) {
  const geometry = feature.geometry;
  if (!geometry?.coordinates) return false;

  function getPositions(value: unknown): Position[] {
    if (
      Array.isArray(value) &&
      typeof value[0] === "number" &&
      typeof value[1] === "number"
    ) {
      return [[value[0], value[1]]];
    }

    if (!Array.isArray(value)) return [];

    return value.flatMap(getPositions);
  }

  const positions = getPositions(geometry.coordinates);

  if (positions.length === 0) return false;

  // Points and multipoints
  if (
    geometry.type === "Point" ||
    geometry.type === "MultiPoint"
  ) {
    return positions.some(pointInBounds);
  }

  // Lines and polygon boundaries
  function checkLines(value: unknown): boolean {
    if (!Array.isArray(value) || value.length === 0) {
      return false;
    }

    if (
      Array.isArray(value[0]) &&
      typeof value[0][0] === "number"
    ) {
      const line = value as Position[];

      return line.some(pointInBounds) ||
        line.some((point, index) =>
          index > 0 &&
          segmentIntersectsBounds(line[index - 1], point),
        );
    }

    return value.some(checkLines);
  }

  if (
    geometry.type === "LineString" ||
    geometry.type === "MultiLineString"
  ) {
    return checkLines(geometry.coordinates);
  }

  
// Polygon and multipolygon
if (
  geometry.type === "Polygon" ||
  geometry.type === "MultiPolygon"
) {
  const corners: Position[] = [
    [VERO_BOUNDS.minLon, VERO_BOUNDS.minLat],
    [VERO_BOUNDS.maxLon, VERO_BOUNDS.minLat],
    [VERO_BOUNDS.maxLon, VERO_BOUNDS.maxLat],
    [VERO_BOUNDS.minLon, VERO_BOUNDS.maxLat],
  ];

  function pointInRing(
    point: Position,
    ring: Position[],
  ) {
    let inside = false;

    for (
      let i = 0, j = ring.length - 1;
      i < ring.length;
      j = i++
    ) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];

      const intersects =
        yi > point[1] !== yj > point[1] &&
        point[0] <
          ((xj - xi) * (point[1] - yi)) /
            (yj - yi) +
            xi;

      if (intersects) inside = !inside;
    }

    return inside;
  }

  function polygonContainsPoint(
    polygon: Position[][],
    point: Position,
  ) {
    if (!polygon.length || !pointInRing(point, polygon[0])) {
      return false;
    }

    return !polygon.slice(1).some((hole) =>
      pointInRing(point, hole),
    );
  }

  const polygons =
    geometry.type === "Polygon"
      ? [geometry.coordinates as Position[][]]
      : geometry.coordinates as Position[][][];

  return (
    checkLines(geometry.coordinates) ||
    corners.some((corner) =>
      polygons.some((polygon) =>
        polygonContainsPoint(polygon, corner),
      ),
    )
  );
}

  return false;
}


async function fetchAlerts(endpoint: string) {
  const response = await fetch(
    `${BASE_URL}/${endpoint}?format=geojson`
  );

  if (response.status === 204) {
    return [];
  }

  if (!response.ok) {
    throw new Error(
      `${endpoint} API error: ${response.status}`,
    );
  }

  const data = await response.json();

  if (!Array.isArray(data.features)) {
   throw new Error(`${endpoint} returned an unexpected response format`);
  }

  return data.features;
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({
      error: "Method not allowed",
    });
  }

  try {
    const [domesticSigmets, internationalSigmets, gairmets, cwas] =
  await Promise.all([
    fetchAlerts("airsigmet"),
    fetchAlerts("isigmet"),
    fetchAlerts("gairmet"),
    fetchAlerts("cwa"),
  ]);

    const sigmets = [...domesticSigmets, ...internationalSigmets];
    const regionalSigmets = sigmets.filter(isRelevantToVero);
    const regionalGairmets = gairmets.filter(isRelevantToVero);
    const regionalCwas = cwas.filter(isRelevantToVero);

    res.setHeader(
      "Cache-Control",
      "s-maxage=60, stale-while-revalidate=30",
    );

    return res.status(200).json({
     sigmets: regionalSigmets,
     gairmets: regionalGairmets,
     cwas: regionalCwas,
    });
  } catch (error) {
    console.error("VERO: Unable to load aviation alerts:", error);

    return res.status(500).json({
      error: "Unable to retrieve aviation alerts",
    });
  }
}
