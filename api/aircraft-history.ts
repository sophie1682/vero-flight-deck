
import type { VercelRequest, VercelResponse } from '@vercel/node'

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const supabaseUrl = process.env.SUPABASE_URL
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY

  if (!supabaseUrl || !supabaseSecretKey) {
    return res.status(500).json({
      error: 'Supabase environment variables are missing',
    })
  }

  try {
    // Retrieve observations from the last 24 hours.
    const since = new Date(
      Date.now() - 24 * 60 * 60 * 1000,
    ).toISOString()

    const url = new URL(
      '/rest/v1/aircraft_sightings',
      supabaseUrl,
    )

    url.searchParams.set('select', '*')
    url.searchParams.set('collected_at', `gte.${since}`)
    url.searchParams.set('order', 'collected_at.desc')
    url.searchParams.set('limit', '5000')

    const response = await fetch(url, {
      headers: {
        apikey: supabaseSecretKey,
        Authorization: `Bearer ${supabaseSecretKey}`,
      },
    })

    if (!response.ok) {
      const errorDetails = await response.text()

      console.error('Supabase history error:', errorDetails)

      return res.status(500).json({
        error: 'Unable to retrieve aircraft history',
      })
    }

    const sightings = await response.json()

    return res.status(200).json({
      sightings,
      count: sightings.length,
    })
  } catch (error) {
    console.error('Aircraft history API error:', error)

    return res.status(500).json({
      error: 'Unable to retrieve aircraft history',
    })
  }
}
