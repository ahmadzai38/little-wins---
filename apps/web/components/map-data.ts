// Pure map data shaping (docs/specs/map/map.md): which wins are plotted, how
// many have no location, legend counts, and grouping wins that share a spot.
import { CATEGORY_COLORS, CATEGORY_ORDER, isCategory, type Category } from "./category-colors";

export type MapWin = {
  id: string;
  reflection: string;
  audioUrl?: string | null;
  category: string;
  createdAt: string;
  latitude: number | null;
  longitude: number | null;
};

export type PlacedWin = MapWin & { latitude: number; longitude: number; category: Category };

export type MapSpot = { key: string; latitude: number; longitude: number; wins: PlacedWin[] };

export type MapData = {
  spots: MapSpot[];
  placedCount: number;
  unplacedCount: number;
  counts: Record<Category, number>;
};

function isPlaced(win: MapWin): win is PlacedWin {
  return (
    typeof win.latitude === "number" && Math.abs(win.latitude) <= 90 &&
    typeof win.longitude === "number" && Math.abs(win.longitude) <= 180 &&
    isCategory(win.category)
  );
}

// Coordinates that round to the same five decimal places share one dot.
function spotKey(win: PlacedWin) {
  return `${win.latitude.toFixed(5)},${win.longitude.toFixed(5)}`;
}

export function shapeMapData(wins: MapWin[]): MapData {
  const counts = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, 0])) as Record<Category, number>;
  const spots = new Map<string, MapSpot>();
  let placedCount = 0;

  for (const win of wins) {
    if (!isPlaced(win)) continue;
    const displayedWin = win.audioUrl && !win.reflection ? { ...win, reflection: "Voice win" } : win;
    placedCount += 1;
    counts[win.category] += 1;
    const key = spotKey(win);
    const spot = spots.get(key);
    if (spot) spot.wins.push(displayedWin);
    else spots.set(key, { key, latitude: win.latitude, longitude: win.longitude, wins: [displayedWin] });
  }

  return { spots: [...spots.values()], placedCount, unplacedCount: wins.length - placedCount, counts };
}

// A spot's fill: its category color, or equal slices per win when categories mix.
export function spotFill(spot: MapSpot): string {
  const colors = spot.wins.map((win) => CATEGORY_COLORS[win.category]);
  if (new Set(colors).size === 1) return colors[0];
  const slice = 100 / colors.length;
  const stops = colors.map((color, i) => `${color} ${i * slice}% ${(i + 1) * slice}%`);
  return `conic-gradient(${stops.join(", ")})`;
}
