"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CATEGORY_COLORS, CATEGORY_LABELS, CATEGORY_ORDER } from "./category-colors";
import { shapeMapData, type MapWin } from "./map-data";

const MAP_FRAME = "h-[350px] overflow-hidden bg-[#e9eee4] sm:h-[460px]";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b4a27]";

function MapSkeleton() {
  return <div aria-hidden="true" className={`${MAP_FRAME} motion-safe:animate-pulse`} />;
}

const LeafletMap = dynamic(() => import("./LeafletMap"), { ssr: false, loading: MapSkeleton });
type Load = { status: "loading" } | { status: "error" } | { status: "success"; wins: MapWin[] };

export default function WinsMap() {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchWins() {
      try {
        const response = await fetch("/api/wins", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Couldn't load wins");
        const data: { wins?: unknown } = await response.json();
        if (!Array.isArray(data.wins)) throw new Error("Malformed wins response");
        if (!controller.signal.aborted) setLoad({ status: "success", wins: data.wins as MapWin[] });
      } catch {
        if (!controller.signal.aborted) setLoad({ status: "error" });
      }
    }

    void fetchWins();
    return () => controller.abort();
  }, [attempt]);

  const data = load.status === "success" ? shapeMapData(load.wins) : null;

  return (
    <section aria-label="Your wins by location" className="space-y-6 text-[#1e2b1b]">
      <p role="status" className="sr-only">
        {load.status === "loading" && "Loading map…"}
        {data && `${data.placedCount} ${data.placedCount === 1 ? "win" : "wins"} on the map.`}
      </p>

      {load.status === "error" && (
        <div className="space-y-4 rounded-[22px] border border-[#d8e2d4] bg-[#fdfdfb] p-6">
          <p role="alert" className="font-semibold">Couldn’t load your wins.</p>
          <button
            type="button"
            onClick={() => {
              setLoad({ status: "loading" });
              setAttempt((current) => current + 1);
            }}
            className={`min-h-11 cursor-pointer rounded-full bg-[#2b4a27] px-5 font-semibold text-white ${FOCUS}`}
          >
            Retry
          </button>
        </div>
      )}

      {load.status === "loading" && (
        <div className="overflow-hidden rounded-[22px] border border-[#d8e2d4]"><MapSkeleton /></div>
      )}

      {data && (
        <>
          <div className="overflow-hidden rounded-[22px] border border-[#d8e2d4] bg-[#fdfdfb] shadow-[0_14px_28px_-22px_rgba(30,43,27,0.5)]">
            <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-4 py-3 sm:px-5">
              <p className="font-bold">
                {data.placedCount} {data.placedCount === 1 ? "win" : "wins"} · {data.spots.length}{" "}
                {data.spots.length === 1 ? "spot" : "spots"}
              </p>
              <ul aria-label="Legend" className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                {CATEGORY_ORDER.map((category) => (
                  <li key={category} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: CATEGORY_COLORS[category] }} />
                    <span className="font-medium">{CATEGORY_LABELS[category]}</span>
                    <span className="tabular-nums text-[#556251]">{data.counts[category]}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className={MAP_FRAME}>
              <LeafletMap spots={data.spots} />
            </div>

            {data.placedCount === 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#d8e2d4] px-4 py-4 sm:px-5">
                <div>
                  <h2 className="font-display text-xl font-extrabold">No wins with a location yet</h2>
                  <p className="text-sm text-[#556251]">Add a location when you log a win to see it here.</p>
                </div>
                <Link href="/timeline" className={`inline-flex min-h-11 items-center rounded-full bg-[#2b4a27] px-5 font-bold text-white ${FOCUS}`}>
                  Log a win
                </Link>
              </div>
            )}
          </div>

          {data.placedCount > 0 && (
            <section aria-labelledby="map-list-heading" className="space-y-3">
              <h2 id="map-list-heading" className="font-display text-xl font-extrabold tracking-[-0.02em]">
                Wins on the map
              </h2>
              <ul className="divide-y divide-[#e2e9dd] rounded-[22px] border border-[#d8e2d4] bg-[#fdfdfb] px-4 sm:px-5">
                {data.spots.flatMap((spot) => spot.wins).map((win) => (
                  <li key={win.id} className="flex items-start gap-3 py-4">
                    <span aria-hidden="true" className="mt-1 size-3 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[win.category] }} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <span className="text-xs font-bold uppercase tracking-[0.08em] text-[#2b4a27]">{CATEGORY_LABELS[win.category]}</span>
                        <time dateTime={win.createdAt} className="text-xs text-[#556251]">
                          {new Date(win.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
                        </time>
                      </div>
                      <p className="mt-1 text-[15px] wrap-anywhere">{win.reflection}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.unplacedCount > 0 && (
            <p className="text-sm text-[#556251]">
              {data.unplacedCount} of your {data.placedCount + data.unplacedCount}{" "}
              {data.placedCount + data.unplacedCount === 1 ? "win" : "wins"} {data.unplacedCount === 1 ? "has" : "have"} no mappable location.
            </p>
          )}
        </>
      )}
    </section>
  );
}
