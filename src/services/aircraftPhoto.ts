
export interface AircraftPhoto {
  full?: string | null;
  thumbnail?: string | null;
  photographer?: string | null;
  link?: string | null;
}

export interface AircraftPhotoResponse {
  hex: string;
  registration: string | null;
  manufacturer: string | null;
  type: string | null;
  icao_type_code: string | null;
  registered_owner: string | null;
  operator_flag_code?: string | null;
  images: AircraftPhoto | null;
}

export async function fetchAircraftPhoto(
  hex: string,
): Promise<AircraftPhotoResponse> {
  const response = await fetch(
    `/api/aircraft-photo?hex=${encodeURIComponent(hex)}`,
  );

  if (!response.ok) {
    throw new Error(`Aircraft photo API error: ${response.status}`);
  }

  return response.json();
}
