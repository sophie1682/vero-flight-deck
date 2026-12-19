export interface Aircraft {
  hex: string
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
  baro_rate?: number | null
}

interface AircraftResponse {
  ac?: Aircraft[]
  total?: number
  now?: number
  msg?: string
}

export async function fetchAircraft(): Promise<Aircraft[]> {
  const response = await fetch('/api/aircraft')

  if (!response.ok) {
    throw new Error(`Aircraft API error: ${response.status}`)
  }

  const data: AircraftResponse = await response.json()

  return data.ac ?? []
}
