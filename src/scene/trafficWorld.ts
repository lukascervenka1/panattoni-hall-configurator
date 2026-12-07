/** Shared, bounded traffic simulation for road cars, parking, dock trailers and gate vans.
 * Individual animation clocks advance only when the complete swept vehicle body is clear.
 * The controller runs in fixed substeps and never changes React state. */
import type { HallConfig } from "@/configurator/schema/config";
import { buildDockTrucks, dockTruckPose, type DockTruck } from "./dockTrucks";
import { SERVICE, buildServiceOperations, servicePose, type ServiceOperation } from "./service";
import { buildTraffic, vehiclePose, type Vehicle, type VehicleKind } from "./traffic";
import type { Rect, SurroundingsLayout } from "./layout";

export interface MotionPose { visible: boolean; x: number; z: number; rotY: number; moving: boolean; reversing?: boolean }
export const VEHICLE_BODY = {
  car: { halfLength: 2.32, halfWidth: 1.03 },
  van: { halfLength: 2.52, halfWidth: 1.04 },
  truck: { halfLength: 8.7, halfWidth: 1.55 },
} as const;
export interface TrafficBody extends MotionPose { kind: VehicleKind }

/** Separating-axis test includes bumpers, wheels, mirrors and a small physical clearance. */
export function bodiesOverlap(a: TrafficBody, b: TrafficBody, margin = 0.04): boolean {
  if (!a.visible || !b.visible) return false;
  const aa = VEHICLE_BODY[a.kind], bb = VEHICLE_BODY[b.kind];
  const dx = b.x - a.x, dz = b.z - a.z;
  const radius = Math.hypot(aa.halfLength + margin, aa.halfWidth + margin) + Math.hypot(bb.halfLength + margin, bb.halfWidth + margin);
  if (Math.abs(dx) > radius || Math.abs(dz) > radius) return false;
  const afx = Math.sin(a.rotY), afz = Math.cos(a.rotY), arx = afz, arz = -afx;
  const bfx = Math.sin(b.rotY), bfz = Math.cos(b.rotY), brx = bfz, brz = -bfx;
  for (const [x, z] of [[afx, afz], [arx, arz], [bfx, bfz], [brx, brz]]) {
    const ra = Math.abs(afx * x! + afz * z!) * (aa.halfLength + margin) + Math.abs(arx * x! + arz * z!) * (aa.halfWidth + margin);
    const rb = Math.abs(bfx * x! + bfz * z!) * (bb.halfLength + margin) + Math.abs(brx * x! + brz * z!) * (bb.halfWidth + margin);
    if (Math.abs(dx * x! + dz * z!) >= ra + rb) return false;
  }
  return true;
}
interface Agent {
  key: string; kind: VehicleKind; category: "through" | "parking" | "dock" | "gate";
  clock: number; rate: number; waiting: number; travelled: number; pose: MotionPose;
  sample: (time: number) => MotionPose;
}
interface Junction { rects: Rect[]; owner: string | null }
const hidden: MotionPose = { visible: false, x: 0, z: 0, rotY: 0, moving: false };
function touches(p: MotionPose, kind: VehicleKind, rect: Rect) {
  return p.visible && p.x + Math.abs(Math.sin(p.rotY)) * VEHICLE_BODY[kind].halfLength + Math.abs(Math.cos(p.rotY)) * VEHICLE_BODY[kind].halfWidth > rect.x0
    && p.x - Math.abs(Math.sin(p.rotY)) * VEHICLE_BODY[kind].halfLength - Math.abs(Math.cos(p.rotY)) * VEHICLE_BODY[kind].halfWidth < rect.x1
    && p.z + Math.abs(Math.cos(p.rotY)) * VEHICLE_BODY[kind].halfLength + Math.abs(Math.sin(p.rotY)) * VEHICLE_BODY[kind].halfWidth > rect.z0
    && p.z - Math.abs(Math.cos(p.rotY)) * VEHICLE_BODY[kind].halfLength - Math.abs(Math.sin(p.rotY)) * VEHICLE_BODY[kind].halfWidth < rect.z1;
}

