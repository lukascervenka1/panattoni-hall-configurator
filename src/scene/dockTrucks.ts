/**
 * Kamiony u nakládacích doků (čistá logika bez Reactu a Three.js). Poloha kamionu je funkcí času: `dockTruckPose(t, live)`.
 *
 * Cyklus jednoho kamionu: přijede po hlavní silnici, odbočí na účelovou komunikaci vedle haly, projede po vnějším pruhu
 * manipulační plochy, zastaví za svým dokem a couvá do doku. Po vyložení popojede dopředu, vyjede vnitřním pruhem
 * a odjede zpět na silnici. Příjezd a odjezd mají vlastní pruhy, takže se kamiony na ploše nepotkají.
 * Ilustrace provozu, ne dopravní návrh ani harmonogram nakládky. Vše je deterministické.
 */
import type { SurroundingsLayout } from "./layout";
import { accessLanes, driveProfile, lanes, makePath, poseAt, profileAt, type DriveProfile, type Path } from "./traffic";

export const DOCK_TRUCK = {
  /** Poloviční délka a šířka tělesa soupravy (návěs + tahač). */
  halfLengthM: 8.6,
  halfWidthM: 1.3,
  /** Střed zaparkovaného kamionu je 8,7 m od fasády, ať zadek návěsu končí u doku (nebo u nakládacího domu). */
  centerFromWallM: 8.7,
  /** Vzdálenost vnitřního (odjezdového) a vnějšího (příjezdového) pruhu od středu zaparkovaného kamionu. */
  outLaneM: 11,
  inLaneM: 15,
  /** Nejmenší osová vzdálenost dvou kamionů u doků. */
  minSpacingM: 12,
  /** Cestovní rychlost na silnici a v areálu, couvání (m/s); boční zrychlení v zatáčce (m/s²). */
  roadSpeed: 12,
  yardSpeed: 6,
  reverseSpeed: 1.7,
  lateral: 1.2,
  roadReachM: 45,
} as const;

export interface DockTruck {
  id: string;
  /** Střed zaparkovaného kamionu. */
  dockX: number;
  dockZ: number;
  inPath: Path;
  reversePath: Path;
  outPath: Path;
  inProfile: DriveProfile;
  revProfile: DriveProfile;
  outProfile: DriveProfile;
  tIn: number;
  tRev: number;
  tOut: number;
  /** Začátek příjezdu v rámci společného cyklu (s). */
  arriveAt: number;
  /** Doba od začátku příjezdu do začátku odjezdu (s): příjezd, couvání a stání u doku. */
  departAfter: number;
  /** Délka společného cyklu všech kamionů (s). */
  cycle: number;
  /** Posun společných hodin, ať na začátku už některé kamiony stojí u doků (s). */
  clockOffset: number;
}

export interface DockTruckPose {
  visible: boolean;
  x: number;
  z: number;
  /** Natočení kolem osy y (lokální +z kamionu míří dopředu, ke kabině). */
  rotY: number;
  moving: boolean;
  /** Couvá do doku (zadní světla). */
  reversing: boolean;
}

/**
 * Vytvoří kamiony pro kotvy z `layout.trucks`; bez doků žádné.
 *
 * Společný harmonogram: čas je rozdělen do úseků stejné délky a v každém úseku se hýbe nejvýše jeden kamion (příjezd
 * jednoho, o dva úseky později odjezd jiného), ostatní stojí u doků nebo nejsou na ploše. Kamiony se tak nikdy
 * nepotkají na komunikaci ani na ploše, i když jsou jejich dráhy dlouhé a těla soupravy 17 m.
 */
