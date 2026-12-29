"use client";

import { useEffect, useMemo, useState } from "react";
import { geoMercator, geoPath, type GeoPermissibleObjects } from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { Maximize2, Minimize2, MapPin } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { Segmented } from "@/components/ui/select";
import { countryName, regionCentre, regionName } from "@/lib/geo-names";
import type { PlaceStat } from "@/lib/server/admin-stats";

/*
 * Admin → Insights → "Where people are": a map with one bubble per city (area = count)
 * and ranked lists by country, state and city. Two views: every account by the place of
 * its latest sign-in, or the sign-ins in the chosen range.
 *
 * The map draws land only, no country borders. Places come from the host's IP lookup
 * (approximate). Older rows have no map position: Indian ones go at their state's
 * centre, others stay in the lists only.
 */

const nf = new Intl.NumberFormat("en-IN");
const W = 720;
const H = 420;

type View = "people" | "signins";
type ListBy = "country" | "region" | "city";
interface Point {
  key: string;
  label: string;
  lat: number;
  lon: number;
  people: number;
  signIns: number;
  /** At the state's centre (no exact position saved) */
  approx: boolean;
}

const cityLabel = (p: PlaceStat) => {
  const area = p.country === "IN" ? regionName(p.country, p.region) : countryName(p.country);
  return p.city ? `${p.city}, ${area}` : p.region ? regionName(p.country, p.region) : countryName(p.country);
};

/** Map points: exact positions, else the Indian state's centre; the same spot is merged. */
function toPoints(places: PlaceStat[], view: View): { points: Point[]; offMap: number } {
  const byKey = new Map<string, Point>();
  let offMap = 0;
  for (const p of places) {
    let lat = p.lat;
    let lon = p.lon;
    let approx = false;
    if (lat == null || lon == null) {
      const c = regionCentre(p.country, p.region);
      if (!c) {
        offMap += view === "people" ? p.people : p.signIns;
        continue;
      }
      [lat, lon] = c;
      approx = true;
    }
    const key = `${lat.toFixed(1)},${lon.toFixed(1)}`;
    const cur = byKey.get(key);
    if (cur) {
      cur.people += p.people;
      cur.signIns += p.signIns;
      if (approx) cur.label = regionName(p.country, p.region);
    } else {
      byKey.set(key, { key, label: approx ? regionName(p.country, p.region) : cityLabel(p), lat, lon, people: p.people, signIns: p.signIns, approx });
    }
  }
  return { points: [...byKey.values()], offMap };
}

