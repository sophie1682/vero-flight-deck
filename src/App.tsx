import { useState, useEffect } from "react";
import {
  Plane,
  LayoutDashboard,
  Radar,
  CloudSun,
  CalendarDays,
  Compass,
  Settings,
  Bell,
  MapPin,
  Clock3,
  Radio,
  Wind,
  Eye,
  Thermometer,
  Gauge,
  Navigation,
  CloudLightning,
} from "lucide-react";
import AirspaceMap from "./components/AirspaceMap";
import { fetchMetar, type Metar } from "./services/weather";
import { fetchTaf, type Taf, type TafCloud } from "./services/taf";
import { fetchAircraft, type Aircraft } from "./services/aircraft";
import {
  fetchAircraftHistory,
  type AircraftSighting,
} from "./services/aircraftHistory";
import {
  fetchAircraftPhoto,
  type AircraftPhotoResponse,
} from "./services/aircraftPhoto";
import { findNoteworthyAircraft } from "./services/noteworthyAircraft";
import { fetchAviationAlerts, type AviationAlerts } from "./services/alerts";
import { fetchPireps, type Pirep } from "./services/pireps";
import {
  fetchRegionalOutlook,
  type RegionalOutlookResponse,
} from "./services/regionalOutlook";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Airspace", icon: Radar },
  { label: "Weather", icon: CloudSun },
  { label: "Forecast", icon: CalendarDays },
  { label: "Pilot Corner", icon: Compass },
];

function PageHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-7">
      <p className="text-xs tracking-[0.17em] text-[#69c8ed] uppercase">
        {eyebrow}
      </p>
      <h1 className="text-2xl font-semibold mt-2">{title}</h1>
      <p className="text-sm text-slate-500 mt-1">{description}</p>
    </div>
  );
}

function formatTafTime(timestamp: number): string {
  return (
    new Date(timestamp * 1000).toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "UTC",
    }) + " UTC"
  );
}

function formatCloudCover(cover: string): string {
  const descriptions: Record<string, string> = {
    FEW: "Few clouds",
    SCT: "Scattered clouds",
    BKN: "Broken clouds",
    OVC: "Overcast",
    CLR: "Clear",
    SKC: "Clear sky",
    NSC: "No significant clouds",
    NCD: "No clouds detected",
  };

  return descriptions[cover] || cover;
}

function formatWeatherCondition(condition: string): string {
  const descriptions: Record<string, string> = {
    VCSH: "Showers in the vicinity",
    SHRA: "Rain showers",
    TSRA: "Thunderstorms with rain",
    TSRASN: "Thunderstorms with rain and snow",
    RA: "Rain",
    "-RA": "Light rain",
    "+RA": "Heavy rain",
    SHSN: "Snow showers",
    SN: "Snow",
    "-SN": "Light snow",
    "+SN": "Heavy snow",
    BR: "Mist",
    FG: "Fog",
    HZ: "Haze",
    FU: "Smoke",
    DZ: "Drizzle",
    "-DZ": "Light drizzle",
    "+DZ": "Heavy drizzle",
    SQ: "Squalls",
    GR: "Hail",
    GS: "Small hail",
  };

  return descriptions[condition] || condition;
}

function getCeiling(clouds: TafCloud[]): number | null {
  const ceilingLayers = clouds.filter(
    (cloud) => ["BKN", "OVC", "VV"].includes(cloud.cover) && cloud.base != null,
  );

  if (ceilingLayers.length === 0) {
    return null;
  }

  return Math.min(...ceilingLayers.map((cloud) => cloud.base!));
}

function getFlightCategory(
  visibility: number | string | null,
  ceiling: number | null,
): string | null {
  if (visibility == null) {
    return null;
  }

  const visibilityValue =
    typeof visibility === "number" ? visibility : Number.parseFloat(visibility);

  if (!Number.isFinite(visibilityValue)) {
    return null;
  }

  let category = "VFR";

  // Check visibility
  if (visibilityValue < 1) {
    category = "LIFR";
  } else if (visibilityValue < 3) {
    category = "IFR";
  } else if (visibilityValue <= 5) {
    category = "MVFR";
  }

  // Check ceiling and use the more restrictive category
  if (ceiling != null) {
    let ceilingCategory = "VFR";

    if (ceiling < 500) {
      ceilingCategory = "LIFR";
    } else if (ceiling < 1000) {
      ceilingCategory = "IFR";
    } else if (ceiling <= 3000) {
      ceilingCategory = "MVFR";
    }

    const severity: Record<string, number> = {
      VFR: 0,
      MVFR: 1,
      IFR: 2,
      LIFR: 3,
    };

    if (severity[ceilingCategory] > severity[category]) {
      category = ceilingCategory;
    }
  }

  return category;
}

function calculateDensityAltitude(
  temperature: number,
  altimeter: number,
  fieldElevation: number,
) {
  const pressureAltitude = fieldElevation + (29.92 - altimeter) * 1000;

  const isaTemperature = 15 - 2 * (pressureAltitude / 1000);

  const densityAltitude =
    pressureAltitude + 120 * (temperature - isaTemperature);

  return {
    pressureAltitude: Math.round(pressureAltitude),
    densityAltitude: Math.round(densityAltitude),
  };
}

function calculateWindComponents(
  windDirection: number,
  windSpeed: number,
  runwayHeading: number,
) {
  const angle = ((windDirection - runwayHeading + 540) % 360) - 180;

  const angleRadians = (angle * Math.PI) / 180;

  const headwind = windSpeed * Math.cos(angleRadians);
  const crosswind = windSpeed * Math.sin(angleRadians);

  return {
    headwind: Math.round(headwind * 10) / 10,
    crosswind: Math.round(Math.abs(crosswind) * 10) / 10,
    crosswindFrom: crosswind > 0 ? "right" : "left",
  };
}

