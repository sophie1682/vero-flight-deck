import type { VercelRequest, VercelResponse } from '@vercel/node'

interface Aircraft {
  hex?: string
  flight?: string | null
  r?: string | null
  t?: string | null
  alt_baro?: number | 'ground' | null
  alt_geom?: number | null
  gs?: number | null
  track?: number | null
  lat?: number | null
  lon?: number | null
  seen_pos?: number | null
}

interface AircraftResponse {
  ac?: Aircraft[]
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const supabaseUrl = process.env.SUPABASE_URL
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY
  const cronSecret = process.env.CRON_SECRET

  if (!supabaseUrl || !supabaseSecretKey || !cronSecret) {
    return res.status(500).json({
      error: 'Required environment variables are missing',
    })
  }

  if (req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    const aircraftResponse = await fetch(
      'https://api.adsb.lol/v2/point/27.6556/-80.4179/25',
    )

    if (!aircraftResponse.ok) {
      return res.status(502).json({
        error: 'Aircraft data provider returned an error',
        status: aircraftResponse.status,
      })
    }

    const data = (await aircraftResponse.json()) as AircraftResponse

    const sightings = (data.ac ?? [])
      .filter(
        (plane) =>
          typeof plane.hex === 'string' &&
          /^[0-9A-Fa-f]{6}$/.test(plane.hex) &&
          typeof plane.lat === 'number' &&
          typeof plane.lon === 'number',
      )
      .map((plane) => ({
        hex: plane.hex!.toUpperCase(),
        callsign: plane.flight?.trim() || null,
        registration: plane.r || null,
        aircraft_type: plane.t || null,
        altitude_baro:
          typeof plane.alt_baro === 'number' ? plane.alt_baro : null,
        altitude_geom:
          typeof plane.alt_geom === 'number' ? plane.alt_geom : null,
        on_ground:
          plane.alt_baro === 'ground'
            ? true
            : typeof plane.alt_baro === 'number'
              ? false
              : null,
        ground_speed: plane.gs ?? null,
        track: plane.track ?? null,
        latitude: plane.lat,
        longitude: plane.lon,
        position_age: plane.seen_pos ?? null,
      }))

    if (sightings.length === 0) {
      return res.status(200).json({
        success: true,
        inserted: 0,
        message: 'No aircraft with valid position data were detected',
      })
    }

    const supabaseResponse = await fetch(
      `${supabaseUrl.replace(/\/$/, '')}/rest/v1/aircraft_sightings`,
      {
        method: 'POST',
        headers: {
          apikey: supabaseSecretKey,
          Authorization: `Bearer ${supabaseSecretKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(sightings),
      },
    )

    if (!supabaseResponse.ok) {
      console.error(
        'Supabase insert error:',
        supabaseResponse.status,
        await supabaseResponse.text(),
      )

      return res.status(500).json({
        error: 'Unable to save aircraft sightings',
      })
    }

    return res.status(200).json({
      success: true,
      inserted: sightings.length,
      collectedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Aircraft collection error:', error)

    return res.status(500).json({
      error: 'Unable to collect aircraft sightings',
    })
  }
}