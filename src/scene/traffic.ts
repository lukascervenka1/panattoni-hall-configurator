/**
 * Nominální trasy dopravy před halou (čistá logika). `vehiclePose(v, t)` vzorkuje trasu;
 * skutečné hodiny, odstupy a přednost všech vozidel řídí společný `TrafficWorld`.
 *
 * - Projíždějící vozidla jedou v pravém pruhu po silnici (východ: +z strana, západ: −z strana).
 * - Přijíždějící vozidla odbočí na příjezd, zajedou do uličky parkoviště a do VOLNÉHO stání, postojí a vycouvají,
 *   odjedou na silnici a po pauze přijedou znovu. Brzdění a rozjezd jsou plynulé (zpomalování po celé dráze).
 * Vše je ilustrativní a deterministické (žádná náhoda za běhu), takže je testovatelné.
 */
import type { Rect, Stall, SurroundingsLayout } from "./layout";

export type Vec2 = [number, number];

export interface Path {
  pts: Vec2[];
  cum: number[];
  length: number;
}

/**
 * Zaoblí rohy lomené čáry kvadratickými oblouky a vzorkuje ji; opakované body se odstraní.
 * Počet vzorků roste s úhlem zatáčky (nejméně `samples`, jinak po ~4°), aby zatáčka nebyla hranatá.
 */
export function makePath(points: Vec2[], radius = 4, samples = 7): Path {
  const pts0 = points.filter((p, i) => i === 0 || Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]) > 1e-6);
  const out: Vec2[] = [pts0[0]!];
  for (let i = 1; i < pts0.length - 1; i++) {
    const a = pts0[i - 1]!;
    const b = pts0[i]!;
    const c = pts0[i + 1]!;
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const p1: Vec2 = [b[0] - ((b[0] - a[0]) / l1) * r, b[1] - ((b[1] - a[1]) / l1) * r];
    const p2: Vec2 = [b[0] + ((c[0] - b[0]) / l2) * r, b[1] + ((c[1] - b[1]) / l2) * r];
    const turn = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])));
    const n = Math.max(samples, Math.ceil(turn / (Math.PI / 45)));
    out.push(p1);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const u = 1 - t;
      out.push([u * u * p1[0] + 2 * u * t * b[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * b[1] + t * t * p2[1]]);
    }
    out.push(p2);
  }
  out.push(pts0[pts0.length - 1]!);
  const cum = [0];
  for (let i = 1; i < out.length; i++) cum.push(cum[i - 1]! + Math.hypot(out[i]![0] - out[i - 1]![0], out[i]![1] - out[i - 1]![1]));
  return { pts: out, cum, length: cum[cum.length - 1]! };
}

export function poseAt(path: Path, s: number): { x: number; z: number; heading: number } {
  const d = Math.min(Math.max(s, 0), path.length);
  const [x, z] = pointAt(path, d);
  return { x, z, heading: headingAt(path, d) };
}

function pointAt(path: Path, s: number): Vec2 {
  const d = Math.min(Math.max(s, 0), path.length);
  let lo = 0;
  let hi = path.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (path.cum[mid]! <= d) lo = mid;
    else hi = mid;
  }
  const a = path.pts[lo]!;
  const b = path.pts[Math.min(lo + 1, path.pts.length - 1)]!;
  const seg = Math.max(1e-9, path.cum[lo + 1]! - path.cum[lo]!);
  const t = Math.min(1, Math.max(0, (d - path.cum[lo]!) / seg));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/**
 * Natočení podle tečny dráhy (centrální rozdíl ±0,6 m), ne podle jednotlivé úsečky: vozidlo v oblouku zatáčí
 * plynule a nepřeskakuje mezi vzorky. Na koncích dráhy se rozdíl zkrátí na dostupnou délku.
 */
function headingAt(path: Path, d: number): number {
  const h = 0.6;
  const p0 = pointAt(path, d - h);
  const p1 = pointAt(path, d + h);
  return Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
}

/**
 * Jízdní profil po dráze: rychlost omezují cestovní rychlost, volitelný limit podle místa (areál), zatáčky
 * (boční zrychlení podle křivosti) a plynulý rozjezd a brzdění. Vozidlo tak před zatáčkou zpomalí a za ní
 * zrychlí, místo aby celou dráhu jelo jedním tempem.
 */
export interface DriveProfile {
  /** Doba jízdy po celé dráze (s). */
  duration: number;
  s: number[];
  v: number[];
  t: number[];
}

