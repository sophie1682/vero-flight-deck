import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import type { Aircraft } from "../services/aircraft";
import {
  fetchAircraftPhoto,
  type AircraftPhotoResponse,
} from "../services/aircraftPhoto";

function formatVerticalSpeed(rate?: number | null): string {
  if (typeof rate !== "number") return "Unavailable";

  if (rate > 100)
    return `Climbing · ${Math.round(rate).toLocaleString()} ft/min`;
  if (rate < -100)
    return `Descending · ${Math.abs(Math.round(rate)).toLocaleString()} ft/min`;

  return "Level flight";
}

function formatPositionAge(age?: number | null): string {
  if (typeof age !== "number") return "Unavailable";

  if (age < 1) return "Just now";
  if (age < 60) return `${Math.round(age)} sec ago`;

  return `${Math.floor(age / 60)} min ago`;
}

function getDistanceFromKVRB(plane: Aircraft): number {
  if (typeof plane.lat !== "number" || typeof plane.lon !== "number") {
    return Infinity;
  }

  const airportLat = 27.6556;
  const airportLon = -80.4179;
  const earthRadius = 3440.065; // Nautical miles

  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

  const latDifference = toRadians(plane.lat - airportLat);
  const lonDifference = toRadians(plane.lon - airportLon);

  const a =
    Math.sin(latDifference / 2) ** 2 +
    Math.cos(toRadians(airportLat)) *
      Math.cos(toRadians(plane.lat)) *
      Math.sin(lonDifference / 2) ** 2;

  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getAircraftIcon(type?: string | null): string {
  const code = (type ?? "").trim().toUpperCase();

  const singleEngine = `
    M32 3
    C30 3 29 7 28 13
    L25 27 L7 37
    C5 38 5 41 8 42
    L25 38 L28 51
    L22 56 L22 59
    L32 56 L42 59
    L42 56 L36 51
    L39 38 L56 42
    C59 41 59 38 57 37
    L39 27 L36 13
    C35 7 34 3 32 3 Z
  `;

  const twinEngine = `
    M32 3
    C30 3 29 7 28 13
    L25 27 L5 37
    C3 38 4 42 7 42
    L25 38 L28 51
    L22 56 L22 59
    L32 56 L42 59
    L42 56 L36 51
    L39 38 L57 42
    C60 42 61 38 59 37
    L39 27 L36 13
    C35 7 34 3 32 3 Z
  `;

  const jet = `
    M32 2
    C30 2 29 7 28 13
    L26 25 L3 39
    C1 41 3 44 6 44
    L26 38 L28 51
    L21 57 L21 60
    L32 57 L43 60
    L43 57 L36 51
    L38 38 L58 44
    C61 44 63 41 61 39
    L38 25 L36 13
    C35 7 34 2 32 2 Z
  `;

  const helicopter = `
    M32 17
    C27 17 24 21 24 27
    L24 42 L29 47 L29 52
    L35 52 L35 47 L40 42
    L40 27 C40 21 37 17 32 17 Z
    M30 4 L34 4 L34 16 L30 16 Z
    M9 9 L55 9 L55 12 L9 12 Z
    M30 47 L34 47 L34 59 L30 59 Z
    M22 57 L42 57 L42 60 L22 60 Z
  `;

  const isHelicopter = [
    "H60",
    "R22",
    "R44",
    "R66",
    "EC",
    "AS50",
    "AS55",
    "AS65",
    "A139",
    "A169",
    "B06",
    "S76",
    "S92",
    "AW",
  ].some((prefix) => code.startsWith(prefix));

  const isBusinessJet = [
    "C25",
    "C50",
    "C55",
    "C56",
    "C68",
    "CL",
    "GLF",
    "GLEX",
    "FA",
    "H25",
    "LJ",
    "GALX",
    "PC24",
    "E55",
  ].some((prefix) => code.startsWith(prefix));

  const isCommercialJet = [
    "A3",
    "A2",
    "B7",
    "B38",
    "B39",
    "B73",
    "B74",
    "B75",
    "B76",
    "B77",
    "B78",
    "B79",
    "E17",
    "E19",
    "CRJ",
    "MD",
    "DC",
    "F70",
    "F100",
  ].some((prefix) => code.startsWith(prefix));

  const isTwinProp = [
    "PA31",
    "PA34",
    "PA44",
    "C310",
    "C340",
    "C402",
    "C414",
    "C421",
    "BE9",
    "BE20",
    "BE30",
    "BN2",
    "DH8",
    "DHC6",
    "AT4",
    "AT7",
    "SF34",
    "SW4",
    "P68",
    "B190",
  ].some((prefix) => code.startsWith(prefix));

  let path = singleEngine;

  if (isHelicopter) {
    path = helicopter;
  } else if (isBusinessJet || isCommercialJet) {
    path = jet;
  } else if (isTwinProp) {
    path = twinEngine;
  }

  return `
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width="26"
      height="26"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="${path}"/>
    </svg>
  `;
}

interface AirspaceMapProps {
  aircraftList: Aircraft[];
}

function AirspaceMap({ aircraftList }: AirspaceMapProps) {
  const mapContainer = useRef<HTMLDivElement | null>(null);

  const mapRef = useRef<maplibregl.Map | null>(null);

  const aircraftMarkersRef = useRef(new Map<string, maplibregl.Marker>());

  const [mapLoaded, setMapLoaded] = useState(false);

  const [selectedAircraftHex, setSelectedAircraftHex] = useState<string | null>(
    null,
  );

  const selectedAircraft =
    aircraftList.find((plane) => plane.hex === selectedAircraftHex) ?? null;

  const [aircraftPhoto, setAircraftPhoto] =
    useState<AircraftPhotoResponse | null>(null);

  useEffect(() => {
    if (!selectedAircraftHex) return;

    let ignore = false;

    fetchAircraftPhoto(selectedAircraftHex)
      .then((data) => {
        if (!ignore) {
          setAircraftPhoto(data);
        }
      })
      .catch((error) => {
        console.error("VERO: Unable to load aircraft photo:", error);

        if (!ignore) {
          setAircraftPhoto(null);
        }
      });

    return () => {
      ignore = true;
    };
  }, [selectedAircraftHex]);

  function getAircraftColor(altitude: Aircraft["alt_baro"]): string {
    if (altitude === "ground") return "#a3a3a3";
    if (typeof altitude !== "number") return "#67d5ff";
    if (altitude < 5000) return "#4ade80";
    if (altitude < 15000) return "#facc15";
    if (altitude < 30000) return "#fb923c";

    return "#c084fc";
  }

  useEffect(() => {
    if (!mapContainer.current) return;

    const aircraftMarkers = aircraftMarkersRef.current;

    maplibregl.setWorkerUrl(workerUrl);

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
      center: [-80.4179, 27.6556],
      zoom: 9,
      attributionControl: {},
    });
    mapRef.current = map;

    map.addControl(
      new maplibregl.NavigationControl({
        showCompass: true,
        showZoom: true,
      }),
      "top-right",
    );

    map.on("load", () => {
      console.log("VERO MAP: Successfully loaded");
      map.resize();
      setMapLoaded(true);

      // Add a subtle airport location dot.
      const airportElement = document.createElement("div");
      airportElement.className = "airport-marker";

      new maplibregl.Marker({
        element: airportElement,
        anchor: "center",
      })
        .setLngLat([-80.4179, 27.6556])
        .addTo(map);
    });

    map.on("error", (event) => {
      console.error("VERO MAP ERROR:", event.error);
    });

    return () => {
      aircraftMarkers.forEach((marker) => marker.remove());
      aircraftMarkers.clear();

      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !mapLoaded) return;

    const currentAircraft = new Set<string>();

    aircraftList.forEach((plane) => {
      if (typeof plane.lat !== "number" || typeof plane.lon !== "number") {
        return;
      }

      currentAircraft.add(plane.hex);

      const existingMarker = aircraftMarkersRef.current.get(plane.hex);

      if (existingMarker) {
        existingMarker.setLngLat([plane.lon, plane.lat]);
        existingMarker.getElement().style.color = getAircraftColor(
          plane.alt_baro,
        );

        if (typeof plane.track === "number") {
          existingMarker.setRotation(plane.track);
        }

        existingMarker.getElement().onclick = () =>
          setSelectedAircraftHex(plane.hex);

        return;
      }

      const element = document.createElement("button");
      element.className = "aircraft-marker";
      element.dataset.hex = plane.hex;
      element.innerHTML = getAircraftIcon(plane.t);
      element.style.color = getAircraftColor(plane.alt_baro);
      element.type = "button";
      element.setAttribute("aria-label", "Select aircraft");

      element.onclick = () => setSelectedAircraftHex(plane.hex);

      const callsign = plane.flight?.trim() || plane.r || plane.hex;
      const aircraftType = plane.t || "Unknown type";

      element.title = `${callsign} · ${aircraftType}`;

      const marker = new maplibregl.Marker({
        element,
        anchor: "center",
        rotationAlignment: "map",
      })
        .setLngLat([plane.lon, plane.lat])
        .addTo(map);

      if (typeof plane.track === "number") {
        marker.setRotation(plane.track);
      }

      aircraftMarkersRef.current.set(plane.hex, marker);
    });

    aircraftMarkersRef.current.forEach((marker, hex) => {
      if (!currentAircraft.has(hex)) {
        marker.remove();
        aircraftMarkersRef.current.delete(hex);
      }
    });

    console.log(`VERO: Updated ${currentAircraft.size} aircraft`);
  }, [aircraftList, mapLoaded]);

  useEffect(() => {
    const markers =
      mapContainer.current?.querySelectorAll<HTMLElement>(".aircraft-marker");

    markers?.forEach((marker) => {
      const isSelected = marker.dataset.hex === selectedAircraft?.hex;

      marker.classList.toggle("aircraft-marker-selected", isSelected);
    });
  }, [selectedAircraft, aircraftList, mapLoaded]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-4 bg-[#0a1927]">
      {/* Map */}
      <div className="relative min-w-0 min-h-[390px] h-[430px] xl:h-[520px] overflow-hidden rounded-xl">
        <div
          ref={mapContainer}
          className="w-full h-full"
          style={{ width: "100%", height: "100%" }}
        />

        {/* Location label */}
        <div className="absolute top-5 left-5 z-10 pointer-events-none">
          <div className="text-[10px] tracking-wider text-slate-300 bg-[#0b1422]/80 px-3 py-2 rounded-md border border-white/10">
            VERO BEACH · FLORIDA
          </div>
        </div>

        {/* Altitude legend */}
        <div className="absolute bottom-5 left-5 z-10 pointer-events-none">
          <div className="rounded-lg border border-white/10 bg-[#0b1422]/90 px-3 py-3">
            <div className="text-[10px] tracking-wider text-slate-300 mb-2">
              AIRCRAFT ALTITUDE
            </div>

            <div className="flex flex-wrap gap-x-3 gap-y-2">
              {[
                { color: "#4ade80", label: "< 5k" },
                { color: "#facc15", label: "5k–15k" },
                { color: "#fb923c", label: "15k–30k" },
                { color: "#c084fc", label: "30k+" },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-1">
                  <div
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-[9px] text-slate-300">
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Aircraft sidebar */}
      <div className="flex flex-col gap-4 min-w-0 xl:h-[520px]">
        {/* Nearby aircraft list */}
        <section className="flex flex-col min-h-[260px] xl:flex-1 xl:min-h-0 rounded-xl border border-white/10 bg-[#0b1422] overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-white/10">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Aircraft nearby
              </h3>
              <p className="text-[10px] text-slate-400 mt-1">
                Within 25 NM of KVRB
              </p>
            </div>

            <div className="rounded-md bg-sky-400/10 text-sky-400 px-2.5 py-1 text-xs font-semibold">
              {aircraftList.length}
            </div>
          </div>

          <div className="aircraft-list-scroll overflow-y-auto flex-1 p-2 space-y-1">
            {aircraftList.length === 0 ? (
              <div className="text-xs text-slate-500 text-center py-8">
                No aircraft detected
              </div>
            ) : (
              [...aircraftList]
                .sort((a, b) => getDistanceFromKVRB(a) - getDistanceFromKVRB(b))
                .map((plane) => {
                  const callsign = plane.flight?.trim() || plane.r || plane.hex;
                  const isSelected = selectedAircraft?.hex === plane.hex;

                  return (
                    <button
                      key={plane.hex}
                      onClick={() => setSelectedAircraftHex(plane.hex)}
                      className={`w-full text-left rounded-lg p-3 transition-colors ${
                        isSelected
                          ? "bg-sky-500/15 border border-sky-400/30"
                          : "hover:bg-white/5 border border-transparent"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: getAircraftColor(plane.alt_baro),
                            }}
                          />

                          <span className="text-xs font-medium text-white truncate">
                            {callsign}
                          </span>
                        </div>

                        <span className="text-[10px] text-sky-400 shrink-0">
                          {plane.t || "Unknown"}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[10px] text-slate-400">
                        <span>
                          {plane.alt_baro === "ground"
                            ? "Ground"
                            : typeof plane.alt_baro === "number"
                              ? `${plane.alt_baro.toLocaleString()} ft`
                              : "—"}
                        </span>

                        <span>
                          {typeof plane.gs === "number"
                            ? `${Math.round(plane.gs)} kts`
                            : "—"}
                        </span>

                        <span>
                          {typeof plane.track === "number"
                            ? `${Math.round(plane.track)}°`
                            : "—"}
                        </span>
                      </div>
                    </button>
                  );
                })
            )}
          </div>
        </section>

        {/* Selected aircraft details */}
        {selectedAircraft ? (
          <section className="aircraft-list-scroll rounded-xl border border-sky-400/20 bg-[#0b1422] overflow-y-auto max-h-[420px] xl:max-h-[48%]">
            <div className="flex items-center gap-3 p-3 border-b border-white/10">
              {/* Aircraft photograph */}
              <div className="w-36 shrink-0 rounded-lg bg-[#142538] border border-white/10 overflow-hidden flex items-center justify-center">
                {aircraftPhoto?.hex === selectedAircraftHex &&
                (aircraftPhoto?.images?.full ||
                  aircraftPhoto?.images?.thumbnail) ? (
                  <img
                    src={
                      aircraftPhoto.images.full ||
                      aircraftPhoto.images.thumbnail ||
                      ""
                    }
                    alt={`${aircraftPhoto.registration || "Aircraft"} photograph`}
                    className="block w-full h-auto max-h-36 object-contain"
                  />
                ) : (
                  <div className="w-full h-28 flex items-center justify-center">
                    <span className="text-4xl text-slate-500">✈</span>
                  </div>
                )}
              </div>

              {/* Aircraft identification */}
              <div className="flex-1 min-w-0">
                <div className="text-[10px] uppercase tracking-widest text-sky-400 mb-1">
                  Selected aircraft
                </div>

                <div className="text-lg font-semibold text-white break-words">
                  {selectedAircraft.flight?.trim() ||
                    selectedAircraft.r ||
                    selectedAircraft.hex}
                </div>

                <div className="text-xs text-slate-400 mt-1">
                  {selectedAircraft.t || "Aircraft type unavailable"}
                </div>

                <div className="text-xs text-slate-500 mt-2">
                  {selectedAircraft.r || "Registration unavailable"}
                </div>
              </div>

              {/* Close button */}
              <button
                onClick={() => setSelectedAircraftHex(null)}
                className="text-slate-400 hover:text-white text-xl leading-none self-start"
                aria-label="Close aircraft details"
              >
                ×
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 p-3">
              <div className="rounded-lg bg-white/5 p-3">
                <div className="text-[9px] text-slate-400 mb-1">
                  BAROMETRIC ALTITUDE
                </div>
                <div className="text-sm font-medium text-white">
                  {selectedAircraft.alt_baro === "ground"
                    ? "On ground"
                    : typeof selectedAircraft.alt_baro === "number"
                      ? `${selectedAircraft.alt_baro.toLocaleString()} ft`
                      : "—"}
                </div>
              </div>

              <div className="rounded-lg bg-white/5 p-3">
                <div className="text-[9px] text-slate-400 mb-1">
                  GEOMETRIC ALTITUDE
                </div>
                <div className="text-sm font-medium text-white">
                  {typeof selectedAircraft.alt_geom === "number"
                    ? `${selectedAircraft.alt_geom.toLocaleString()} ft`
                    : "—"}
                </div>
              </div>

              <div className="rounded-lg bg-white/5 p-3">
                <div className="text-[9px] text-slate-400 mb-1">
                  GROUND SPEED
                </div>
                <div className="text-sm font-medium text-white">
                  {typeof selectedAircraft.gs === "number"
                    ? `${Math.round(selectedAircraft.gs)} kts`
                    : "—"}
                </div>
              </div>

              <div className="rounded-lg bg-white/5 p-3">
                <div className="text-[9px] text-slate-400 mb-1">TRACK</div>
                <div className="text-sm font-medium text-white">
                  {typeof selectedAircraft.track === "number"
                    ? `${Math.round(selectedAircraft.track)}°`
                    : "—"}
                </div>
              </div>

              <div className="rounded-lg bg-white/5 p-3">
                <div className="text-[9px] text-slate-400 mb-1">
                  VERTICAL SPEED
                </div>
                <div className="text-xs font-medium text-white">
                  {formatVerticalSpeed(selectedAircraft.baro_rate)}
                </div>
              </div>

              <div className="rounded-lg bg-white/5 p-3">
                <div className="text-[9px] text-slate-400 mb-1">
                  POSITION AGE
                </div>
                <div className="text-sm font-medium text-white">
                  {formatPositionAge(selectedAircraft.seen_pos)}
                </div>
              </div>

              <div className="col-span-2 rounded-lg bg-white/5 p-3">
                <div className="text-[9px] text-slate-400 mb-1">
                  REGISTRATION
                </div>
                <div className="text-sm font-medium text-white">
                  {selectedAircraft.r || "—"}
                </div>
              </div>
            </div>

            <div className="px-4 pb-3 text-[10px] text-slate-500">
              ICAO HEX · {selectedAircraft.hex.toUpperCase()}
            </div>
          </section>
        ) : (
          <section className="rounded-xl border border-dashed border-white/10 bg-[#0b1422]/60 p-5 flex items-center justify-center min-h-[130px] xl:min-h-0 xl:flex-1">
            <div className="text-center">
              <div className="text-sm text-slate-300">No aircraft selected</div>
              <p className="text-xs text-slate-500 mt-1">
                Select an aircraft on the map or in the list to view its
                details.
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default AirspaceMap;
