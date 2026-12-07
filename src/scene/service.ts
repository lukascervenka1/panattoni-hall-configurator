/**
 * Ilustrativní obsluha vjezdových vrat dodávkami; vrata i dodávka běží podle stejných hodin.
 *
 * Dodávka přijede po silnici (pravý pruh od východu), odbočí vpravo na obslužnou komunikaci, zajede vraty do haly,
 * postojí a vycouvá obloukem přímo do odjezdového pruhu (zádí proti směru jízdy), takže míří k silnici a nikde
 * se neotáčí na místě ani nevjíždí do protisměru. Pak odjede doleva po silnici na východ. Vrata se otevřou těsně
 * před příjezdem a zavřou se, až dodávka vycouvá. Oblouk couvání (poloměr 5,5 m) začíná ještě ve vratech; karoserie
 * se do otvoru 4 m vejde (ověřuje test).
 */
import type { HallConfig } from "@/configurator/schema/config";
import { notchOf, placeOpenings } from "@/configurator/calculations/layout";
import { layoutSurroundings } from "./layout";
import { accessLanes, driveProfile, lanes, makePath, poseAt, profileAt, type DriveProfile, type Path } from "./traffic";

export const SERVICE = {
  /** Cestovní rychlost na silnici a limit v areálu (m/s). */
  roadSpeed: 10,
  yardSpeed: 6,
  reverseSpeed: 2.2,
  /** Poloměr oblouku při couvání z vrat do odjezdového pruhu (střed vozidla, m). */
  reverseRadiusM: 5.5,
  /** Střed vozidla do této vzdálenosti od líce fasády prochází otvorem vrat (polovina délky dodávky). */
  doorwayM: 2.5,
  dwellS: 7,
  gapS: 5,
  shutterS: 1.5,
  /** Jak daleko od obslužné komunikace se dodávka na silnici objeví a zmizí (m). */
  roadReachM: 110,
} as const;

export interface ServiceOperation {
  id: string;
  kind: "van";
  /** Líc fasády s vraty a osa vrat. */
  x: number;
  z: number;
  inPath: Path;
  revPath: Path;
  outPath: Path;
  inProfile: DriveProfile;
  revProfile: DriveProfile;
  outProfile: DriveProfile;
  /** Čas příjezdu, kdy přední část dodávky dosáhne vrat (ta už musí být otevřená). */
  tDoor: number;
  /** Konec couvání: vrata se pak zavřou. */
  tClose: number;
  /** Délka celého cyklu včetně pauzy, kdy dodávka není vidět. */
  cycle: number;
  /** Posun hodin (bez společného řízení se dodávky střídají). */
  offsetS: number;
}

export function buildServiceOperations(config: HallConfig, _dockHouse: boolean, roadEndX?: number): ServiceOperation[] {
  const { lengthM: L, widthM: W } = config.dimensions;
  const { nz } = notchOf(config.dimensions);
  const layout = layoutSurroundings(config);
  const { road, serviceRoad } = layout;
  const lane = lanes(road);
  const access = accessLanes(serviceRoad);
  const far = Math.min((roadEndX ?? layout.plot.x1 + 20) - 5, serviceRoad.x1 + SERVICE.roadReachM);
  const yard = (_x: number, z: number) => (z < road.z0 - 0.5 ? SERVICE.yardSpeed : SERVICE.roadSpeed);
  const wall = L / 2;
  const r = SERVICE.reverseRadiusM;
  // Stání v hale: tak hluboko, aby úsek k místu obratu měl dvojnásobek poloměru (makePath jinak oblouk zmenší).
  const inside = access.outbound - 2 * r;
  return placeOpenings(config)
    .filter((o) => o.kind === "driveIn")
    .slice(0, 3)
    .map((o, index) => {
      const z = W / 2 - nz - o.centerU;
      const inPath = makePath([[far, lane.west], [access.inbound, lane.west], [access.inbound, z], [inside, z]], 6);
      const revPath = makePath([[inside, z], [access.outbound, z], [access.outbound, z - 2 * r]], r);
      const outPath = makePath([[access.outbound, z - 2 * r], [access.outbound, lane.east], [far, lane.east]], 6);
      const inProfile = driveProfile(inPath, { cruise: SERVICE.roadSpeed, start: SERVICE.roadSpeed, end: 0, cap: yard });
      const revProfile = driveProfile(revPath, { cruise: SERVICE.reverseSpeed, accel: 1, decel: 1 });
      const outProfile = driveProfile(outPath, { cruise: SERVICE.roadSpeed, start: 0, end: SERVICE.roadSpeed, cap: yard });
      const tDoor = timeAt(inProfile, inPath.length - (wall - inside) - SERVICE.doorwayM - 0.5);
      const tClose = inProfile.duration + SERVICE.dwellS + revProfile.duration;
      const cycle = tClose + outProfile.duration + SERVICE.gapS;
      return { id: o.id, kind: "van" as const, x: wall, z, inPath, revPath, outPath, inProfile, revProfile, outProfile, tDoor, tClose, cycle, offsetS: index * 20 };
    });
}

/** Čas, kdy profil dosáhne vzdálenosti `s` (bisekce; profil je neklesající). */
function timeAt(p: DriveProfile, s: number): number {
  let lo = 0;
  let hi = p.duration;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (profileAt(p, mid) < s) lo = mid;
    else hi = mid;
  }
  return hi;
}

function phaseOf(op: ServiceOperation, time: number) {
  return (((time + op.offsetS) % op.cycle) + op.cycle) % op.cycle;
}

/** Otevření vrat 0–1 ve stejném čase, v jakém jede dodávka. */
export function gateCycle(op: ServiceOperation, time: number) {
  const u = phaseOf(op, time);
  const opensAt = op.tDoor - SERVICE.shutterS - 0.5;
  const ramp = (x: number) => Math.min(1, Math.max(0, x / SERVICE.shutterS));
  return { open: u < op.tClose ? ramp(u - opensAt) : 1 - ramp(u - op.tClose - 0.3) };
}

export function servicePose(op: ServiceOperation, time: number) {
  const u = phaseOf(op, time);
  const tIn = op.inProfile.duration;
  const hidden = { visible: false, x: 0, z: 0, rotY: 0, moving: false, reversing: false };
  if (u < tIn) {
    const p = poseAt(op.inPath, profileAt(op.inProfile, u));
    return { visible: true, x: p.x, z: p.z, rotY: p.heading, moving: true, reversing: false };
  }
  if (u < tIn + SERVICE.dwellS) {
    const p = poseAt(op.inPath, op.inPath.length);
    return { visible: true, x: p.x, z: p.z, rotY: p.heading, moving: false, reversing: false };
  }
  if (u < op.tClose) {
    // Couvá obloukem: vozidlo míří opačně, než se pohybuje.
    const p = poseAt(op.revPath, profileAt(op.revProfile, u - tIn - SERVICE.dwellS));
    return { visible: true, x: p.x, z: p.z, rotY: p.heading + Math.PI, moving: true, reversing: true };
  }
  if (u < op.tClose + op.outProfile.duration) {
    const p = poseAt(op.outPath, profileAt(op.outProfile, u - op.tClose));
    return { visible: true, x: p.x, z: p.z, rotY: p.heading, moving: true, reversing: false };
  }
  return hidden;
}
