
export interface Metar {
  icaoId: string;
  receiptTime: string;
  obsTime: number;
  reportTime: string;
  temp: number | null;
  dewp: number | null;
  wdir: number | string | null;
  wspd: number | null;
  wgst?: number | null;
  visib: number | string | null;
  altim: number | null;
  slp?: number | null;
  metarType: string;
  rawOb: string;
  cover?: string | null;
  clouds?: {
    cover?: string;
    base?: number | null;
  }[];
  fltCat?: string | null;
}

export async function fetchMetar(): Promise<Metar> {
  const response = await fetch("/api/metar");

  if (!response.ok) {
    throw new Error(`METAR API error: ${response.status}`);
  }

  const data: Metar[] = await response.json();

  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("No METAR available for KVRB");
  }

  return data[0];
}
