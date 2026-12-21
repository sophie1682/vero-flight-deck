import type { VercelRequest, VercelResponse } from "@vercel/node";

const BASE_URL = "https://aviationweather.gov/api/data";

const VERO_BOUNDS = {
  minLat: 23.5,
  maxLat: 31.8,
  minLon: -85.3,
  maxLon: -75.6,
};

function isRelevantToVero(feature: {
  geometry?: { coordinates?: unknown };
}) {
  function getPositions(value: unknown): [number, number][] {
    if (!Array.isArray(value)) return [];

    if (
      typeof value[0] === "number" &&
      typeof value[1] === "number"
    ) {
      return [[value[0], value[1]]];
    }

    return value.flatMap(getPositions);
  }

  const positions = getPositions(feature.geometry?.coordinates);

  if (positions.length === 0) return false;

  const longitudes = positions.map(([lon]) => lon);
  const latitudes = positions.map(([, lat]) => lat);

  const minLon = Math.min(...longitudes);
  const maxLon = Math.max(...longitudes);
  const minLat = Math.min(...latitudes);
  const maxLat = Math.max(...latitudes);

  return (
    maxLon >= VERO_BOUNDS.minLon &&
    minLon <= VERO_BOUNDS.maxLon &&
    maxLat >= VERO_BOUNDS.minLat &&
    minLat <= VERO_BOUNDS.maxLat
  );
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
