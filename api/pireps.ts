
import type { VercelRequest, VercelResponse } from "@vercel/node";

const BASE_URL = "https://aviationweather.gov/api/data";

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
    const response = await fetch(
      `${BASE_URL}/pirep?id=KVRB&distance=150&age=6&format=json`,
    );

    if (response.status === 204) {
      return res.status(200).json({ pireps: [] });
    }

    if (!response.ok) {
      throw new Error(`PIREP API error: ${response.status}`);
    }

    const data = await response.json();

    if (!Array.isArray(data)) {
      throw new Error("PIREP API returned an unexpected response format");
    }

    const pireps = data.filter(
      (report) =>
        typeof report.lat === "number" &&
        typeof report.lon === "number",
    );

    res.setHeader(
      "Cache-Control",
      "s-maxage=60, stale-while-revalidate=30",
    );

    return res.status(200).json({ pireps });
  } catch (error) {
    console.error("VERO: Unable to load PIREPs:", error);

    return res.status(500).json({
      error: "Unable to retrieve PIREPs",
    });
  }
}
