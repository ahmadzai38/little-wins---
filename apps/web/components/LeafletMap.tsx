"use client";

import "leaflet/dist/leaflet.css";
import "./wins-map.css";
import L from "leaflet";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { CATEGORY_COLORS, CATEGORY_LABELS } from "./category-colors";
import { spotFill, type MapSpot } from "./map-data";

const WORLD: L.LatLngTuple = [20, 0];
const TARGET = 44;

function pinIcon(spot: MapSpot) {
  const count = spot.wins.length;
  const badge = count > 1 ? `<span class="win-map-pin__count">${count}</span>` : "";
  // Only internal palette colors and the numeric count are interpolated into HTML.
  return L.divIcon({
    className: "win-map-pin",
    iconSize: [TARGET, TARGET],
    iconAnchor: [TARGET / 2, TARGET / 2],
    popupAnchor: [0, -12],
    html: `<span aria-hidden="true" class="win-map-pin__dot" style="background:${spotFill(spot)}">${badge}</span>`,
  });
}

function FitView({ spots }: { spots: MapSpot[] }) {
  const map = useMap();
  useEffect(() => {
    if (spots.length === 0) map.setView(WORLD, 2);
    else if (spots.length === 1) map.setView([spots[0].latitude, spots[0].longitude], 13);
    else map.fitBounds(L.latLngBounds(spots.map((s) => [s.latitude, s.longitude])), { padding: [48, 48], maxZoom: 14 });
  }, [map, spots]);
  return null;
}

function SpotMarker({ spot }: { spot: MapSpot }) {
  const icon = useMemo(() => pinIcon(spot), [spot]);
  const first = spot.wins[0];
  const title = spot.wins.length === 1
    ? `${CATEGORY_LABELS[first.category]}: ${first.reflection}`
    : `${spot.wins.length} wins at this spot`;
  const labelMarker = useCallback((marker: L.Marker | null) => {
    if (!marker) return;
    const label = () => marker.getElement()?.setAttribute("aria-label", title);
    label();
    marker.on("add", label);
    return () => { marker.off("add", label); };
  }, [title]);

  return (
    <Marker ref={labelMarker} position={[spot.latitude, spot.longitude]} icon={icon} title={title} keyboard>
      <Popup maxWidth={255}>
        <ul className="m-0 max-h-52 list-none divide-y divide-[#e2e9dd] overflow-y-auto p-0">
          {spot.wins.map((win) => (
            <li key={win.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#2b4a27]">
                <span aria-hidden="true" className="inline-block size-2.5 rounded-full" style={{ background: CATEGORY_COLORS[win.category] }} />
                {CATEGORY_LABELS[win.category]}
              </span>
              <span className="block text-[15px] leading-snug wrap-anywhere text-[#1e2b1b]">{win.reflection}</span>
              <time dateTime={win.createdAt} className="block text-xs text-[#556251]">
                {new Date(win.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
              </time>
            </li>
          ))}
        </ul>
      </Popup>
    </Marker>
  );
}

export default function LeafletMap({ spots }: { spots: MapSpot[] }) {
  const batch = useRef({ loaded: false, failed: false });
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const tileEvents = useMemo<L.LeafletEventHandlerFnMap>(() => ({
    loading: () => { batch.current = { loaded: false, failed: false }; },
    tileload: () => {
      batch.current.loaded = true;
      setTilesUnavailable(false);
    },
    tileerror: () => { batch.current.failed = true; },
    load: () => {
      if (batch.current.failed && !batch.current.loaded) setTilesUnavailable(true);
    },
  }), []);

  return (
    <div role="region" aria-label="Interactive map" className="relative isolate size-full">
      <MapContainer center={WORLD} zoom={2} scrollWheelZoom={false} worldCopyJump className="size-full bg-[#e9eee4]!">
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
          eventHandlers={tileEvents}
        />
        <FitView spots={spots} />
        {spots.map((spot) => <SpotMarker key={spot.key} spot={spot} />)}
      </MapContainer>
      {tilesUnavailable && (
        <p role="status" className="pointer-events-none absolute top-3 right-3 left-14 z-[1001] ml-auto w-fit rounded-lg border border-[#d8e2d4] bg-[#fdfdfb] px-3 py-2 text-sm font-semibold shadow-sm">
          Map tiles are unavailable. Your wins are still listed below.
        </p>
      )}
    </div>
  );
}
