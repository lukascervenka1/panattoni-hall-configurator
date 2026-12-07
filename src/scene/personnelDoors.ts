/**
 * Únikové dveře pro osoby na fasádách haly (půdorys haly A, Ostrov North: dveře „De“ 1,1 × 2,15 m po obvodu,
 * často vedle vjezdových vrat; fotografie parků: tmavě modré jednokřídlé dveře).
 *
 * Jen vizuální detail fasády: do množství ani ceny nevstupují (nejsou mezi otvory `placeOpenings`).
 * Stojí jen na fasádách, podél kterých vede chodník (čelo, levá a pravá fasáda), aby každé dveře vedly na chodník.
 */
import { facadeLengthM, officeLayout, placeOpenings, type FacadeId, type PlacedOpening } from "@/configurator/calculations/layout";
import type { HallConfig } from "@/configurator/schema/config";

export const PERSONNEL_DOOR = {
  widthM: 1.1,
  heightM: 2.15,
  /** Největší rozteč dveří podél fasády (únikové cesty); skutečné haly mají dveře zhruba po 30–50 m. */
  maxSpacingM: 45,
  /** Odstup od rohu haly. */
  cornerM: 3,
  /** Volný pruh od otvorů v úrovni terénu (vrata, okna, vstup se stříškou). */
  clearanceM: 1.2,
} as const;

/** Fasády s chodníkem (layoutSurroundings: chodník u čela a boční chodníky). */
const WALKED_FACADES: FacadeId[] = ["front", "left", "right"];

export interface PersonnelDoor {
  id: string;
  facade: FacadeId;
  /** Střed dveří podél fasády (m od levého kraje při pohledu zvenčí, stejně jako u otvorů). */
  centerU: number;
}

type Interval = [number, number];

function blockedIntervals(config: Pick<HallConfig, "dimensions" | "openings" | "office">, facade: FacadeId, placed: PlacedOpening[]): Interval[] {
  const c = PERSONNEL_DOOR.clearanceM;
  // Otvory v úrovni chodce (vrata, vstup, okna přízemí); vysoké fasádní pásy oken nevadí.
  const out: Interval[] = placed
    .filter((o) => o.facade === facade && o.sillM < PERSONNEL_DOOR.heightM)
    .map((o) => [o.centerU - o.widthM / 2 - c, o.centerU + o.widthM / 2 + c]);
  // Administrativa má vlastní vstup: v jejím úseku čelní fasády hala dveře nemá.
  const office = officeLayout(config);
  if (facade === "front" && office) out.push([office.x0 + config.dimensions.lengthM / 2 - c, office.x1 + config.dimensions.lengthM / 2 + c]);
  return out;
}

export function layoutPersonnelDoors(config: Pick<HallConfig, "dimensions" | "openings" | "office"> & Partial<Pick<HallConfig, "daylight">>, placed: PlacedOpening[] = placeOpenings(config)): PersonnelDoor[] {
  const doors: PersonnelDoor[] = [];
  const half = PERSONNEL_DOOR.widthM / 2;
  for (const facade of WALKED_FACADES) {
    const len = facadeLengthM(config.dimensions, facade);
    if (len < 2 * PERSONNEL_DOOR.cornerM + PERSONNEL_DOOR.widthM) continue;
    const blocked = blockedIntervals(config, facade, placed);
    const free = (u: number) =>
      u - half >= PERSONNEL_DOOR.cornerM &&
      u + half <= len - PERSONNEL_DOOR.cornerM &&
      !blocked.some(([a, b]) => u + half > a && u - half < b);
    const count = Math.max(1, Math.ceil(len / PERSONNEL_DOOR.maxSpacingM));
    const reach = len / count / 2;
    const chosen: number[] = [];
    for (let i = 0; i < count; i++) {
      const target = (len * (i + 0.5)) / count;
      // Nejbližší volné místo k cíli, nejdál o polovinu úseku (dveře se nesbíhají do jednoho místa).
      for (let d = 0; d <= reach; d += 0.5) {
        const hit = [target - d, target + d].find((u) => free(u) && chosen.every((c) => Math.abs(c - u) > 6));
        if (hit !== undefined) {
          chosen.push(Math.round(hit * 10) / 10);
          break;
        }
      }
    }
    chosen.sort((a, b) => a - b).forEach((u, i) => doors.push({ id: `${facade}-door-${i + 1}`, facade, centerU: u }));
  }
  return doors;
}
