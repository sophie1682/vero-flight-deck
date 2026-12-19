
import type { VercelRequest, VercelResponse } from "@vercel/node";

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const response = await fetch(
      "https://aviationweather.gov/api/data/metar?ids=KVRB&format=json",
    );

    if (!response.ok) {
      return res.status(response.status).json({
        error: "Weather data provider returned an error",
        status: response.status,
      });
    }

    const data = await response.json();

    res.setHeader(
      "Cache-Control",
      "s-maxage=300, stale-while-revalidate=60",
    );

    return res.status(200).json(data);
  } catch (error) {
    console.error("METAR API error:", error);

    return res.status(500).json({
      error: "Unable to retrieve METAR data",
    });
  }
}
