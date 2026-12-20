
import type { VercelRequest, VercelResponse } from "@vercel/node";

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const hex = req.query.hex;

  if (typeof hex !== "string" || !/^[0-9a-fA-F]{6}$/.test(hex)) {
    return res.status(400).json({ error: "Invalid aircraft HEX code" });
  }

  try {
    const response = await fetch(
      `https://hexdb.io/api/v2/aircraft/${hex}`,
    );

    if (response.status === 404) {
    return res.status(200).json({
        hex,
        registration: null,
        manufacturer: null,
        type: null,
        icao_type_code: null,
        registered_owner: null,
        images: null,
    });
}

    if (!response.ok) {
      return res.status(response.status).json({
        error: "Aircraft lookup failed",
      });
    }

    const data = await response.json();

    res.setHeader(
      "Cache-Control",
      "s-maxage=86400, stale-while-revalidate=3600",
    );

    return res.status(200).json({
        hex: data.hex ?? hex,
        registration: data.registration ?? null,
        manufacturer: data.manufacturer ?? null,
        type: data.type ?? null,
        icao_type_code: data.icao_type_code ?? null,
        registered_owner: data.registered_owner ?? null,
        operator_flag_code: data.operator_flag_code ?? null,
        images: data.images ?? null,
    });
  } catch (error) {
    console.error("Aircraft photo API error:", error);

    return res.status(500).json({
      error: "Unable to retrieve aircraft photo",
    });
  }
}