export function driveProfile(
  path: Path,
  o: { cruise: number; start?: number; end?: number; accel?: number; decel?: number; lateral?: number; cap?: (x: number, z: number) => number },
): DriveProfile {
  const n = Math.max(2, Math.ceil(path.length) + 1);
  const step = path.length / (n - 1);
  const accel = o.accel ?? 1.6;
  const decel = o.decel ?? 2;
  const lateral = o.lateral ?? 1.8;
  const s = Array.from({ length: n }, (_, i) => i * step);
  const heading = s.map((d) => headingAt(path, d));
  const v = s.map((d, i) => {
    let limit = o.cruise;
    if (o.cap) limit = Math.min(limit, o.cap(...pointAt(path, d)));
    if (i > 0 && i < n - 1 && step > 1e-9) {
      const turn = Math.abs(Math.atan2(Math.sin(heading[i + 1]! - heading[i - 1]!), Math.cos(heading[i + 1]! - heading[i - 1]!))) / 2;
      if (turn > 1e-4) limit = Math.min(limit, Math.sqrt((lateral * step) / turn));
    }
    return limit;
  });
  v[0] = Math.min(v[0]!, o.start ?? 0);
  v[n - 1] = Math.min(v[n - 1]!, o.end ?? 0);
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i]!, Math.sqrt(v[i - 1]! ** 2 + 2 * accel * step));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i]!, Math.sqrt(v[i + 1]! ** 2 + 2 * decel * step));
  const t = [0];
  for (let i = 1; i < n; i++) t.push(t[i - 1]! + (step > 1e-9 ? (2 * step) / Math.max(1e-6, v[i - 1]! + v[i]!) : 0));
  return { duration: t[n - 1]!, s, v, t };
}

/** Ujetá vzdálenost v čase `time` od začátku profilu (rovnoměrně zrychlený pohyb mezi vzorky). */
export function profileAt(p: DriveProfile, time: number): number {
  if (time <= 0) return 0;
  if (time >= p.duration) return p.s[p.s.length - 1]!;
  let lo = 0;
  let hi = p.t.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (p.t[mid]! <= time) lo = mid;
    else hi = mid;
  }
  const dt = p.t[lo + 1]! - p.t[lo]!;
  const tau = time - p.t[lo]!;
  const v0 = p.v[lo]!;
  const v1 = p.v[lo + 1]!;
  return Math.min(p.s[lo + 1]!, p.s[lo]! + v0 * tau + (dt > 1e-9 ? ((v1 - v0) / (2 * dt)) * tau * tau : 0));
}

export type VehicleKind = "car" | "van" | "truck";

export interface ThroughVehicle {
  mode: "through";
  path: Path;
  speed: number;
  gapS: number;
  offsetS: number;
}
export interface ParkerVehicle {
  mode: "parker";
  inPath: Path;
  /** Couvání ze stání obloukem od výjezdu: na konci vozidlo míří k výjezdu (žádné otáčení na místě). */
  revPath: Path;
  /** Jízda vpřed od místa obratu na silnici. */
  outPath: Path;
  inProfile: DriveProfile;
  revProfile: DriveProfile;
  outProfile: DriveProfile;
  tIn: number;
  dwell: number;
  tRev: number;
  tOut: number;
  gapS: number;
  offsetS: number;
  stall: Stall;
  /** Délka couvání (dráha `revPath`). */
  backOutM: number;
}
export type Vehicle = { id: number; kind: VehicleKind; color: number } & (ThroughVehicle | ParkerVehicle);

export interface VehiclePose {
  visible: boolean;
  x: number;
  z: number;
  /** Natočení kolem osy y (lokální +z vozidla míří vpřed). */
  rotY: number;
  /** Jede (ne stojí na parkovišti): rozsvěcí brzdová/obrysová světla jen při pohybu. */
  moving: boolean;
}

const COLORS = [0xe8eaed, 0x2f3640, 0x8a939e, 0x1a4a7a, 0xb8bec6, 0x5a6470, 0x7a1f26, 0xd9d4c4];

