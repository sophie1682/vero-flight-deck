
export interface RegionalForecastPeriod {
  number: number;
  name: string;
  startTime: string;
  endTime: string;
  isDaytime: boolean;
  temperature: number;
  temperatureUnit: string;
  probabilityOfPrecipitation: {
    value: number | null;
  };
  windSpeed: string;
  windDirection: string;
  shortForecast: string;
  detailedForecast: string;
  icon: string;
}

export interface RegionalOutlookResponse {
  updated: string;
  periods: RegionalForecastPeriod[];
}

export async function fetchRegionalOutlook(): Promise<RegionalOutlookResponse> {
  const response = await fetch("/api/regional-outlook");

  if (!response.ok) {
    throw new Error(`Regional outlook API error: ${response.status}`);
  }

  return response.json();
}
