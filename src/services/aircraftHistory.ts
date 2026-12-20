
export interface AircraftSighting {
  id: number
  hex: string
  callsign: string | null
  registration: string | null
  aircraft_type: string | null
  altitude_baro: number | null
  altitude_geom: number | null
  on_ground: boolean | null
  ground_speed: number | null
  track: number | null
  latitude: number | null
  longitude: number | null
  position_age: number | null
  collected_at: string
}

interface AircraftHistoryResponse {
  sightings: AircraftSighting[]
  count: number
}

export async function fetchAircraftHistory(): Promise<AircraftSighting[]> {
  const response = await fetch('/api/aircraft-history')

  if (!response.ok) {
    throw new Error(`Aircraft history API error: ${response.status}`)
  }

  const data: AircraftHistoryResponse = await response.json()

  return data.sightings ?? []
}