export function buildDockTrucks(layout: SurroundingsLayout, widthM: number, dockHouse: boolean): DockTruck[] {
  const { serviceRoad, road, apron } = layout;
  const lane = lanes(road);
  const dockZ = -widthM / 2 - (dockHouse ? 3.4 : 0.5) - DOCK_TRUCK.centerFromWallM;
  const zIn = Math.max(apron.z0 + 3, dockZ - DOCK_TRUCK.inLaneM);
  const zOut = Math.max(apron.z0 + 3, dockZ - DOCK_TRUCK.outLaneM);
  const { inbound: xIn, outbound: xOut } = accessLanes(serviceRoad);
  const reach = DOCK_TRUCK.roadReachM;
  const base = layout.trucks.map((anchor, i) => {
    // Začátek couvání: za dokem na západní straně (kamion projel kolem doku po vnějším pruhu).
    const startX = Math.max(apron.x0 + 4, anchor.x - 9);
    const inPath = makePath([[xIn + reach, lane.west], [xIn, lane.west], [xIn, zIn], [startX, zIn]], 6);
    const reversePath = makePath([[startX, zIn], [anchor.x, zIn], [anchor.x, dockZ]], 6);
    const outPath = makePath([[anchor.x, dockZ], [anchor.x, zOut], [xOut, zOut], [xOut, lane.east], [xOut + reach, lane.east]], 6);
    // Na silnici cestovní rychlostí, v areálu pomaleji, v zatáčkách podle poloměru (souprava zatáčí klidně).
    const yard = (_x: number, z: number) => (z < road.z0 - 0.5 ? DOCK_TRUCK.yardSpeed : DOCK_TRUCK.roadSpeed);
    const inProfile = driveProfile(inPath, { cruise: DOCK_TRUCK.roadSpeed, start: DOCK_TRUCK.roadSpeed, end: 0, lateral: DOCK_TRUCK.lateral, cap: yard, decel: 1.5 });
    const revProfile = driveProfile(reversePath, { cruise: DOCK_TRUCK.reverseSpeed, accel: 0.5, decel: 0.5, lateral: DOCK_TRUCK.lateral });
    const outProfile = driveProfile(outPath, { cruise: DOCK_TRUCK.roadSpeed, start: 0, end: DOCK_TRUCK.roadSpeed, lateral: DOCK_TRUCK.lateral, cap: yard, accel: 1.2 });
    return { i, anchor, inPath, reversePath, outPath, inProfile, revProfile, outProfile, tIn: inProfile.duration, tRev: revProfile.duration, tOut: outProfile.duration };
  });
  const n = base.length;
  if (n === 0) return [];
  const slot = Math.max(...base.map((b) => Math.max(b.tIn + b.tRev, b.tOut))) + 2;
  const cycle = 2 * n * slot;
  const lag = Math.max(1, Math.min(n - 1, 2));
  return base.map((b) => {
    const arriveSlot = 2 * b.i;
    const departSlot = 2 * ((b.i + lag) % n) + 1;
    return {
      id: `dock-truck-${b.i}`,
      dockX: b.anchor.x,
      dockZ,
      inPath: b.inPath,
      reversePath: b.reversePath,
      outPath: b.outPath,
      inProfile: b.inProfile,
      revProfile: b.revProfile,
      outProfile: b.outProfile,
      tIn: b.tIn,
      tRev: b.tRev,
      tOut: b.tOut,
      arriveAt: arriveSlot * slot,
      departAfter: ((((departSlot - arriveSlot) % (2 * n)) + 2 * n) % (2 * n)) * slot,
      cycle,
      // na začátku (t = 0) začíná příjezd dalšího kamionu a ostatní už stojí u doků
      clockOffset: 2 * lag * slot,
    };
  });
}

export function dockTruckCycle(v: DockTruck): number {
  return v.cycle;
}

function along(path: Path, s: number, reversing: boolean): DockTruckPose {
  const p = poseAt(path, s);
  return { visible: true, x: p.x, z: p.z, rotY: reversing ? p.heading + Math.PI : p.heading, moving: true, reversing };
}

/** `live = false` (úspora pohybu): všechny kamiony stojí u svých doků. */
export function dockTruckPose(v: DockTruck, t: number, live = true): DockTruckPose {
  const docked: DockTruckPose = { visible: true, x: v.dockX, z: v.dockZ, rotY: Math.PI, moving: false, reversing: false };
  if (!live) return docked;
  const u = ((((t + v.clockOffset - v.arriveAt) % v.cycle) + v.cycle) % v.cycle);
  if (u < v.tIn) return along(v.inPath, profileAt(v.inProfile, u), false);
  // Couvá: kabina míří opačně, než se souprava pohybuje.
  if (u < v.tIn + v.tRev) return along(v.reversePath, profileAt(v.revProfile, u - v.tIn), true);
  if (u < v.departAfter) return docked;
  if (u < v.departAfter + v.tOut) return along(v.outPath, profileAt(v.outProfile, u - v.departAfter), false);
  return { visible: false, x: 0, z: 0, rotY: 0, moving: false, reversing: false };
}