/**
 * Blízká místa sloučí do jednoho: mezi dvěma místy musí celý kamion (17 m) stát mimo obě, jinak by jedno vozidlo
 * drželo jedno místo a čekalo na druhé, které drží vozidlo čekající na to první.
 */
const ZONE_GAP_M = 18;
function mergeNear(zones: Rect[][]): Rect[][] {
  const near = (a: Rect, b: Rect) => a.x0 - ZONE_GAP_M < b.x1 && b.x0 - ZONE_GAP_M < a.x1 && a.z0 - ZONE_GAP_M < b.z1 && b.z0 - ZONE_GAP_M < a.z1;
  const out = zones.map((z) => [...z]);
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const pair = out[i]!.flatMap((a) => out[j]!.filter((b) => near(a, b)).map((b) => [a, b] as const))[0];
        if (pair) {
          // Spojovací obdélník: ani v mezeře mezi místy vozidlo místo neuvolní.
          const [a, b] = pair;
          const bridge = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) };
          out[i] = [...out[i]!, ...out[j]!, bridge];
          out.splice(j, 1);
          merged = true;
          break;
        }
      }
    }
  }
  return out;
}

export class TrafficWorld {
  readonly vehicles: Vehicle[];
  readonly trucks: DockTruck[];
  readonly operations: ServiceOperation[];
  readonly agents: Agent[];
  readonly stationary: TrafficBody[];
  readonly road: Rect;
  readonly junctions: Junction[];
  private byKey: Map<string, Agent>;
  private parkingOwner: string | null = null;
  private serviceOwner: string | null = null;
  private nextParking = 0;
  private nextService = 0;

  constructor(config: HallConfig, readonly layout: SurroundingsLayout, dockHouse: boolean, minimalist: boolean) {
    this.road = minimalist ? { ...layout.road, x0: layout.plot.x0 - 20, x1: layout.plot.x1 + 20 } : layout.road;
    this.vehicles = buildTraffic({ ...layout, road: this.road }).filter((v) => !minimalist || v.mode === "parker" || v.id % 3 === 0);
    this.trucks = buildDockTrucks(layout, config.dimensions.widthM, dockHouse);
    this.operations = buildServiceOperations(config, dockHouse, this.road.x1);
    this.stationary = layout.cars.map((c) => ({ ...c, kind: "car", visible: true, moving: false }));
    const agent = (key: string, kind: VehicleKind, category: Agent["category"], sample: Agent["sample"]): Agent => ({ key, kind, category, sample, clock: 0, rate: 0, waiting: 0, travelled: 0, pose: { ...hidden } });
    this.agents = [
      ...this.trucks.map((v) => agent(v.id, "truck", "dock", (t) => dockTruckPose(v, t))),
      ...this.vehicles.map((v) => agent(`road-${v.id}`, v.kind, v.mode === "through" ? "through" : "parking", (t) => vehiclePose(v, t))),
      ...this.operations.map((v) => agent(`gate-${v.id}`, v.kind, "gate", (t) => servicePose(v, t))),
    ];
    this.byKey = new Map(this.agents.map((a) => [a.key, a]));
    // Místa, kde se vozidla střídají (jeden manévr naráz): vjezd na parkoviště, vjezd na obslužnou komunikaci a plocha
    // před vjezdovými vraty, kde dodávky couvají a kudy projíždějí kamiony k dokům. Každé místo = úsek silnice kolem
    // odbočky + kus příjezdu, aby vyjíždějící vozidlo čekalo mimo dráhu, kterou odbočující kamion zametá.
    const { road, driveway, serviceRoad } = layout;
    const access = (r: Rect, depth: number): Rect[] => [
      { x0: r.x0 - 9, x1: r.x1 + 9, z0: road.z0 - 3, z1: road.z1 + 3 },
      { x0: r.x0, x1: r.x1, z0: road.z0 - depth, z1: road.z0 },
    ];
    const zones: Rect[][] = [access(driveway, 9), access(serviceRoad, 12)];
    if (this.operations.length) {
      const zs = this.operations.map((o) => o.z);
      zones.push([{ x0: serviceRoad.x0, x1: serviceRoad.x1, z0: Math.min(...zs) - 2 * SERVICE.reverseRadiusM - 4, z1: Math.max(...zs) + 9 }]);
    }
    this.junctions = mergeNear(zones).map((rects) => ({ rects, owner: null }));
    this.agents.filter((a) => a.category === "parking").forEach((a, i) => { a.clock = -this.vehicles.filter((v) => v.mode === "parker")[i]!.offsetS; });
    this.agents.filter((a) => a.category === "gate").forEach((a, i) => { a.clock = -this.operations[i]!.offsetS; });
    // Parked trailers seed the scene first; newly appearing vehicles must find a free physical footprint.
    for (const a of this.agents) {
      if (a.category === "parking" || a.category === "gate") continue;
      const p = a.sample(0);
      if (!this.occupied(a, p)) a.pose = p;
    }
  }
  pose(key: string): MotionPose { return this.byKey.get(key)?.pose ?? hidden; }
  time(key: string): number { return this.byKey.get(key)?.clock ?? 0; }