function group(places: PlaceStat[], by: ListBy, view: View) {
  const m = new Map<string, number>();
  for (const p of places) {
    const label = by === "country" ? countryName(p.country) : by === "region" ? regionName(p.country, p.region) : cityLabel(p);
    m.set(label, (m.get(label) ?? 0) + (view === "people" ? p.people : p.signIns));
  }
  return [...m.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}

let landCache: FeatureCollection | null = null;
/** The world's land (Natural Earth 1:110m), loaded once when the map first shows. */
function useLand() {
  const [land, setLand] = useState<FeatureCollection | null>(landCache);
  useEffect(() => {
    if (landCache) return;
    let alive = true;
    import("world-atlas/land-110m.json").then((m) => {
      const topo = (m.default ?? m) as unknown as Topology<{ land: GeometryCollection }>;
      const f = feature(topo, topo.objects.land) as FeatureCollection | Feature;
      landCache = f.type === "FeatureCollection" ? f : { type: "FeatureCollection", features: [f] };
      if (alive) setLand(landCache);
    });
    return () => {
      alive = false;
    };
  }, []);
  return land;
}

export function PlacesCard({ peoplePlaces, signInPlaces, unknown, rangeLabel }: {
  peoplePlaces: PlaceStat[];
  signInPlaces: PlaceStat[];
  unknown: { people: number; signIns: number };
  rangeLabel: string;
}) {
  const [view, setView] = useState<View>("people");
  const [by, setBy] = useState<ListBy>("region");
  const places = view === "people" ? peoplePlaces : signInPlaces;
  const { points, offMap } = useMemo(() => toPoints(places, view), [places, view]);
  const rows = useMemo(() => group(places, by, view), [places, by, view]);
  const total = rows.reduce((s, [, v]) => s + v, 0);
  const max = rows[0]?.[1] ?? 0;
  const unit = view === "people" ? "people" : "sign-ins";
  const missing = view === "people" ? unknown.people : unknown.signIns;

  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Where people are</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {view === "people" ? "Every account, by the place of its latest sign-in (all time)" : `Sign-ins ${rangeLabel}, by place`}. Approximate, from the IP address.
          </p>
        </div>
        <Segmented
          value={view}
          onChange={(v) => setView(v as View)}
          ariaLabel="What to count"
          options={[
            { value: "people", label: "People" },
            { value: "signins", label: "Sign-ins in range" },
          ]}
        />
      </div>

      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <WorldMap points={points} view={view} />

        <div className="min-w-0">
          <Segmented
            value={by}
            onChange={(v) => setBy(v as ListBy)}
            ariaLabel="Group by"
            options={[
              { value: "country", label: "Countries" },
              { value: "region", label: "States" },
              { value: "city", label: "Cities" },
            ]}
          />
          {!rows.length ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No places known yet</p>
          ) : (
            <ul className="mt-3 max-h-[340px] space-y-2.5 overflow-y-auto pr-1 scrollbar-thin">
              {rows.slice(0, 60).map(([label, v]) => (
                <li key={label} title={`${label}: ${nf.format(v)} ${unit} (${Math.round((v / total) * 100)}%)`}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate font-medium">{label}</span>
                    <span className="tabular shrink-0 text-muted-foreground">
                      <span className="font-semibold text-foreground">{nf.format(v)}</span> · {Math.round((v / total) * 100)}%
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-[var(--s1)]" style={{ width: `${Math.max(2, (v / max) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {(missing > 0 || offMap > 0) && (
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              {missing > 0 && <>{nf.format(missing)} {unit} with no known place (before places were saved, or local testing). </>}
              {offMap > 0 && <>{nf.format(offMap)} {unit} are in the list but not on the map (no map position saved for them yet).</>}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}

function WorldMap({ points, view }: { points: Point[]; view: View }) {
  const land = useLand();
  const [world, setWorld] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const value = (p: Point) => (view === "people" ? p.people : p.signIns);
  const shown = useMemo(() => {
    const v = (p: Point) => (view === "people" ? p.people : p.signIns);
    return points.filter((p) => v(p) > 0).sort((a, b) => v(b) - v(a));
  }, [points, view]);

  const { path, project } = useMemo(() => {
    const proj = geoMercator();
    if (world || !shown.length) {
      // Everything but Antarctica.
      proj.fitExtent([[8, 8], [W - 8, H - 8]], { type: "MultiPoint", coordinates: [[-179.9, 75], [179.9, -56]] } as GeoPermissibleObjects);
    } else {
      // Around the bubbles, at least ~12° × 9° wide (one city alone isn't a pin-prick).
      const lats = shown.map((p) => p.lat);
      const lons = shown.map((p) => p.lon);
      let [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
      const padX = Math.max(6 - (x1 - x0) / 2, (x1 - x0) * 0.12);
      const padY = Math.max(4.5 - (y1 - y0) / 2, (y1 - y0) * 0.12);
      [x0, x1, y0, y1] = [x0 - padX, x1 + padX, Math.max(-60, y0 - padY), Math.min(80, y1 + padY)];
      proj.fitExtent([[16, 16], [W - 16, H - 16]], { type: "MultiPoint", coordinates: [[x0, y0], [x1, y1]] } as GeoPermissibleObjects);
    }
    return { path: geoPath(proj), project: (p: Point) => proj([p.lon, p.lat]) ?? [0, 0] };
  }, [world, shown]);

  const top = value(shown[0] ?? ({ people: 0, signIns: 0 } as Point)) || 1;
  const radius = (v: number) => 4 + 18 * Math.sqrt(v / top);
  const labels: { p: Point; x: number; y: number }[] = [];
  const boxes: [number, number, number, number][] = [];
  for (const p of shown.slice(0, 8)) {
    if (labels.length >= 3) break;
    const [cx, cy] = project(p);
    const y = cy - radius(value(p)) - 5;
    const w = p.label.split(",")[0].length * 7 + 6;
    const box: [number, number, number, number] = [cx - w / 2, y - 13, cx + w / 2, y + 3];
    if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
    boxes.push(box);
    labels.push({ p, x: cx, y });
  }
  const hovered = shown.find((p) => p.key === hover) ?? null;
  const hp = hovered ? project(hovered) : null;
  const unit = view === "people" ? "people" : "sign-ins";
  const describe = (p: Point) => (view === "people" ? `${nf.format(p.people)} ${p.people === 1 ? "person" : "people"}` : `${nf.format(p.signIns)} sign-ins · ${nf.format(p.people)} ${p.people === 1 ? "person" : "people"}`);

  return (
    <div className="relative min-w-0 overflow-hidden rounded-xl bg-muted/40 ring-1 ring-inset ring-border">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={shown.length ? `Map: ${shown.slice(0, 8).map((p) => `${p.label} ${value(p)} ${unit}`).join(", ")}` : "Map: no places yet"}
      >
        {land ? (
          <g>
            {land.features.map((f: Feature<Geometry>, i: number) => (
              <path key={i} d={path(f) ?? undefined} className="fill-muted stroke-border" strokeWidth={0.6} />
            ))}
          </g>
        ) : (
          <text x={W / 2} y={H / 2} textAnchor="middle" className="fill-muted-foreground text-[13px]">
            Loading map…
          </text>
        )}
        {[...shown].reverse().map((p) => {
          const [x, y] = project(p);
          const r = radius(value(p));
          return (
            <circle
              key={p.key}
              cx={x}
              cy={y}
              r={hover === p.key ? r + 2 : r}
              className="cursor-default stroke-card transition-[r] duration-150"
              fill="var(--s1)"
              fillOpacity={hover && hover !== p.key ? 0.35 : 0.8}
              strokeWidth={2}
              onMouseEnter={() => setHover(p.key)}
              onMouseLeave={() => setHover(null)}
            >
              <title>{`${p.label}: ${describe(p)}${p.approx ? " (state centre)" : ""}`}</title>
            </circle>
          );
        })}
        {/* Up to 3 of the biggest places are named, where the name has room; the rest on hover and in the list. */}
        {labels.map(({ p, x, y }) => {
          return (
            <text
              key={`l-${p.key}`}
              x={x}
              y={y}
              textAnchor="middle"
              className="pointer-events-none fill-foreground stroke-card text-[12px] font-semibold"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {p.label.split(",")[0]}
            </text>
          );
        })}
      </svg>

      {hovered && hp && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border bg-popover px-2.5 py-1.5 text-xs shadow-md"
          style={{ left: `${(hp[0] / W) * 100}%`, top: `calc(${(hp[1] / H) * 100}% - ${radius(value(hovered)) + 8}px)` }}
        >
          <p className="flex items-center gap-1 font-semibold">
            <MapPin className="h-3 w-3 text-muted-foreground" /> {hovered.label}
          </p>
          <p className="tabular mt-0.5 text-muted-foreground">{describe(hovered)}</p>
          {hovered.approx && <p className="mt-0.5 text-[10.5px] text-muted-foreground">Shown at the state&apos;s centre</p>}
        </div>
      )}

      <button
        type="button"
        onClick={() => setWorld((w) => !w)}
        className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md border bg-background/90 px-2 py-1 text-[11px] font-medium text-muted-foreground shadow-sm hover:text-foreground"
        aria-pressed={world}
      >
        {world ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
        {world ? "Zoom to people" : "Whole world"}
      </button>
      {!shown.length && land && (
        <p className="absolute inset-x-0 bottom-3 text-center text-xs text-muted-foreground">No places to show yet. New sign-ins appear here.</p>
      )}
    </div>
  );
}