function App() {
  const [activePage, setActivePage] = useState(
    () => localStorage.getItem("vero-active-page") || "Overview",
  );

  const [metar, setMetar] = useState<Metar | null>(null);
  const [metarLoading, setMetarLoading] = useState(true);
  const [metarError, setMetarError] = useState<string | null>(null);

  const [taf, setTaf] = useState<Taf | null>(null);
  const [tafLoading, setTafLoading] = useState(true);
  const [tafError, setTafError] = useState<string | null>(null);

  const [aviationAlerts, setAviationAlerts] = useState<AviationAlerts | null>(
    null,
  );
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  const [pireps, setPireps] = useState<Pirep[]>([]);
  const [pirepsLoading, setPirepsLoading] = useState(true);
  const [pirepsError, setPirepsError] = useState<string | null>(null);

  const [regionalOutlook, setRegionalOutlook] =
    useState<RegionalOutlookResponse | null>(null);
  const [regionalOutlookLoading, setRegionalOutlookLoading] = useState(true);
  const [regionalOutlookError, setRegionalOutlookError] = useState<
    string | null
  >(null);

  const [aircraftList, setAircraftList] = useState<Aircraft[]>([]);
  const [aircraftLoading, setAircraftLoading] = useState(true);
  const [aircraftError, setAircraftError] = useState<string | null>(null);
  const [aircraftSightings, setAircraftSightings] = useState<
    AircraftSighting[]
  >([]);
  const [aircraftIdentifications, setAircraftIdentifications] = useState<
    Record<string, AircraftPhotoResponse>
  >({});
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const featuredAircraft = aircraftSightings
    .map((sighting) => {
      const identification = aircraftIdentifications[sighting.hex];

      if (!identification) {
        return null;
      }

      const noteworthy = findNoteworthyAircraft(
        identification.registration,
        identification.manufacturer,
        identification.type,
      );

      return noteworthy ? { sighting, identification, noteworthy } : null;
    })
    .find((match) => match !== null);

  const [densityTemperature, setDensityTemperature] = useState<string | null>(
    null,
  );

  const [densityAltimeter, setDensityAltimeter] = useState<string | null>(null);

  const [windDirection, setWindDirection] = useState<string | null>(null);
  const [windSpeed, setWindSpeed] = useState<string | null>(null);
  const [runwayHeading, setRunwayHeading] = useState("111");

  const currentTemperature =
    densityTemperature !== null ? Number(densityTemperature) : metar?.temp;

  const currentAltimeter =
    densityAltimeter !== null
      ? Number(densityAltimeter)
      : metar?.altim != null
        ? metar.altim / 33.8639
        : null;

  const densityResult =
    currentTemperature != null &&
    currentAltimeter != null &&
    Number.isFinite(currentTemperature) &&
    Number.isFinite(currentAltimeter)
      ? calculateDensityAltitude(currentTemperature, currentAltimeter, 24)
      : null;

  const currentWindDirection =
    windDirection !== null
      ? Number(windDirection)
      : typeof metar?.wdir === "number"
        ? metar.wdir
        : null;

  const currentWindSpeed =
    windSpeed !== null ? Number(windSpeed) : (metar?.wspd ?? null);

  const windResult =
    currentWindDirection != null &&
    currentWindSpeed != null &&
    Number.isFinite(currentWindDirection) &&
    Number.isFinite(currentWindSpeed) &&
    currentWindDirection >= 0 &&
    currentWindDirection <= 360 &&
    currentWindSpeed >= 0
      ? calculateWindComponents(
          currentWindDirection,
          currentWindSpeed,
          Number(runwayHeading),
        )
      : null;

  useEffect(() => {
    localStorage.setItem("vero-active-page", activePage);
  }, [activePage]);

  useEffect(() => {
    let ignore = false;

    async function loadMetar() {
      try {
        const data = await fetchMetar();

        if (!ignore) {
          setMetar(data);
          setMetarError(null);
        }
      } catch (error) {
        console.error("VERO: Unable to load METAR:", error);

        if (!ignore) {
          setMetarError("Unable to load METAR data");
        }
      } finally {
        if (!ignore) {
          setMetarLoading(false);
        }
      }
    }

    loadMetar();

    const interval = window.setInterval(loadMetar, 5 * 60 * 1000);

    return () => {
      ignore = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadAircraft() {
      try {
        const data = await fetchAircraft();

        if (!ignore) {
          setAircraftList(data);
          setAircraftError(null);
        }
      } catch (error) {
        console.error("VERO: Unable to load aircraft:", error);

        if (!ignore) {
          setAircraftError("Unable to load aircraft data");
        }
      } finally {
        if (!ignore) {
          setAircraftLoading(false);
        }
      }
    }

    loadAircraft();

    const interval = window.setInterval(loadAircraft, 5 * 60 * 1000);

    return () => {
      ignore = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadAircraftHistory() {
      try {
        const data = await fetchAircraftHistory();

        if (!ignore) {
          setAircraftSightings(data);
          setHistoryError(null);
        }
      } catch (error) {
        console.error("VERO: Unable to load aircraft history:", error);

        if (!ignore) {
          setHistoryError("Unable to load aircraft history");
        }
      } finally {
        if (!ignore) {
          setHistoryLoading(false);
        }
      }
    }

    loadAircraftHistory();

    const interval = window.setInterval(loadAircraftHistory, 10 * 60 * 1000);

    return () => {
      ignore = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadAircraftIdentifications() {
      const uniqueHexCodes = [
        ...new Set(aircraftSightings.map((sighting) => sighting.hex)),
      ];

      for (const hex of uniqueHexCodes) {
        if (aircraftIdentifications[hex]) {
          continue;
        }

        try {
          const identification = await fetchAircraftPhoto(hex);

          if (ignore) return;

          setAircraftIdentifications((previous) => ({
            ...previous,
            [hex]: identification,
          }));
        } catch (error) {
          console.error(`VERO: Unable to identify aircraft ${hex}:`, error);

          if (ignore) return;

          setAircraftIdentifications((previous) => ({
            ...previous,
            [hex]: {
              hex,
              registration: null,
              manufacturer: null,
              type: null,
              icao_type_code: null,
              registered_owner: null,
              images: null,
            },
          }));
        }
      }
    }

    if (aircraftSightings.length > 0) {
      loadAircraftIdentifications();
    }

    return () => {
      ignore = true;
    };
  }, [aircraftSightings, aircraftIdentifications]);

  useEffect(() => {
    let ignore = false;

    async function loadTaf() {
      try {
        const data = await fetchTaf();

        if (!ignore) {
          setTaf(data);
          setTafError(null);
        }
      } catch (error) {
        console.error("VERO: Unable to load TAF:", error);

        if (!ignore) {
          setTafError("Unable to load TAF data");
        }
      } finally {
        if (!ignore) {
          setTafLoading(false);
        }
      }
    }

    loadTaf();

    const interval = window.setInterval(loadTaf, 5 * 60 * 1000);

    return () => {
      ignore = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadAviationAlerts() {
      try {
        const data = await fetchAviationAlerts();

        if (!ignore) {
          setAviationAlerts(data);
          setAlertsError(null);
        }
      } catch (error) {
        console.error("VERO: Unable to load aviation alerts:", error);

        if (!ignore) {
          setAlertsError("Unable to load aviation alerts");
        }
      } finally {
        if (!ignore) {
          setAlertsLoading(false);
        }
      }
    }

    loadAviationAlerts();

    const interval = window.setInterval(loadAviationAlerts, 5 * 60 * 1000);

    return () => {
      ignore = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadPireps() {
      try {
        const data = await fetchPireps();

        if (!ignore) {
          setPireps(data.pireps);
          setPirepsError(null);
        }
      } catch (error) {
        console.error("VERO: Unable to load PIREPs:", error);

        if (!ignore) {
          setPirepsError("Unable to load pilot reports");
        }
      } finally {
        if (!ignore) {
          setPirepsLoading(false);
        }
      }
    }

    loadPireps();

    const interval = window.setInterval(loadPireps, 5 * 60 * 1000);

    return () => {
      ignore = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadRegionalOutlook() {
      try {
        const data = await fetchRegionalOutlook();

        if (!ignore) {
          setRegionalOutlook(data);
          setRegionalOutlookError(null);
        }
      } catch (error) {
        console.error("VERO: Unable to load regional outlook:", error);

        if (!ignore) {
          setRegionalOutlookError("Unable to load regional outlook");
        }
      } finally {
        if (!ignore) {
          setRegionalOutlookLoading(false);
        }
      }
    }

    loadRegionalOutlook();

    const interval = window.setInterval(loadRegionalOutlook, 30 * 60 * 1000);

    return () => {
      ignore = true;
      window.clearInterval(interval);
    };
  }, []);

  function renderPage() {
    switch (activePage) {
      case "Airspace":
        return (
          <>
            <PageHeading
              eyebrow="Live flight tracking"
              title="Airspace"
              description="Aircraft activity around Vero Beach Regional Airport · KVRB"
            />
            <section className="rounded-2xl border border-white/[0.08] bg-[#0d1928] p-3 sm:p-4">
              <div className="flex items-center justify-between gap-3 px-2 pb-4">
                <div>
                  <h2 className="text-sm font-semibold">Live airspace</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Nearby traffic within 25 NM of KVRB
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-400 shrink-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Aircraft feed
                </div>
              </div>
              <AirspaceMap aircraftList={aircraftList} />
            </section>
          </>
        );

      case "Weather":
        return (
          <>
            <PageHeading
              eyebrow="Airport weather"
              title="Weather"
              description="Current and observed weather conditions for Vero Beach Regional · KVRB"
            />

            <section className="rounded-2xl border border-white/[0.08] bg-[#0d1928] p-5 sm:p-6 mb-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold">Current conditions</h2>
                  <p className="text-xs text-slate-500 mt-1">KVRB · METAR</p>
                </div>
                <CloudSun size={22} className="text-[#69c8ed]" />
              </div>

              {metarLoading && !metar ? (
                <div className="mt-8 text-sm text-slate-400">
                  Loading weather data...
                </div>
              ) : metarError && !metar ? (
                <div className="mt-8 text-sm text-red-400">{metarError}</div>
              ) : metar ? (
                <>
                  <div className="mt-8">
                    <div className="text-5xl font-light text-slate-200">
                      {metar.temp != null ? `${Math.round(metar.temp)}°C` : "—"}
                    </div>

                    <p className="text-sm text-slate-500 mt-2">
                      {metar.cover === "CLR"
                        ? "Clear skies"
                        : metar.cover || "Conditions unavailable"}
                    </p>

                    <span className="inline-flex mt-4 rounded-md bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-400">
                      {metar.fltCat || "Category unavailable"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-8">
                    {[
                      {
                        label: "WIND",
                        icon: Wind,
                        value:
                          metar.wdir != null && metar.wspd != null
                            ? `${metar.wdir}° / ${metar.wspd} kt`
                            : metar.wspd != null
                              ? `${metar.wspd} kt`
                              : "—",
                        detail: "Direction / speed",
                      },
                      {
                        label: "VISIBILITY",
                        icon: Eye,
                        value: metar.visib != null ? `${metar.visib} SM` : "—",
                        detail: "Statute miles",
                      },
                      {
                        label: "DEWPOINT",
                        icon: Thermometer,
                        value:
                          metar.dewp != null
                            ? `${Math.round(metar.dewp)}°C`
                            : "—",
                        detail: "Dewpoint temperature",
                      },
                      {
                        label: "ALTIMETER",
                        icon: Gauge,
                        value:
                          metar.altim != null
                            ? `${(metar.altim / 33.8639).toFixed(2)}`
                            : "—",
                        detail: "inHg",
                      },
                    ].map((item) => {
                      const Icon = item.icon;

                      return (
                        <div
                          key={item.label}
                          className="rounded-xl bg-[#111f30] border border-white/[0.05] p-4"
                        >
                          <div className="flex items-center justify-between text-[10px] tracking-wider text-slate-500">
                            {item.label}
                            <Icon size={15} className="text-[#69c8ed]" />
                          </div>
                          <div className="text-2xl mt-4 text-slate-300">
                            {item.value}
                          </div>
                          <div className="text-[10px] mt-1 text-slate-600">
                            {item.detail}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-5 pt-4 border-t border-white/[0.07] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                    <span className="text-slate-500">Flight category</span>
                    <span className="text-emerald-400 font-medium">
                      {metar.fltCat || "Not available"}
                    </span>
                  </div>

                  <div className="mt-3 text-[10px] text-slate-500">
                    Observed:{" "}
                    {new Date(metar.obsTime * 1000).toLocaleString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "UTC",
                      hour12: false,
                    })}{" "}
                    UTC
                  </div>
                </>
              ) : null}
            </section>

            <div className="grid grid-cols-1 gap-5">
              <section className="rounded-2xl border border-white/[0.08] bg-[#0d1928] p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Radio size={18} className="text-[#69c8ed]" />
                  <h2 className="text-sm font-semibold">Raw METAR</h2>
                </div>

                <p className="text-xs text-slate-300 font-mono leading-relaxed break-words">
                  {metar?.rawOb || "Waiting for METAR data..."}
                </p>
              </section>

              <div className="rounded-xl border border-white/10 bg-[#0d1d2c] p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Terminal Aerodrome Forecast
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      KVRB · Vero Beach Regional Airport
                    </p>
                  </div>

                  <span className="text-xs text-cyan-400 font-medium">TAF</span>
                </div>

                {tafLoading ? (
                  <p className="text-sm text-slate-400">Loading TAF...</p>
                ) : tafError ? (
                  <p className="text-sm text-red-400">{tafError}</p>
                ) : taf ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
                      <div className="rounded-lg bg-[#142538] p-3">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500">
                          Issued
                        </p>
                        <p className="text-sm text-slate-200 mt-1">
                          {formatTafTime(Date.parse(taf.issueTime) / 1000)}
                        </p>
                      </div>

                      <div className="rounded-lg bg-[#142538] p-3">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500">
                          Valid period
                        </p>
                        <p className="text-sm text-slate-200 mt-1">
                          {formatTafTime(taf.validTimeFrom)} –{" "}
                          {formatTafTime(taf.validTimeTo)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {taf.fcsts.map((period, index) => {
                        return (
                          <div
                            key={`${period.timeFrom}-${index}`}
                            className={`rounded-lg border p-4 ${
                              Date.now() / 1000 >= period.timeFrom &&
                              Date.now() / 1000 < period.timeTo
                                ? "border-cyan-400/40 bg-cyan-400/5"
                                : "border-white/5 bg-[#142538]"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                              <span className="text-xs font-semibold text-cyan-400">
                                {period.fcstChange === "FM"
                                  ? "From"
                                  : period.fcstChange === "TEMPO"
                                    ? "Temporary"
                                    : period.fcstChange === "BECMG"
                                      ? "Becoming"
                                      : period.fcstChange === "PROB"
                                        ? "Probability"
                                        : "Initial forecast"}
                              </span>

                              <span className="text-xs text-slate-400">
                                {formatTafTime(period.timeFrom)} –{" "}
                                {formatTafTime(period.timeTo)}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                              <div>
                                <p className="text-[10px] text-slate-500 uppercase">
                                  Wind
                                </p>
                                <p className="text-sm text-slate-200 mt-1">
                                  {period.wdir === "VRB"
                                    ? "Variable"
                                    : period.wdir != null
                                      ? `${period.wdir}°`
                                      : "—"}{" "}
                                  / {period.wspd ?? "—"} kt
                                  {period.wgst != null && (
                                    <span className="text-amber-400">
                                      {" "}
                                      G {period.wgst} kt
                                    </span>
                                  )}
                                </p>
                              </div>

                              <div>
                                <p className="text-[10px] text-slate-500 uppercase">
                                  Visibility
                                </p>
                                <p className="text-sm text-slate-200 mt-1">
                                  {period.visib ?? "—"} SM
                                </p>
                              </div>

                              <div>
                                <p className="text-[10px] text-slate-500 uppercase">
                                  Weather
                                </p>
                                <p className="text-sm text-slate-200 mt-1">
                                  {period.wxString
                                    ? `${formatWeatherCondition(period.wxString)} (${period.wxString})`
                                    : "No significant weather"}
                                </p>
                              </div>

                              <div>
                                <p className="text-[10px] text-slate-500 uppercase">
                                  Cloud layers
                                </p>
                                <p className="text-sm text-slate-200 mt-1">
                                  {period.clouds.length > 0
                                    ? period.clouds
                                        .map(
                                          (cloud) =>
                                            `${formatCloudCover(cloud.cover)}${
                                              cloud.base != null
                                                ? ` · ${cloud.base.toLocaleString()} ft`
                                                : ""
                                            }`,
                                        )
                                        .join(", ")
                                    : "None"}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] text-slate-500 uppercase">
                                  Ceiling
                                </p>
                                <p className="text-sm text-slate-200 mt-1">
                                  {getCeiling(period.clouds) != null
                                    ? `${getCeiling(period.clouds)!.toLocaleString()} ft`
                                    : "No ceiling"}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] text-slate-500 uppercase">
                                  Flight category
                                </p>
                                {(() => {
                                  const category = getFlightCategory(
                                    period.visib,
                                    getCeiling(period.clouds),
                                  );

                                  const categoryColors: Record<string, string> =
                                    {
                                      VFR: "text-green-400",
                                      MVFR: "text-blue-400",
                                      IFR: "text-red-400",
                                      LIFR: "text-purple-400",
                                    };

                                  return (
                                    <p
                                      className={`text-sm font-semibold mt-1 ${
                                        category
                                          ? categoryColors[category]
                                          : "text-slate-400"
                                      }`}
                                    >
                                      {category || "Unavailable"}
                                    </p>
                                  );
                                })()}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-4 rounded-lg bg-[#142538] p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-2">
                        Raw TAF
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed font-mono">
                        {taf.rawTAF}
                      </p>
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          </>
        );

      case "Forecast":
        return (
          <>
            <PageHeading
              eyebrow="Aviation weather outlook"
              title="Forecast"
              description="Weather developments, forecast timelines and aviation alerts for the Vero Beach area."
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="rounded-2xl border border-white/[0.08] bg-[#0d1928] p-5 sm:p-6">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <h2 className="text-sm font-semibold">Forecast timeline</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      KVRB · TAF outlook
                    </p>
                  </div>
                  <CalendarDays size={20} className="text-[#69c8ed]" />
                </div>

                {tafLoading ? (
                  <p className="text-sm text-slate-400">Loading forecast...</p>
                ) : tafError || !taf ? (
                  <p className="text-sm text-red-400">
                    {tafError || "Forecast data unavailable"}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {taf.fcsts.map((period, index) => {
                      const isActive =
                        Date.now() / 1000 >= period.timeFrom &&
                        Date.now() / 1000 < period.timeTo;

                      const category = getFlightCategory(
                        period.visib,
                        getCeiling(period.clouds),
                      );

                      const categoryColors: Record<string, string> = {
                        VFR: "text-green-400",
                        MVFR: "text-blue-400",
                        IFR: "text-red-400",
                        LIFR: "text-purple-400",
                      };

                      return (
                        <div
                          key={`${period.timeFrom}-${index}`}
                          className={`rounded-xl border p-4 ${
                            isActive
                              ? "border-cyan-400/40 bg-cyan-400/5"
                              : "border-white/[0.05] bg-[#111f30]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-3">
                            <span className="text-xs text-slate-300">
                              {formatTafTime(period.timeFrom)}
                              {" – "}
                              {formatTafTime(period.timeTo)}
                            </span>

                            <span
                              className={`text-xs font-semibold ${
                                category
                                  ? categoryColors[category]
                                  : "text-slate-500"
                              }`}
                            >
                              {category || "Unavailable"}
                              {isActive && " · NOW"}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
                            <span className="text-slate-400">
                              <Wind size={13} className="inline mr-1" />
                              {period.wdir === "VRB"
                                ? "Variable"
                                : period.wdir != null
                                  ? `${period.wdir}°`
                                  : "—"}
                              {" / "}
                              {period.wspd ?? "—"} kt
                            </span>

                            <span className="text-slate-400">
                              <Eye size={13} className="inline mr-1" />
                              {period.visib ?? "—"} SM
                            </span>

                            <span className="text-slate-400">
                              {period.wxString
                                ? formatWeatherCondition(period.wxString)
                                : "No significant weather"}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-white/[0.08] bg-[#0d1928] p-5 sm:p-6">
                <div className="flex items-center gap-3 mb-5">
                  <CloudLightning size={20} className="text-[#69c8ed]" />
                  <div>
                    <h2 className="text-sm font-semibold">Weather alerts</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Aviation alerts affecting the Vero Beach region
                    </p>
                  </div>
                </div>

                {alertsLoading ? (
                  <p className="text-sm text-slate-400">
                    Loading aviation alerts...
                  </p>
                ) : alertsError ? (
                  <p className="text-sm text-red-400">{alertsError}</p>
                ) : aviationAlerts ? (
                  <div className="space-y-5">
                    {[
                      {
                        label: "SIGMETs",
                        alerts: aviationAlerts.sigmets.filter((alert) => {
                          const validUntil = alert.properties.validTimeTo;

                          return (
                            !validUntil ||
                            new Date(validUntil).getTime() >= Date.now()
                          );
                        }),
                        color: "text-orange-400",
                      },
                      {
                        label: "G-AIRMETs",
                        alerts: aviationAlerts.gairmets.filter((alert) => {
                          const validTime = alert.properties.validTime;

                          if (!validTime) return true;

                          return (
                            new Date(validTime).getTime() >=
                            Date.now() - 3 * 60 * 60 * 1000
                          );
                        }),
                        color: "text-amber-400",
                      },
                      {
                        label: "Center Weather Advisories",
                        alerts: aviationAlerts.cwas,
                        color: "text-red-400",
                      },
                    ].map((group) => (
                      <div key={group.label}>
                        <div className="flex items-center justify-between mb-2">
                          <h3 className="text-xs font-semibold text-slate-300">
                            {group.label}
                          </h3>
                          <span className="text-xs text-slate-500">
                            {group.alerts.length}
                          </span>
                        </div>

                        {group.alerts.length === 0 ? (
                          <p className="text-xs text-slate-500 rounded-lg bg-[#111f30] p-3">
                            No active alerts
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {group.alerts.map((alert, index) => {
                              const p = alert.properties;

                              const hazardNames: Record<string, string> = {
                                TURB: "Turbulence",
                                "TURB-HI": "High-level turbulence",
                                ICE: "Icing",
                                FZLVL: "Freezing level",
                                IFR: "Instrument flight rules",
                                MT_OBSC: "Mountain obscuration",
                                SFC_WND: "Strong surface winds",
                                CONV: "Convection",
                              };

                              const hazard =
                                hazardNames[p.hazard || ""] ||
                                (p.hazard || "Weather alert")
                                  .replace(/_/g, " ")
                                  .replace(/-/g, " ");

                              const formatAltitude = (value: number) =>
                                `${value.toLocaleString("en-US")} ft`;

                              const altitude =
                                p.altitudeLow1 != null || p.altitudeHi2 != null
                                  ? `${formatAltitude(p.altitudeLow1 ?? p.altitudeLow2 ?? 0)} – ${formatAltitude(p.altitudeHi2 ?? p.altitudeHi1 ?? 0)}`
                                  : p.base || p.top
                                    ? `${formatAltitude(Number(p.base ?? 0) * 100)} – ${formatAltitude(Number(p.top ?? 0) * 100)}`
                                    : p.level
                                      ? formatAltitude(Number(p.level) * 100)
                                      : null;

                              const start = p.validTimeFrom || p.validTime;
                              const end = p.validTimeTo;

                              const formatAlertTime = (value?: string) =>
                                value
                                  ? new Date(value).toLocaleString("en-US", {
                                      month: "short",
                                      day: "numeric",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                      timeZone: "UTC",
                                      timeZoneName: "short",
                                    })
                                  : null;

                              return (
                                <div
                                  key={`${p.tag || p.seriesId || hazard}-${index}`}
                                  className="rounded-xl border border-white/[0.05] bg-[#111f30] p-3"
                                >
                                  <div className="flex items-start justify-between gap-3">
                                    <div>
                                      <p className="text-xs font-semibold text-white">
                                        {hazard}
                                      </p>
                                      <p className="text-[11px] text-slate-500 mt-1">
                                        {p.product ||
                                          p.airSigmetType ||
                                          "Weather alert"}
                                        {p.tag ? ` · ${p.tag}` : ""}
                                        {p.forecast != null && p.forecast > 0
                                          ? ` · Forecast ${p.forecast}`
                                          : ""}
                                        {p.seriesId ? ` · ${p.seriesId}` : ""}
                                      </p>
                                    </div>

                                    {p.severity != null && (
                                      <span
                                        className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                                          String(p.severity).toUpperCase() ===
                                          "SEV"
                                            ? "bg-red-400/10 text-red-400"
                                            : String(
                                                  p.severity,
                                                ).toUpperCase() === "MOD"
                                              ? "bg-amber-400/10 text-amber-400"
                                              : "bg-white/[0.06] text-slate-400"
                                        }`}
                                      >
                                        {typeof p.severity === "number"
                                          ? `Severity ${p.severity}`
                                          : p.severity}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap gap-x-4 gap-y-2 mt-3 text-[11px] text-slate-400">
                                    {altitude && (
                                      <span>
                                        <span className="text-slate-500">
                                          Altitude{" "}
                                        </span>
                                        {altitude}
                                      </span>
                                    )}

                                    {start && (
                                      <span>
                                        <span className="text-slate-500">
                                          Valid{" "}
                                        </span>
                                        {formatAlertTime(start)}
                                        {end
                                          ? ` – ${formatAlertTime(end)}`
                                          : ""}
                                      </span>
                                    )}
                                  </div>

                                  {p.dueTo && (
                                    <p className="text-[11px] text-slate-400 mt-2">
                                      {p.dueTo}
                                    </p>
                                  )}

                                  {p.rawAirSigmet && (
                                    <details className="mt-3">
                                      <summary className="cursor-pointer text-[11px] text-[#69c8ed] hover:text-white">
                                        View original SIGMET
                                      </summary>
                                      <pre className="mt-2 whitespace-pre-wrap text-[10px] leading-relaxed text-slate-400">
                                        {p.rawAirSigmet}
                                      </pre>
                                    </details>
                                  )}

                                  {p.forecast != null && (
                                    <p className="text-[10px] text-slate-500 mt-2">
                                      {p.forecast === 0
                                        ? "Current conditions"
                                        : `Forecast period ${p.forecast}`}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : null}
              </section>

              <div className="rounded-2xl border border-white/[0.08] bg-[#0d1928] p-5">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 className="text-sm font-semibold">Pilot reports</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Recent pilot observations within 150 NM of KVRB
                    </p>
                  </div>
                  <Radio className="w-4 h-4 text-[#69c8ed]" />
                </div>

                {pirepsLoading ? (
                  <p className="text-xs text-slate-500">
                    Loading pilot reports...
                  </p>
                ) : pirepsError ? (
                  <p className="text-xs text-red-400">{pirepsError}</p>
                ) : pireps.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No recent pilot reports available.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {pireps
                      .filter((report) => {
                        const age = Date.now() / 1000 - report.obsTime;
                        return age >= 0 && age <= 6 * 60 * 60;
                      })
                      .sort((a, b) => b.obsTime - a.obsTime)
                      .slice(0, 8)
                      .map((report, index) => {
                        const turbulence = report.tbInt1;
                        const icing = report.icgInt1;

                        const hasTurbulence = Boolean(
                          turbulence && turbulence !== "NEG",
                        );
                        const hasIcing = Boolean(icing && icing !== "NEG");

                        const reportType = hasTurbulence
                          ? "Turbulence"
                          : hasIcing
                            ? "Icing"
                            : turbulence === "NEG"
                              ? "Negative turbulence"
                              : "Pilot observation";

                        const severity = hasTurbulence
                          ? turbulence
                          : hasIcing
                            ? icing
                            : null;

                        const reportTime = new Date(
                          report.obsTime * 1000,
                        ).toLocaleTimeString("en-US", {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "UTC",
                          timeZoneName: "short",
                        });

                        const altitude =
                          report.fltLvl != null
                            ? `FL${String(report.fltLvl).padStart(3, "0")}`
                            : "Altitude unavailable";

                        return (
                          <div
                            key={`${report.obsTime}-${report.lat}-${report.lon}-${index}`}
                            className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="text-xs font-semibold text-slate-200">
                                  {reportType}
                                  {severity ? ` · ${severity}` : ""}
                                </p>
                                <p className="text-[10px] text-slate-500 mt-1">
                                  {report.acType || "Unknown aircraft"} ·{" "}
                                  {altitude}
                                </p>
                              </div>
                              <span className="text-[10px] text-slate-500 shrink-0">
                                {reportTime}
                              </span>
                            </div>

                            {(report.tbType1 || report.icgType1) && (
                              <p className="text-[10px] text-slate-400 mt-2">
                                {[report.tbType1, report.icgType1]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}

                            {report.rawOb && (
                              <details className="mt-2">
                                <summary className="cursor-pointer text-[10px] text-[#69c8ed] hover:text-white">
                                  Original report
                                </summary>
                                <p className="text-[10px] text-slate-500 mt-2 break-words">
                                  {report.rawOb}
                                </p>
                              </details>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              <section className="rounded-2xl border border-white/[0.08] bg-[#0d1928] p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div>
                    <h2 className="text-sm font-semibold">Regional outlook</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Vero Beach area · Next 24 hours · NWS forecast
                    </p>
                  </div>
                  <Navigation size={20} className="text-[#69c8ed]" />
                </div>

                {regionalOutlookLoading ? (
                  <p className="text-sm text-slate-400">
                    Loading regional forecast...
                  </p>
                ) : regionalOutlookError ? (
                  <p className="text-sm text-red-400">{regionalOutlookError}</p>
                ) : !regionalOutlook || regionalOutlook.periods.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    Regional forecast currently unavailable.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {regionalOutlook.periods.map((period) => (
                        <div
                          key={period.number}
                          className="rounded-xl border border-white/[0.06] bg-[#111f30] p-3"
                        >
                          <p className="text-xs font-medium text-slate-300">
                            {period.name ||
                              new Date(period.startTime).toLocaleTimeString(
                                "en-US",
                                { hour: "numeric" },
                              )}
                          </p>

                          <div className="flex items-center gap-2 my-2">
                            {period.icon && (
                              <img
                                src={period.icon}
                                alt={period.shortForecast}
                                className="w-10 h-10 object-contain"
                              />
                            )}
                            <span className="text-xl font-semibold text-white">
                              {period.temperature}°
                              <span className="text-xs text-slate-500">
                                {period.temperatureUnit}
                              </span>
                            </span>
                          </div>

                          <p className="text-xs text-slate-300 min-h-8">
                            {period.shortForecast}
                          </p>

                          <div className="space-y-1 mt-3 text-[10px] text-slate-400">
                            <p>
                              <Eye size={11} className="inline mr-1" />
                              Rain:{" "}
                              {period.probabilityOfPrecipitation?.value != null
                                ? `${period.probabilityOfPrecipitation.value}%`
                                : "N/A"}
                            </p>
                            <p>
                              <Wind size={11} className="inline mr-1" />
                              {period.windDirection} {period.windSpeed}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>

                    <p className="text-[10px] text-slate-600 mt-4">
                      Source: National Weather Service · Forecast updated{" "}
                      {new Date(regionalOutlook.updated).toLocaleTimeString(
                        "en-US",
                        { hour: "2-digit", minute: "2-digit" },
                      )}
                    </p>
                  </>
                )}
              </section>
            </div>
          </>
        );

      case "Pilot Corner":
        return (
          <>
            <PageHeading
              eyebrow="Pilot tools"
              title="Pilot Corner"
              description="Practical aviation calculators and reference tools."
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-xl border border-white/10 bg-[#0d1e2d] p-5 flex flex-col h-full">
                <div className="flex items-center gap-3 mb-5">
                  <div className="p-2 rounded-lg bg-cyan-500/10">
                    <Wind className="w-5 h-5 text-cyan-400" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Crosswind Calculator
                    </h3>
                    <p className="text-xs text-slate-400">
                      Calculate wind components for KVRB runways
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-slate-400 block mb-2">
                      Wind direction (°)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="360"
                      value={
                        windDirection ??
                        (typeof metar?.wdir === "number"
                          ? String(metar.wdir)
                          : "")
                      }
                      onChange={(event) => setWindDirection(event.target.value)}
                      className="w-full rounded-lg bg-[#14283a] border border-white/10 px-3 py-2 text-sm text-white"
                      placeholder="Waiting for METAR..."
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-400 block mb-2">
                      Wind speed (kt)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={
                        windSpeed ??
                        (metar?.wspd != null ? String(metar.wspd) : "")
                      }
                      onChange={(event) => setWindSpeed(event.target.value)}
                      className="w-full rounded-lg bg-[#14283a] border border-white/10 px-3 py-2 text-sm text-white"
                      placeholder="Waiting for METAR..."
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-400 block mb-2">
                      Runway
                    </label>

                    <select
                      value={runwayHeading}
                      onChange={(event) => setRunwayHeading(event.target.value)}
                      className="w-full rounded-lg bg-[#14283a] border border-white/10 px-3 py-2 text-sm text-white"
                    >
                      <option value="36">04</option>
                      <option value="216">22</option>
                      <option value="111">12L / 12R</option>
                      <option value="291">30L / 30R</option>
                    </select>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-[#14283a] border border-white/5 p-4">
                    <p className="text-xs text-slate-400">Headwind component</p>

                    <p className="text-2xl font-semibold text-white mt-1">
                      {windResult ? `${Math.abs(windResult.headwind)} kt` : "—"}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      {windResult
                        ? windResult.headwind < 0
                          ? "Tailwind"
                          : "Headwind"
                        : "Waiting for wind data"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#14283a] border border-white/5 p-4">
                    <p className="text-xs text-slate-400">
                      Crosswind component
                    </p>

                    <p className="text-2xl font-semibold text-white mt-1">
                      {windResult ? `${windResult.crosswind} kt` : "—"}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      {windResult
                        ? windResult.crosswind === 0
                          ? "No crosswind"
                          : `From the ${windResult.crosswindFrom}`
                        : "Waiting for wind data"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setWindDirection(null);
                    setWindSpeed(null);
                    setRunwayHeading("111");
                  }}
                  className="mt-auto pt-3 self-start text-left text-xs text-cyan-400 hover:text-cyan-300 transition-colors"
                >
                  Reset to live METAR values
                </button>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0d1e2d] p-5 flex flex-col h-full">
                <div className="flex items-center gap-3 mb-5">
                  <div className="p-2 rounded-lg bg-cyan-500/10">
                    <Thermometer className="w-5 h-5 text-cyan-400" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Density Altitude Calculator
                    </h3>
                    <p className="text-xs text-slate-400">
                      Estimate aircraft performance conditions at KVRB
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs text-slate-400 block mb-2">
                      Temperature (°C)
                    </label>
                    <input
                      type="number"
                      value={
                        densityTemperature ??
                        (metar?.temp != null ? String(metar.temp) : "")
                      }
                      onChange={(event) =>
                        setDensityTemperature(event.target.value)
                      }
                      className="w-full rounded-lg bg-[#14283a] border border-white/10 px-3 py-2 text-sm text-white"
                      placeholder="Waiting for METAR..."
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-400 block mb-2">
                      Altimeter (inHg)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={
                        densityAltimeter ??
                        (metar?.altim != null
                          ? (metar.altim / 33.8639).toFixed(2)
                          : "")
                      }
                      onChange={(event) =>
                        setDensityAltimeter(event.target.value)
                      }
                      className="w-full rounded-lg bg-[#14283a] border border-white/10 px-3 py-2 text-sm text-white"
                      placeholder="Waiting for METAR..."
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-400 block mb-2">
                      Field elevation (ft)
                    </label>
                    <input
                      type="number"
                      value={24}
                      readOnly
                      className="w-full rounded-lg bg-[#14283a] border border-white/10 px-3 py-2 text-sm text-slate-400"
                    />
                  </div>
                </div>

                <div className="mt-5 rounded-lg bg-[#14283a] border border-white/5 p-4">
                  <p className="text-xs text-slate-400">Density altitude</p>

                  <p className="text-2xl font-semibold text-white mt-1">
                    {densityResult
                      ? `${densityResult.densityAltitude.toLocaleString()} ft`
                      : "—"}
                  </p>

                  <p className="text-xs text-slate-500 mt-1">
                    {densityResult
                      ? `Pressure altitude: ${densityResult.pressureAltitude.toLocaleString()} ft`
                      : "Waiting for valid weather conditions"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDensityTemperature(null);
                    setDensityAltimeter(null);
                  }}
                  className="mt-auto pt-3 self-start text-left text-xs text-cyan-400 hover:text-cyan-300 transition-colors"
                >
                  Reset to live METAR values
                </button>
              </div>
            </div>
          </>
        );

      default:
        return (
          <>
            <PageHeading
              eyebrow="Flight operations"
              title="Welcome to VERO"
              description="Your personal flight deck for Vero Beach Regional Airport."
            />

            <section className="rounded-2xl border border-white/[0.08] bg-[#0d1928] p-6 sm:p-8 mb-5">
              <div className="max-w-2xl">
                <div className="w-12 h-12 rounded-xl bg-[#16344b] border border-[#28516b] flex items-center justify-center mb-5">
                  <Plane size={24} className="text-[#69c8ed]" />
                </div>
                <h2 className="text-xl font-semibold text-white">
                  Your flight deck, at a glance.
                </h2>
                <p className="text-sm text-slate-400 mt-2 leading-relaxed">
                  Explore live aircraft activity, airport weather, aviation
                  forecasts and pilot tools from one place. Choose a section
                  below to get started.
                </p>
              </div>
            </section>
            <section className="mb-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Airport activity
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Live traffic around Vero Beach Regional
                  </p>
                </div>
                <span className="flex items-center gap-2 text-[10px] text-green-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
                  LIVE DATA
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-white/[0.08] bg-[#0d1928] p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-400">Aircraft detected</p>
                    <Plane size={18} className="text-[#69c8ed]" />
                  </div>

                  <p className="text-3xl font-semibold text-white mt-3">
                    {aircraftLoading
                      ? "—"
                      : aircraftError
                        ? "Unavailable"
                        : aircraftList.length}
                  </p>

                  <p className="text-[10px] text-slate-500 mt-2">
                    Within 25 NM of KVRB
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0d1928] p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-400">Airborne</p>
                    <Radar size={18} className="text-green-400" />
                  </div>

                  <p className="text-3xl font-semibold text-white mt-3">
                    {aircraftLoading
                      ? "—"
                      : aircraftError
                        ? "Unavailable"
                        : aircraftList.filter(
                            (plane) => typeof plane.alt_baro === "number",
                          ).length}
                  </p>

                  <p className="text-[10px] text-slate-500 mt-2">
                    Aircraft with reported altitude
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0d1928] p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-400">On ground</p>
                    <Plane size={18} className="text-amber-400" />
                  </div>

                  <p className="text-3xl font-semibold text-white mt-3">
                    {aircraftLoading
                      ? "—"
                      : aircraftError
                        ? "Unavailable"
                        : aircraftList.filter(
                            (plane) => plane.alt_baro === "ground",
                          ).length}
                  </p>

                  <p className="text-[10px] text-slate-500 mt-2">
                    Aircraft reporting ground status
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0d1928] p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-400">Aircraft types</p>
                    <Plane size={18} className="text-purple-400" />
                  </div>

                  <p className="text-3xl font-semibold text-white mt-3">
                    {aircraftLoading
                      ? "—"
                      : aircraftError
                        ? "Unavailable"
                        : new Set(
                            aircraftList
                              .map((plane) => plane.t)
                              .filter((type) => type),
                          ).size}
                  </p>

                  <p className="text-[10px] text-slate-500 mt-2">
                    Distinct aircraft types detected
                  </p>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-white/[0.10] bg-[#0d1928] overflow-hidden mb-5">
              {/* Card heading */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
                <div className="flex items-center gap-3">
                  <Plane size={18} className="text-[#69c8ed]" />
                  <h2 className="text-sm font-semibold uppercase tracking-[0.16em] text-[#dce8f4]">
                    Aircraft Encounter of the Day
                  </h2>
                </div>
                <span className="text-[10px] uppercase tracking-wider text-slate-500">
                  KVRB · Last 24 hours
                </span>
              </div>

              {historyLoading ? (
                <p className="p-6 text-sm text-slate-400">
                  Loading aircraft history...
                </p>
              ) : historyError ? (
                <p className="p-6 text-sm text-slate-400">
                  Aircraft history is currently unavailable.
                </p>
              ) : featuredAircraft ? (
                <>
                  {/* Aircraft photograph */}
                  <div className="relative h-40 sm:h-56 bg-[#111f30] overflow-hidden">
                    {featuredAircraft.identification.images?.full ||
                    featuredAircraft.identification.images?.thumbnail ? (
                      <img
                        src={
                          featuredAircraft.identification.images?.full ||
                          featuredAircraft.identification.images?.thumbnail ||
                          ""
                        }
                        alt={`${featuredAircraft.identification.registration || "Featured aircraft"} - ${featuredAircraft.noteworthy.manufacturer} ${featuredAircraft.noteworthy.model}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Plane
                          size={72}
                          strokeWidth={1}
                          className="text-slate-600"
                        />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0d1928] via-transparent to-transparent" />
                  </div>

                  {/* Aircraft details */}
                  <div className="p-6 sm:p-8">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                          <h3 className="text-3xl sm:text-4xl font-bold tracking-wide text-white">
                            {featuredAircraft.identification.registration ||
                              "Unknown"}
                          </h3>
                          <span className="text-lg text-slate-300">
                            {featuredAircraft.noteworthy.manufacturer}{" "}
                            {featuredAircraft.noteworthy.model}
                          </span>
                        </div>
                        <p className="text-sm text-slate-400 italic mt-2">
                          {featuredAircraft.noteworthy.category}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 rounded-full border border-[#28516b] bg-[#16344b]/60 px-4 py-2 self-start">
                        <Plane size={15} className="text-[#69c8ed]" />
                        <span className="text-xs text-slate-300">
                          {featuredAircraft.noteworthy.category}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-6 mt-7">
                      <div>
                        <p className="text-sm leading-relaxed text-slate-300">
                          {featuredAircraft.noteworthy.reason}
                        </p>

                        <a
                          href={featuredAircraft.noteworthy.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 text-sm text-[#69c8ed] hover:text-white mt-5 transition-colors"
                        >
                          {featuredAircraft.noteworthy.sourceName}
                          <span>↗</span>
                        </a>
                      </div>

                      <div className="md:border-l md:border-white/[0.10] md:pl-6 md:min-w-[170px]">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500">
                          Callsign
                        </p>
                        <p className="text-sm font-medium text-white mt-2">
                          {featuredAircraft.sighting.callsign?.trim() ||
                            "Not reported"}
                        </p>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="p-6">
                  <p className="text-sm font-medium text-white">
                    No standout encounter today
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    VERO hasn't identified an aircraft with a noteworthy story
                    around KVRB today.
                  </p>
                </div>
              )}
            </section>
          </>
        );
    }
  }

  return (
    <div className="min-h-screen bg-[#080f1b] text-[#e7edf6] flex">
      {/* Sidebar */}
      <aside className="w-[235px] shrink-0 border-r border-white/[0.07] bg-[#0b1422] flex flex-col">
        <div className="px-6 pt-7 pb-9">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#16344b] border border-[#28516b] flex items-center justify-center">
              <Plane size={21} className="text-[#69c8ed]" />
            </div>
            <div>
              <div className="text-xl font-bold tracking-[0.22em]">VERO</div>
              <div className="text-[9px] tracking-[0.2em] text-slate-500 mt-0.5">
                PERSONAL FLIGHT DECK
              </div>
            </div>
          </div>
        </div>

        <div className="px-4 mb-3">
          <p className="text-[10px] font-semibold tracking-[0.16em] text-slate-600 px-3">
            WORKSPACE
          </p>
        </div>

        <nav className="px-3 space-y-1">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.label;

            return (
              <button
                key={item.label}
                onClick={() => setActivePage(item.label)}
                className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm transition ${
                  isActive
                    ? "bg-[#18334a] text-[#79cbed] border border-[#254b63]"
                    : "text-slate-400 hover:bg-white/[0.04] hover:text-white"
                }`}
              >
                <Icon size={17} />
                {item.label}
                {item.label === "Airspace" && (
                  <span className="ml-auto w-1.5 h-1.5 rounded-full bg-emerald-400" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto p-4">
          <div className="rounded-xl border border-white/[0.07] bg-[#101e2e] p-4 mb-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Radio size={14} className="text-emerald-400" />
              SYSTEM STATUS
            </div>
            <div className="flex items-center gap-2 mt-3">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span className="text-sm text-slate-200">Interface ready</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-2">
              Data connections are being built
            </p>
          </div>

          <button className="flex items-center gap-3 px-3 py-2 text-sm text-slate-500 hover:text-white">
            <Settings size={17} />
            Settings
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0">
        {/* Top bar */}
        <header className="h-[76px] border-b border-white/[0.07] flex items-center justify-between px-5 sm:px-8">
          <div>
            <div className="text-xs text-slate-500">LOCATION / AIRPORT</div>
            <div className="flex items-center gap-2 mt-1">
              <MapPin size={14} className="text-[#69c8ed]" />
              <span className="text-sm font-semibold">Vero Beach Regional</span>
              <span className="text-xs text-slate-500">KVRB</span>
            </div>
          </div>

          <div className="flex items-center gap-5">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-500">
              <Clock3 size={14} />
              LOCAL TIME · VERO BEACH
            </div>
            <button
              className="relative text-slate-400 hover:text-white"
              aria-label="Notifications"
            >
              <Bell size={18} />
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#69c8ed]" />
            </button>
            <div className="w-9 h-9 rounded-full bg-[#1b3449] border border-[#31536a] flex items-center justify-center text-xs font-semibold text-[#8dd7f5]">
              V
            </div>
          </div>
        </header>

        {/* Active page */}
        <div className="p-5 sm:p-8 max-w-[1800px] mx-auto">
          {renderPage()}

          <footer className="mt-10 pb-4 text-center text-[10px] text-slate-700">
            VERO PERSONAL FLIGHT DECK · FOR INFORMATIONAL USE ONLY
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
