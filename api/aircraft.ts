
import type { VercelRequest, VercelResponse } from '@vercel/node'

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const response = await fetch(
      'https://api.adsb.lol/v2/point/27.6556/-80.4179/25',
    )

    if (!response.ok) {
      return res.status(response.status).json({
        error: 'Aircraft data provider returned an error',
        status: response.status,
      })
    }

    const data = await response.json()

    res.setHeader(
      'Cache-Control',
      's-maxage=15, stale-while-revalidate=15',
    )

    return res.status(200).json(data)
  } catch (error) {
    console.error('Aircraft API error:', error)

    return res.status(500).json({
      error: 'Unable to retrieve aircraft data',
    })
  }
}
