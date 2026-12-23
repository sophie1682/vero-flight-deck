
import type { VercelRequest, VercelResponse } from "@vercel/node";

const BASE_URL = "https://api.weather.gov";
const KVRB = "27.6556,-80.4179";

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
    const headers = {
      "User-Agent": "VEROFlightDeck/1.0 (aviation weather dashboard)",
      Accept: "application/geo+json",
    };

    // Find the NWS hourly forecast endpoint for KVRB.
    const pointResponse = await fetch(
      `${BASE_URL}/points/${KVRB}`,
      { headers },
    );

    if (!pointResponse.ok) {
      throw new Error(
        `NWS location API error: ${pointResponse.status}`,
      );
    }

    const pointData = await pointResponse.json();
    const hourlyUrl = pointData.properties?.forecastHourly;

    if (!hourlyUrl) {
      throw new Error("NWS hourly forecast URL unavailable");
    }

    // Retrieve the hourly regional weather forecast.
    const forecastResponse = await fetch(hourlyUrl, {
      headers,
    });

    if (!forecastResponse.ok) {
      throw new Error(
        `NWS forecast API error: ${forecastResponse.status}`,
      );
    }

    const forecastData = await forecastResponse.json();
    const periods = forecastData.properties?.periods;

    if (!Array.isArray(periods)) {
      throw new Error("Unexpected NWS forecast format");
    }

    res.setHeader(
      "Cache-Control",
      "s-maxage=1800, stale-while-revalidate=300",
    );

    return res.status(200).json({
      updated: new Date().toISOString(),
      periods: periods.slice(0, 24),
    });
  } catch (error) {
    console.error("VERO: Unable to load regional outlook:", error);

    return res.status(500).json({
      error: "Unable to retrieve regional forecast",
    });
  }
}
