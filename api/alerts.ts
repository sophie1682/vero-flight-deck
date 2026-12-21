import type { VercelRequest, VercelResponse } from "@vercel/node";

const BASE_URL = "https://aviationweather.gov/api/data";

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

  return response.json();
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

    res.setHeader(
      "Cache-Control",
      "s-maxage=60, stale-while-revalidate=30",
    );

    return res.status(200).json({
      sigmets,
      gairmets,
      cwas,
    });
  } catch (error) {
    console.error("VERO: Unable to load aviation alerts:", error);

    return res.status(500).json({
      error: "Unable to retrieve aviation alerts",
    });
  }
}