function rnd(i: number, k: number): number {
  let h = (i * 374761393 + k * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const ROAD_REACH = 330;

export function lanes(road: Rect) {
  const width = road.z1 - road.z0;
  return { east: road.z0 + width * 0.75, west: road.z0 + width * 0.25 };
}

/**
 * Pruhy příjezdu kolmého k silnici (příjezd na parkoviště, obslužná komunikace): jezdí se vpravo. Do areálu
 * (k −z) je pravý pruh na straně +x, ven (k +z) na straně −x.
 */
export function accessLanes(access: Rect) {
  const width = access.x1 - access.x0;
  return { inbound: access.x0 + width * 0.75, outbound: access.x0 + width * 0.25 };
}

export function buildTraffic(layout: SurroundingsLayout): Vehicle[] {
  const { road, driveway, parking } = layout;
  const lane = lanes(road);
  const xd = (driveway.x0 + driveway.x1) / 2;
  const out: Vehicle[] = [];
  let id = 0;

  // Projíždějící: 9 aut, dodávek a 2 kamiony.
  const throughN = 11;
  for (let i = 0; i < throughN; i++) {
    const eastbound = i % 2 === 0;
    const kind: VehicleKind = i % 5 === 4 ? "truck" : i % 4 === 3 ? "van" : "car";
    const z = eastbound ? lane.east : lane.west;
    const path = makePath(eastbound ? [[xd - ROAD_REACH, z], [xd + ROAD_REACH, z]] : [[xd + ROAD_REACH, z], [xd - ROAD_REACH, z]]);
    // One cruise speed and common period per lane: faster cars cannot catch and pass a trailer.
    const speed = 10;
    out.push({
      id: id++,
      kind,
      color: kind === "truck" ? 0xeef1f4 : COLORS[Math.floor(rnd(i, 2) * COLORS.length)]!,
      mode: "through",
      path,
      speed,
      gapS: 12,
      offsetS: Math.floor(i / 2) * 130 + (eastbound ? 25 : 80),
    });
  }

  // Přijíždějící na parkoviště: obsazují jen volná stání.
  const vacant = layout.stalls.filter((s) => !s.occupied && s.dynamic);
  const access = accessLanes(driveway);
  const parkers = Math.min(6, vacant.length);
  for (let i = 0; i < parkers; i++) {
    const stall = vacant[i]!;
    const fromWest = i % 2 === 0;
    const laneIn = fromWest ? lane.east : lane.west;
    const laneOut = fromWest ? lane.west : lane.east;
    const startX = fromWest ? xd - 170 : xd + 170;
    const endX = fromWest ? xd - 170 : xd + 170;
    const aisle = stall.aisleZ;
    const inPath = makePath(
      [
        [startX, laneIn],
        [access.inbound, laneIn],
        [access.inbound, road.z0 - 3],
        [access.inbound, parking.z1],
        [access.inbound, aisle],
        [stall.x, aisle],
        [stall.x, stall.z],
      ],
      5,
    );
    // Couvání obloukem od výjezdu: zadní část se stočí na opačnou stranu, než vozidlo pojede, takže na konci
    // couvání už míří k výjezdu a rozjede se vpřed bez otáčení.
    const dir = Math.sign(access.outbound - stall.x) || 1;
    const turnX = stall.x - dir * 6;
    const revPath = makePath([[stall.x, stall.z], [stall.x, aisle], [turnX, aisle]], 3.5);
    const outPath = makePath(
      [
        [turnX, aisle],
        [access.outbound, aisle],
        [access.outbound, parking.z1],
        [access.outbound, road.z0 - 3],
        [access.outbound, laneOut],
        [endX, laneOut],
      ],
      5,
    );
    // Na silnici cestovní rychlostí, na příjezdu a v parkovišti pomaleji; couvání krokem.
    const yard = (_x: number, z: number) => (z < road.z0 - 0.5 ? 5 : 10);
    const inProfile = driveProfile(inPath, { cruise: 10, start: 10, end: 0, cap: yard });
    const revProfile = driveProfile(revPath, { cruise: 1.8, accel: 0.9, decel: 0.9 });
    const outProfile = driveProfile(outPath, { cruise: 10, start: 0, end: 10, cap: yard });
    out.push({
      id: id++,
      kind: i % 3 === 2 ? "van" : "car",
      color: COLORS[Math.floor(rnd(i, 12) * COLORS.length)]!,
      mode: "parker",
      inPath,
      revPath,
      outPath,
      inProfile,
      revProfile,
      outProfile,
      tIn: inProfile.duration,
      dwell: 12 + rnd(i, 13) * 30,
      tRev: revProfile.duration,
      tOut: outProfile.duration,
      gapS: 8 + rnd(i, 14) * 40,
      offsetS: rnd(i, 15) * 160,
      stall,
      backOutM: revPath.length,
    });
  }
  return out;
}

export function vehiclePose(v: Vehicle, t: number): VehiclePose {
  if (v.mode === "through") {
    const cycleS = v.path.length + v.gapS * v.speed;
    const s = (((t * v.speed + v.offsetS) % cycleS) + cycleS) % cycleS;
    if (s > v.path.length) return { visible: false, x: 0, z: 0, rotY: 0, moving: false };
    const p = poseAt(v.path, s);
    return { visible: true, x: p.x, z: p.z, rotY: p.heading, moving: true };
  }
  const cycle = v.tIn + v.dwell + v.tRev + v.tOut + v.gapS;
  const u = (((t + v.offsetS) % cycle) + cycle) % cycle;
  if (u < v.tIn) {
    const p = poseAt(v.inPath, profileAt(v.inProfile, u));
    return { visible: true, x: p.x, z: p.z, rotY: p.heading, moving: true };
  }
  if (u < v.tIn + v.dwell) {
    const p = poseAt(v.inPath, v.inPath.length);
    return { visible: true, x: p.x, z: p.z, rotY: p.heading, moving: false };
  }
  if (u < v.tIn + v.dwell + v.tRev) {
    // Couvá: vozidlo míří opačně, než se pohybuje.
    const p = poseAt(v.revPath, profileAt(v.revProfile, u - v.tIn - v.dwell));
    return { visible: true, x: p.x, z: p.z, rotY: p.heading + Math.PI, moving: true };
  }
  if (u < v.tIn + v.dwell + v.tRev + v.tOut) {
    const p = poseAt(v.outPath, profileAt(v.outProfile, u - v.tIn - v.dwell - v.tRev));
    return { visible: true, x: p.x, z: p.z, rotY: p.heading, moving: true };
  }
  return { visible: false, x: 0, z: 0, rotY: 0, moving: false };
}
