
export interface TafCloud {
  cover: string;
  base: number | null;
  type?: string | null;
}

export interface TafForecastPeriod {
  timeFrom: number;
  timeTo: number;
  timeBec: number | null;
  fcstChange: string | null;
  probability: number | null;
  wdir: number | string | null;
  wspd: number | null;
  wgst: number | null;
  visib: number | string | null;
  wxString: string | null;
  clouds: TafCloud[];
}

export interface Taf {
  icaoId: string;
  issueTime: string;
  validTimeFrom: number;
  validTimeTo: number;
  rawTAF: string;
  fcsts: TafForecastPeriod[];
}

export async function fetchTaf(): Promise<Taf> {
  const response = await fetch("/api/taf");

  if (!response.ok) {
    throw new Error(`TAF API error: ${response.status}`);
  }

  const data: Taf[] = await response.json();

  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("No TAF available for KVRB");
  }

  return data[0];
}