  reset() {
    this.parkingOwner = null; this.serviceOwner = null; this.nextParking = 0; this.nextService = 0;
    for (const j of this.junctions) j.owner = null;
    let gate = 0;
    for (const a of this.agents) {
      const v = this.vehicles.find((v) => `road-${v.id}` === a.key);
      a.clock = a.category === "parking" ? -v!.offsetS : a.category === "gate" ? -this.operations[gate++]!.offsetS : 0;
      a.rate = 0; a.waiting = 0; a.travelled = 0; a.pose = { ...hidden };
    }
    for (const a of this.agents) {
      if (a.category === "parking" || a.category === "gate") continue;
      const p = a.sample(0);
      if (!this.occupied(a, p)) a.pose = p;
    }
  }

  private occupied(agent: Agent, pose: MotionPose): boolean {
    if (!pose.visible) return false;
    const body = { ...pose, kind: agent.kind };
    return this.stationary.some((b) => bodiesOverlap(body, b)) || this.agents.some((b) => b !== agent && bodiesOverlap(body, { ...b.pose, kind: b.kind }));
  }

  step(elapsed: number) {
    if (elapsed <= 0) return;
    // A low frame rate cannot make a vehicle tunnel through another body.
    let remaining = Math.min(elapsed, 0.1);
    while (remaining > 1e-8) {
      const dt = Math.min(remaining, 1 / 30);
      remaining -= dt;
      this.tick(dt);
    }
  }

  /**
   * Přednost na silnici: projíždějící vozidla na křižovatky nečekají (zastaví je jen vozidlo přímo před nimi).
   * Odbočující nebo vyjíždějící vozidlo vjede do křižovatky, jen když se jeho předpokládaná dráha v příštích
   * sekundách časově nestřetne s žádným projíždějícím; pak křižovatku drží, dokud ji neopustí. Dva manévry
   * v jedné křižovatce se nesejdou.
   */
  private junctionBlocked(a: Agent, candidate: MotionPose): boolean {
    if (a.category === "through") return false;
    let blocked = false;
    for (const junction of this.junctions) {
      if (!junction.rects.some((r) => touches(candidate, a.kind, r))) continue;
      if (junction.owner === a.key) continue;
      if (junction.owner) { blocked = true; continue; }
      if (this.crossesThroughTraffic(a) || this.yieldsToArrival(a, junction)) blocked = true;
      else junction.owner = a.key;
    }
    return blocked;
  }

