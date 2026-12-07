/**
 * Poloha haly na mapě (verze 2, krok Lokalita). Čisté výpočty bez MapLibre a Three.js.
 *
 * Souřadnice scény: osa x je podélná osa haly natočená na azimut `bearingDeg` (od severu po směru hodinových
 * ručiček), osa z míří k čelní fasádě (o 90° dál po směru hodinových ručiček). Při azimutu 90° tedy x = východ
 * a z = jih (čelo haly se vstupem do administrativy je na jihu).
 *
 * Převod metrů na stupně je lokální (tečná rovina kolem středu haly) se vzorci pro elipsoid WGS84:
 * na vzdálenost do 1 km je chyba v řádu centimetrů.
 */
import type { HallConfig } from "@/configurator/schema/config";

export type SiteLocation = NonNullable<HallConfig["site"]["location"]>;
export interface LngLat {
  lon: number;
  lat: number;
}

/** Výchozí azimut nově umístěné haly: podélně východ–západ, čelo k jihu. */
export const DEFAULT_BEARING_DEG = 90;

/** Hrubé hranice ČR: mimo ně ortofoto ČÚZK není k dispozici. */
export const CZ_BOUNDS = { minLat: 48.5, maxLat: 51.1, minLon: 12.0, maxLon: 18.9 } as const;

export function insideCzechia(p: LngLat): boolean {
  return p.lat >= CZ_BOUNDS.minLat && p.lat <= CZ_BOUNDS.maxLat && p.lon >= CZ_BOUNDS.minLon && p.lon <= CZ_BOUNDS.maxLon;
}

export function metersPerDegree(latDeg: number): { lat: number; lon: number } {
  const f = (latDeg * Math.PI) / 180;
  return {
    lat: 111132.92 - 559.82 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f),
    lon: 111412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f),
  };
}

export function normalizeBearing(deg: number): number {
  const d = ((deg % 360) + 360) % 360;
  return Math.round(d * 10) / 10;
}

/** Bod scény (x, z v metrech od středu haly) na zeměpisné souřadnice. */
export function sceneToLngLat(loc: SiteLocation, x: number, z: number): LngLat {
  const t = (loc.bearingDeg * Math.PI) / 180;
  const east = x * Math.sin(t) + z * Math.cos(t);
  const north = x * Math.cos(t) - z * Math.sin(t);
  const m = metersPerDegree(loc.lat);
  return { lon: loc.lon + east / m.lon, lat: loc.lat + north / m.lat };
}

/** Opačný převod (pro testy a kontrolu vzdáleností). */
export function lngLatToScene(loc: SiteLocation, p: LngLat): { x: number; z: number } {
  const m = metersPerDegree(loc.lat);
  const east = (p.lon - loc.lon) * m.lon;
  const north = (p.lat - loc.lat) * m.lat;
  const t = (loc.bearingDeg * Math.PI) / 180;
  return { x: east * Math.sin(t) + north * Math.cos(t), z: east * Math.cos(t) - north * Math.sin(t) };
}

/** Obrys půdorysu haly ve scéně (obdélník, nebo L s výřezem v pravém předním rohu), proti směru hodinových ručiček shora. */
export function footprintOutline(dimensions: HallConfig["dimensions"]): Array<[number, number]> {
  const { lengthM: L, widthM: W } = dimensions;
  const nx = dimensions.shape === "L" ? dimensions.notchLengthM : 0;
  const nz = dimensions.shape === "L" ? dimensions.notchWidthM : 0;
  if (nx <= 0 || nz <= 0) return [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2]];
  return [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2 - nz], [L / 2 - nx, W / 2 - nz], [L / 2 - nx, W / 2], [-L / 2, W / 2]];
}

/** Uzavřený prstenec [lon, lat] pro GeoJSON. */
export function ringToLngLat(loc: SiteLocation, ring: Array<[number, number]>): Array<[number, number]> {
  const out = ring.map(([x, z]) => {
    const p = sceneToLngLat(loc, x, z);
    return [p.lon, p.lat] as [number, number];
  });
  return [...out, out[0]!];
}

/** Obdélník ve scéně jako prstenec (pro obrys areálu). */
export function rectRing(r: { x0: number; x1: number; z0: number; z1: number }): Array<[number, number]> {
  return [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
}

/**
 * Souřadnice z textu: "49.1234, 16.5678", "49,1234 16,5678" nebo "49.1234N, 16.5678E" (jak je zkopíruje Mapy.cz
 * nebo GPS). Vrací null, pokud zápis není jednoznačný nebo je mimo rozsah.
 */
export function parseCoordinates(text: string): LngLat | null {
  const cleaned = text.trim().replace(/°/g, "").toUpperCase();
  const m = cleaned.match(/^(-?\d{1,2}(?:[.,]\d+)?)\s*([NS])?\s*[,;\s]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*([EW])?$/);
  if (!m) return null;
  let lat = Number(m[1]!.replace(",", "."));
  let lon = Number(m[3]!.replace(",", "."));
  if (m[2] === "S") lat = -lat;
  if (m[4] === "W") lon = -lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

/* ------------------------------------------------------------------ ortofoto ČÚZK */

/** Ortofoto ČR (ČÚZK), Web Mercator. Otevřená data CC BY 4.0, uvádí se „© ČÚZK“ (docs/SITE.md). */
export const ORTHOPHOTO = {
  service: "https://ags.cuzk.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer",
  attribution: "© ČÚZK",
  maxZoom: 20,
} as const;

export const orthophotoTiles = `${ORTHOPHOTO.service}/tile/{z}/{y}/{x}`;

const EARTH_RADIUS = 6378137;

/** Čtverec o straně `sizeM` metrů na zemi kolem bodu, v souřadnicích Web Mercator (EPSG:3857). */
export function mercatorBBox(p: LngLat, sizeM: number): [number, number, number, number] {
  const mx = (EARTH_RADIUS * p.lon * Math.PI) / 180;
  const my = EARTH_RADIUS * Math.log(Math.tan(Math.PI / 4 + (p.lat * Math.PI) / 360));
  // Měřítko Mercatoru roste s 1 / cos(φ): metr na zemi je v projekci delší.
  const half = sizeM / 2 / Math.cos((p.lat * Math.PI) / 180);
  return [mx - half, my - half, mx + half, my + half];
}

/** Výřez ortofota pro texturu pod halou: sever nahoře, čtverec `sizeM` × `sizeM` metrů. */
export function orthophotoImageUrl(p: LngLat, sizeM: number, px = 2048): string {
  const bbox = mercatorBBox(p, sizeM).map((v) => v.toFixed(2)).join(",");
  return `${ORTHOPHOTO.service}/export?bbox=${bbox}&bboxSR=3857&imageSR=3857&size=${px},${px}&format=jpg&f=image`;
}

/** Velikost výřezu: hala s areálem a okolím, nejméně 500 m a nejvýše 1600 m. */
export function orthophotoSizeM(dimensions: HallConfig["dimensions"]): number {
  const span = Math.max(dimensions.lengthM, dimensions.widthM);
  return Math.min(1600, Math.max(500, Math.round((span * 4 + 200) / 50) * 50));
}

/** Natočení textury ve scéně (rotace kolem osy y), aby sever snímku mířil na skutečný sever. */
export function orthophotoRotationY(bearingDeg: number): number {
  return ((bearingDeg - 90) * Math.PI) / 180;
}
