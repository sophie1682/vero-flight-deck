
export interface Pirep {
  receiptTime: string;
  obsTime: number;
  acType: string;
  lat: number;
  lon: number;
  fltLvl: number | null;
  fltLvlType: string;
  temp: number | null;

  icgBas1: number | null;
  icgTop1: number | null;
  icgInt1: string;
  icgType1: string;

  tbBas1: number | null;
  tbTop1: number | null;
  tbInt1: string;
  tbType1: string;
  tbFreq1: string;

  pirepType: string;
  rawOb: string;
}

export interface PirepsResponse {
  pireps: Pirep[];
}

export async function fetchPireps(): Promise<PirepsResponse> {
  const response = await fetch("/api/pireps");

  if (!response.ok) {
    throw new Error(`PIREP API error: ${response.status}`);
  }

  return response.json();
}
