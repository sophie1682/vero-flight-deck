
export interface AviationAlerts {
  sigmets: unknown[];
  gairmets: unknown[];
  cwas: unknown[];
}

export async function fetchAviationAlerts(): Promise<AviationAlerts> {
  const response = await fetch("/api/alerts");

  if (!response.ok) {
    throw new Error(`Aviation alerts API error: ${response.status}`);
  }

  return response.json();
}
