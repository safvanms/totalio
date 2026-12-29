"use client";

import { useEffect, useMemo, useState } from "react";
import { geoMercator, geoPath, type GeoPermissibleObjects } from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { MapPin } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { Segmented } from "@/components/ui/select";
import { countryCentre, countryName, regionCentre, regionName } from "@/lib/geo-names";
import { cn } from "@/lib/utils";
import type { PlaceStat } from "@/lib/server/admin-stats";

/*
 * Admin → Insights → "Where people are": a map with one bubble per city (area = count)
 * and ranked lists by country, state and city. Two views: every account by the place of
 * its latest sign-in, or the sign-ins in the chosen range.
 *
 * The map draws land only, no country borders. Places come from the host's IP lookup
 * (approximate). Older rows have no map position: they go at their state's (India, Gulf)
 * or country's centre. Bubbles that would overlap at the current zoom are merged into one,
 * named by what its places share (a state, a country), with the parts in the tooltip.
 */

const nf = new Intl.NumberFormat("en-IN");
const W = 720;
const H = 420;

type View = "people" | "signins";
type ListBy = "country" | "region" | "city";
type Zoom = "fit" | "india" | "gulf" | "world";
interface Point {
  key: string;
  /** "Kochi, Kerala" */
  label: string;
  /** "Kochi" */
  name: string;
  /** "Kerala", "Dubai, United Arab Emirates" */
  area: string;
  country: string;
  lat: number;
  lon: number;
  people: number;
  signIns: number;
  /** No exact position saved: at the state's or the country's centre */
  approx: false | "region" | "country";
}
interface Cluster {
  key: string;
  x: number;
  y: number;
  people: number;
  signIns: number;
  members: Point[];
}

const cityLabel = (p: PlaceStat) => {
  const area = p.country === "IN" ? regionName(p.country, p.region) : countryName(p.country);
  return p.city ? `${p.city}, ${area}` : p.region ? regionName(p.country, p.region) : countryName(p.country);
};

/** Map points: exact positions, else the state's centre, else the country's; the same spot is merged. */
function toPoints(places: PlaceStat[], view: View): { points: Point[]; offMap: number } {
  const byKey = new Map<string, Point>();
  let offMap = 0;
  for (const p of places) {
    let lat = p.lat;
    let lon = p.lon;
    let approx: Point["approx"] = false;
    if (lat == null || lon == null) {
      const c = regionCentre(p.country, p.region) ?? countryCentre(p.country);
      if (!c) {
        offMap += view === "people" ? p.people : p.signIns;
        continue;
      }
      approx = regionCentre(p.country, p.region) ? "region" : "country";
      [lat, lon] = c;
    }
    const country = countryName(p.country);
    const area = p.region ? regionName(p.country, p.region) : country;
    const areaShort = area.endsWith(`, ${country}`) ? area.slice(0, -country.length - 2) : area.replace(/ \(region unknown\)$/, "");
    const key = `${lat.toFixed(1)},${lon.toFixed(1)}`;
    const cur = byKey.get(key);
    if (cur) {
      cur.people += p.people;
      cur.signIns += p.signIns;
      if (approx) cur.approx = approx;
    } else {
      const label = approx === "country" ? country : approx ? area : cityLabel(p);
      const name = approx === "country" ? country : approx ? areaShort : p.city || areaShort;
      byKey.set(key, { key, label, name, area, country, lat, lon, people: p.people, signIns: p.signIns, approx });
    }
  }
  return { points: [...byKey.values()], offMap };
}