  /**
   * „Nevjíždět do křižovatky“: projíždějící vozidlo do místa nevjede, dokud jím projíždí odbočující vozidlo, jehož
   * dráha kříží jeho jízdní pruh (i zadkem dlouhé soupravy, který se v zatáčce vychyluje). Jinak by zastavilo
   * v jeho dráze a obě by na sebe čekala. Vozidlo jedoucí před ním stejným směrem jen následuje.
   */
  private entersManoeuvre(a: Agent, candidate: MotionPose): boolean {
    return this.junctions.some((j) => {
      const owner = j.owner ? this.byKey.get(j.owner) : undefined;
      if (!owner || !owner.pose.visible || !j.rects.some((r) => touches(candidate, a.kind, r))) return false;
      // Kdo už v místě je, ho má co nejdřív vyklidit.
      if (j.rects.some((r) => touches(a.pose, a.kind, r))) return false;
      const ahead = (owner.pose.x - a.pose.x) * Math.sin(a.pose.rotY) + (owner.pose.z - a.pose.z) * Math.cos(a.pose.rotY);
      if (ahead < 0 || Math.cos(owner.pose.rotY - a.pose.rotY) > 0.7) return false;
      const mine = [0, 1, 2, 3].map((t) => ({ ...a.sample(a.clock + t), kind: a.kind }));
      return [0, 1, 2, 3, 4, 5, 6, 7, 8].some((t) => {
        const body = { ...owner.sample(owner.clock + t), kind: owner.kind };
        return mine.some((m) => bodiesOverlap(m, body, 0.3));
      });
    });
  }

  /** Vyjíždějící z areálu dává přednost vozidlu, které právě po silnici přijíždí a do stejného místa odbočí. */
  private yieldsToArrival(a: Agent, junction: Junction): boolean {
    if (touches(a.pose, a.kind, this.road)) return false;
    return this.agents.some((b) => b !== a && b.category !== "through" && touches(b.pose, b.kind, this.road)
      && [1, 2, 3, 4, 5, 6].some((t) => junction.rects.some((r) => touches(b.sample(b.clock + t), b.kind, r))));
  }

