
export interface AviationAlertProperties {
  // SIGMET fields
  icaoId?: string;
  airSigmetType?: string;
  alphaChar?: string;
  seriesId?: string;
  validTimeFrom?: string;
  validTimeTo?: string;
  severity?: number | string;
  altitudeHi1?: number | null;
  altitudeHi2?: number | null;
  altitudeLow1?: number | null;
  altitudeLow2?: number | null;
  movementDir?: number | null;
  movementSpd?: number | null;
  rawAirSigmet?: string;

  // G-AIRMET and CWA fields
  product?: string;
  hazard?: string;
  tag?: string;
  issueTime?: string;
  validTime?: string;
  receiptTime?: string;
  forecast?: number;
  top?: string;
  base?: string;
  dueTo?: string;
  level?: string;

  [key: string]: unknown;
}

export interface AviationAlert {
  type: "Feature";
  properties: AviationAlertProperties;
  geometry?: {
    type: string;
    coordinates: unknown;
  };
}

export interface AviationAlerts {
  sigmets: AviationAlert[];
  gairmets: AviationAlert[];
  cwas: AviationAlert[];
}

export async function fetchAviationAlerts(): Promise<AviationAlerts> {
  const response = await fetch("/api/alerts");

  if (!response.ok) {
    throw new Error(`Aviation alerts API error: ${response.status}`);
  }

  return response.json();
}