/** A merged bubble's name: what all its places share (one city, a state, a country), else the biggest "+ n". */
function clusterName(c: Cluster): string {
  const m = c.members;
  if (m.length === 1) return m[0].name;
  if (m.every((p) => p.area === m[0].area && p.approx !== "country")) return m[0].area.split(",")[0];
  if (m.every((p) => p.country === m[0].country)) return m[0].country;
  return `${m[0].name} +${m.length - 1}`;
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

const ZOOMS: { value: Zoom; label: string }[] = [
  { value: "fit", label: "Fit" },
  { value: "india", label: "India" },
  { value: "gulf", label: "Gulf" },
  { value: "world", label: "World" },
];

function WorldMap({ points, view }: { points: Point[]; view: View }) {
  const land = useLand();
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [hover, setHover] = useState<string | null>(null);
  const value = (p: { people: number; signIns: number }) => (view === "people" ? p.people : p.signIns);
  const shown = useMemo(() => {
    const v = (p: Point) => (view === "people" ? p.people : p.signIns);
    return points.filter((p) => v(p) > 0).sort((a, b) => v(b) - v(a));
  }, [points, view]);

  const { path, clusters, top } = useMemo(() => {
    const v = (p: { people: number; signIns: number }) => (view === "people" ? p.people : p.signIns);
    const proj = geoMercator();
    const fit = (x0: number, y0: number, x1: number, y1: number, pad = 16) =>
      proj.fitExtent([[pad, pad], [W - pad, H - pad]], { type: "MultiPoint", coordinates: [[x0, y0], [x1, y1]] } as GeoPermissibleObjects);
    if (zoom === "world" || !shown.length) {
      // Everything but Antarctica.
      fit(-179.9, -56, 179.9, 75, 8);
    } else if (zoom === "india") {
      fit(68, 6.5, 97.5, 35.5);
    } else if (zoom === "gulf") {
      fit(38, 15.5, 60.5, 31.5);
    } else {
      // Around the bubbles, at least ~16° × 11° (one city alone isn't a pin-prick).
      const lats = shown.map((p) => p.lat);
      const lons = shown.map((p) => p.lon);
      let [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
      const padX = Math.max(8 - (x1 - x0) / 2, (x1 - x0) * 0.1);
      const padY = Math.max(5.5 - (y1 - y0) / 2, (y1 - y0) * 0.12);
      [x0, x1, y0, y1] = [Math.max(-179.9, x0 - padX), Math.min(179.9, x1 + padX), Math.max(-58, y0 - padY), Math.min(78, y1 + padY)];
      fit(x0, y0, x1, y1, 24);
    }

    // Merge bubbles that would overlap at this zoom, biggest first; a merged bubble stays
    // where its biggest place is.
    const top0 = v(shown[0] ?? { people: 1, signIns: 1 }) || 1;
    const r0 = (n: number) => 5 + 17 * Math.sqrt(n / top0);
    const out: Cluster[] = [];
    for (const p of shown) {
      const [x, y] = proj([p.lon, p.lat]) ?? [-999, -999];
      if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue; // off this view (India / Gulf zoom)
      const near = out.find((c) => Math.hypot(c.x - x, c.y - y) < (r0(v(c)) + r0(v(p))) * 0.8);
      if (near) {
        near.people += p.people;
        near.signIns += p.signIns;
        near.members.push(p);
      } else {
        out.push({ key: p.key, x, y, people: p.people, signIns: p.signIns, members: [p] });
      }
    }
    out.sort((a, b) => v(b) - v(a));
    return { path: geoPath(proj), clusters: out, top: v(out[0] ?? { people: 1, signIns: 1 }) || 1 };
  }, [zoom, shown, view]);

  const radius = (n: number) => 5 + 19 * Math.sqrt(n / top);
  const hiddenByZoom = shown.length > 0 && clusters.reduce((s, c) => s + c.members.length, 0) < shown.length;

  // Names for the biggest bubbles, where the name has room: the count goes inside a bubble
  // that fits it, else after the name.
  const labels: { c: Cluster; x: number; y: number; anchor: "middle" | "start" | "end"; text: string; box: [number, number, number, number] }[] = [];
  const boxes: [number, number, number, number][] = clusters.map((c) => {
    const r = radius(value(c));
    return [c.x - r, c.y - r, c.x + r, c.y + r];
  });
  for (const c of clusters.slice(0, 20)) {
    if (labels.length >= 10) break;
    const r = radius(value(c));
    const inside = r >= 12;
    const text = inside ? clusterName(c) : `${clusterName(c)} · ${nf.format(value(c))}`;
    const w = text.length * 6.6 + 6;
    const self = boxes[clusters.indexOf(c)];
    const taken = [...boxes.filter((b) => b !== self), ...labels.map((l) => l.box)];
    // Above the bubble, else below, else to its right or left.
    const spots: { x: number; y: number; anchor: "middle" | "start" | "end"; box: [number, number, number, number] }[] = [
      { x: c.x, y: c.y - r - 5, anchor: "middle", box: [c.x - w / 2, c.y - r - 17, c.x + w / 2, c.y - r - 3] },
      { x: c.x, y: c.y + r + 14, anchor: "middle", box: [c.x - w / 2, c.y + r + 2, c.x + w / 2, c.y + r + 16] },
      { x: c.x + r + 5, y: c.y + 4, anchor: "start", box: [c.x + r + 3, c.y - 8, c.x + r + 5 + w, c.y + 6] },
      { x: c.x - r - 5, y: c.y + 4, anchor: "end", box: [c.x - r - 5 - w, c.y - 8, c.x - r - 3, c.y + 6] },
    ];
    const spot = spots.find(
      ({ box }) => box[0] >= 2 && box[2] <= W - 2 && box[1] >= 2 && box[3] <= H - 18 && !taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]),
    );
    if (spot) labels.push({ c, text, ...spot });
  }

  const hovered = clusters.find((c) => c.key === hover) ?? null;
  const unit = view === "people" ? "people" : "sign-ins";
  const describe = (p: { people: number; signIns: number }) =>
    view === "people"
      ? `${nf.format(p.people)} ${p.people === 1 ? "person" : "people"}`
      : `${nf.format(p.signIns)} sign-in${p.signIns === 1 ? "" : "s"} · ${nf.format(p.people)} ${p.people === 1 ? "person" : "people"}`;

  return (
    <div className="relative min-w-0 overflow-hidden rounded-xl bg-muted/40 ring-1 ring-inset ring-border">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={clusters.length ? `Map: ${clusters.slice(0, 8).map((c) => `${clusterName(c)} ${value(c)} ${unit}`).join(", ")}` : "Map: no places yet"}
        onMouseLeave={() => setHover(null)}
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
        {[...clusters].reverse().map((c) => {
          const r = radius(value(c));
          return (
            <g key={c.key} onMouseEnter={() => setHover(c.key)} className="cursor-default">
              {/* A bigger, invisible hit area for the small bubbles */}
              <circle cx={c.x} cy={c.y} r={Math.max(r, 12)} fill="transparent" />
              <circle
                cx={c.x}
                cy={c.y}
                r={hover === c.key ? r + 2 : r}
                className="stroke-card transition-[r,fill-opacity] duration-150"
                fill="var(--s1)"
                fillOpacity={hover && hover !== c.key ? 0.4 : 0.9}
                strokeWidth={2}
              />
              {r >= 12 && (
                <text x={c.x} y={c.y} dy="0.35em" textAnchor="middle" className="pointer-events-none fill-white font-semibold tabular-nums" style={{ fontSize: Math.min(15, Math.max(10, r * 0.55)) }}>
                  {nf.format(value(c))}
                </text>
              )}
            </g>
          );
        })}
        {labels.map(({ c, x, y, anchor, text }) => (
          <text
            key={`l-${c.key}`}
            x={x}
            y={y}
            textAnchor={anchor}
            className="pointer-events-none fill-foreground stroke-card text-[12px] font-semibold"
            strokeWidth={3}
            paintOrder="stroke"
          >
            {text}
          </text>
        ))}
      </svg>

      {hovered && (
        <div
          className={cn(
            "pointer-events-none absolute z-10 w-max max-w-[240px] rounded-lg border bg-popover px-2.5 py-2 text-xs shadow-md",
            hovered.y < H * 0.4 ? "translate-y-3" : "-translate-y-full",
            hovered.x < W * 0.25 ? "" : hovered.x > W * 0.75 ? "-translate-x-full" : "-translate-x-1/2",
          )}
          style={{
            left: `${(hovered.x / W) * 100}%`,
            top: hovered.y < H * 0.4 ? `calc(${(hovered.y / H) * 100}% + ${radius(value(hovered))}px)` : `calc(${(hovered.y / H) * 100}% - ${radius(value(hovered)) + 8}px)`,
          }}
        >
          <p className="flex items-center gap-1 font-semibold">
            <MapPin className="h-3 w-3 shrink-0 text-muted-foreground" /> {hovered.members.length === 1 ? hovered.members[0].label : clusterName(hovered)}
          </p>
          <p className="tabular mt-0.5 text-muted-foreground">{describe(hovered)}</p>
          {hovered.members.length > 1 && (
            <ul className="mt-1.5 space-y-0.5 border-t pt-1.5">
              {hovered.members.slice(0, 6).map((p) => (
                <li key={p.key} className="flex justify-between gap-3">
                  <span className="truncate">{p.label}</span>
                  <span className="tabular shrink-0 font-medium">{nf.format(value(p))}</span>
                </li>
              ))}
              {hovered.members.length > 6 && <li className="text-muted-foreground">+{hovered.members.length - 6} more</li>}
            </ul>
          )}
          {hovered.members.some((p) => p.approx) && (
            <p className="mt-1 text-[10.5px] text-muted-foreground">
              {hovered.members.length === 1
                ? `Shown at the ${hovered.members[0].approx === "country" ? "country" : "state"}'s centre (no exact position saved)`
                : "Some places are at their state's or country's centre"}
            </p>
          )}
        </div>
      )}

      <div className="absolute right-2 top-2 inline-flex rounded-md border bg-background/90 p-0.5 shadow-sm" role="group" aria-label="Map zoom">
        {ZOOMS.map((z) => (
          <button
            key={z.value}
            type="button"
            onClick={() => {
              setZoom(z.value);
              setHover(null);
            }}
            aria-pressed={zoom === z.value}
            className={cn(
              "rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
              zoom === z.value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {z.label}
          </button>
        ))}
      </div>
      {shown.length > 0 && (
        <p className="pointer-events-none absolute bottom-2 left-3 text-[10.5px] text-muted-foreground">
          Bubble size = {unit}. Nearby places are merged; hover for the parts.
          {hiddenByZoom && " Some places are outside this view."}
        </p>
      )}
      {!shown.length && land && (
        <p className="absolute inset-x-0 bottom-3 text-center text-xs text-muted-foreground">No places to show yet. New sign-ins appear here.</p>
      )}
    </div>
  );
}