  private crossesThroughTraffic(a: Agent): boolean {
    const horizon = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];
    const mine = horizon.map((t) => ({ ...a.sample(a.clock + t), kind: a.kind }));
    return this.agents.some((b) => {
      if (b === a || b.category !== "through" || !b.pose.visible) return false;
      // Vozidlo jedoucí za odbočujícím ve stejném pruhu se za ním jen zařadí; nesmí mu bránit v odbočení.
      const behind = a.pose.visible && Math.abs(a.pose.z - b.pose.z) < 1 && Math.cos(a.pose.rotY - b.pose.rotY) > 0.9
        && (b.pose.x - a.pose.x) * Math.sin(a.pose.rotY) + (b.pose.z - a.pose.z) * Math.cos(a.pose.rotY) < 0;
      if (behind) return false;
      // Rezerva 0,6 m po obvodu (souběžné pruhy se nepovažují za střet) a ±0,5 s v čase (bezpečný odstup).
      // Stojící kolona (čeká za jiným vozidlem) se hned nerozjede: počítá se s ní tam, kde stojí. Jinak by se
      // odbočující a kolony navzájem blokovaly předpovědí pohybu, který nenastane.
      const at = (tb: number) => (b.waiting > 0.3 ? b.pose : b.sample(b.clock + Math.max(0, tb)));
      return horizon.some((t, i) => [t - 0.5, t, t + 0.5].some((tb) => bodiesOverlap(mine[i]!, { ...at(tb), kind: b.kind }, 0.6)));
    });
  }

  private stepDocks(dt: number) {
    const docks = this.agents.filter((a) => a.category === "dock");
    if (!docks.length) return;
    const clock = docks[0]!.clock;
    const lead = docks.find((a) => a.sample(clock).moving) ?? docks.find((a) => a.sample(clock + 0.5).moving);
    const rate = lead ? Math.min(1, lead.rate + dt * 1.4) : 1;
    const advance = dt * rate;
    const blocked = lead && (this.junctionBlocked(lead, lead.sample(clock + advance))
      || [advance * 0.5, advance, advance + 0.45].some((t) => this.occupied(lead, lead.sample(clock + t))));
    if (blocked) {
      lead.waiting += dt; lead.rate = Math.max(0, lead.rate - dt * 3);
      lead.pose = { ...lead.pose, moving: false };
      return;
    }
    for (const a of docks) {
      const pose = a.sample(clock + advance);
      if (pose.visible && a.pose.visible) a.travelled += Math.hypot(pose.x - a.pose.x, pose.z - a.pose.z);
      a.clock = clock + advance; a.rate = rate; a.waiting = 0; a.pose = pose;
    }
  }

  private tick(dt: number) {
    for (const junction of this.junctions) {
      const owner = junction.owner && this.byKey.get(junction.owner);
      // Vozidlo, které v oblasti jen stojí podle plánu (zaparkované, u doku), ji drží zbytečně: uvolní ji.
      if (!owner || !junction.rects.some((r) => touches(owner.pose, owner.kind, r)) || !owner.sample(owner.clock).moving) junction.owner = null;
    }
    const parkers = this.agents.filter((a) => a.category === "parking");
    const gates = this.agents.filter((a) => a.category === "gate");
    if (!this.parkingOwner && parkers.length) this.parkingOwner = parkers[this.nextParking % parkers.length]!.key;
    if (!this.serviceOwner && gates.length) this.serviceOwner = gates[this.nextService % gates.length]!.key;
    // Road priority, then the oldest waiting manoeuvre. Existing junction owners finish first.
    const order = [...this.agents].sort((a, b) => Number(b.category === "through") - Number(a.category === "through") || b.waiting - a.waiting || a.key.localeCompare(b.key));
    let docksStepped = false;
    for (const a of order) {
      if (a.category === "dock") {
        if (!docksStepped) this.stepDocks(dt);
        docksStepped = true;
        continue;
      }
      if (a.category === "parking" && this.parkingOwner !== a.key || a.category === "gate" && this.serviceOwner !== a.key) continue;
      const nextRate = Math.min(1, a.rate + dt * 1.4);
      const advance = dt * nextRate;
      const candidate = a.sample(a.clock + advance);
      let blocked = this.junctionBlocked(a, candidate);
      // Check a swept step, plus a short look-ahead for braking distance and trailer swing.
      if (!blocked) blocked = [advance * 0.5, advance, advance + 0.45].some((t) => this.occupied(a, a.sample(a.clock + t)));
      if (!blocked && a.category === "through") blocked = this.entersManoeuvre(a, a.sample(a.clock + advance + 0.45));
      if (blocked) {
        a.waiting += dt;
        a.rate = Math.max(0, a.rate - dt * 3);
        a.pose = { ...a.pose, moving: false };
      } else {
        if (a.pose.visible && candidate.visible) a.travelled += Math.hypot(candidate.x - a.pose.x, candidate.z - a.pose.z);
        const before = a.clock;
        a.clock += advance;
        if (a.category === "parking" && !candidate.visible && a.pose.visible) {
          this.parkingOwner = null; this.nextParking++;
          const v = this.vehicles.find((v) => `road-${v.id}` === a.key)!;
          // Zbytek cyklu (pauza) proběhne skrytě: auto se neobjeví hned znovu na začátku trasy.
          a.clock = -v.offsetS - v.gapS;
          a.rate = 0;
        }
        if (a.category === "gate") {
          const op = this.operations[gates.indexOf(a)]!;
          const offset = op.offsetS;
          if (Math.floor((a.clock + offset) / op.cycle) > Math.floor((before + offset) / op.cycle)) {
            this.serviceOwner = null; this.nextService++;
            a.clock = -offset; a.pose = { ...hidden }; a.rate = 0;
            continue;
          }
        }
        a.pose = candidate;
        a.rate = nextRate;
        a.waiting = 0;
      }
    }
  }
}
