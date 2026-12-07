import { describe, expect, it } from "vitest";
import { normalizeConfig } from "@/configurator/rules/normalize";
import { configFor, patch, publicCatalog } from "@/tests/helpers";
import { OBJECT_SIZES, SPRINKLER, batteryPad, layoutCeilingPipes, layoutSurroundings, sprinklerLayout } from "./layout";
import { facadeLengthM, placeOpenings, pointInFootprint } from "@/configurator/calculations/layout";
import { PERSONNEL_DOOR, layoutPersonnelDoors } from "./personnelDoors";
import { layoutYardWalkways } from "./roadMarkings";
import { DOCK_PLINTH_TOP_M } from "./geometry";
import { DEMO_GEOMETRY as G } from "@/configurator/calculations/constants";

/** Prvky podle fotografií skutečných hal Panattoni (docs/SCENE.md, „Podle fotografií z dronu“). */
const CONFIGS = [
  configFor("logistics"),
  configFor("production"),
  configFor("city_logistics"),
  normalizeConfig(patch(configFor("logistics"), { shape: "L" }), publicCatalog),
];
const overlap = (a: { x0: number; x1: number; z0: number; z1: number }, b: { x0: number; x1: number; z0: number; z1: number }) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

describe("hala podle fotografií", () => {
  it.each(CONFIGS.map((c, i) => [i, c] as const))("sprinklerová nádrž stojí v areálu mimo cesty, baterii a stromy (#%i)", (_i, c) => {
    const site = layoutSurroundings(c);
    const { bounds, pump, tank } = sprinklerLayout(c);
    expect(bounds.x1).toBeLessThanOrEqual(site.plot.x1);
    expect(pump.x0).toBeGreaterThan(site.serviceRoad.x1);
    expect(tank.x - SPRINKLER.tankRadiusM).toBeGreaterThan(pump.x1);
    for (const r of [site.serviceRoad, site.apron, site.road, batteryPad(c)]) expect(overlap(bounds, r)).toBe(false);
    for (const t of site.trees) expect(t.x > bounds.x0 - 1 && t.x < bounds.x1 + 1 && t.z > bounds.z0 - 1 && t.z < bounds.z1 + 1).toBe(false);
  });

  it.each(CONFIGS.map((c, i) => [i, c] as const))("červené přechody leží jen na plochách pro vozidla a na obou koncích navazují na chodník (#%i)", (_i, c) => {
    const site = layoutSurroundings(c);
    const [left, right] = site.sideWalks;
    const { red, white } = layoutYardWalkways(site);
    expect(red).toHaveLength(2);
    const rect = (r: (typeof red)[number]) => ({ x0: r.x - (r.sx ?? 0) / 2, x1: r.x + (r.sx ?? 0) / 2, z0: r.z - (r.sz ?? 0) / 2, z1: r.z + (r.sz ?? 0) / 2 });
    const [across, junction] = red.map(rect) as [ReturnType<typeof rect>, ReturnType<typeof rect>];
    const touches = (a: ReturnType<typeof rect>, b: ReturnType<typeof rect>) => a.x0 <= b.x1 + 1e-6 && b.x0 <= a.x1 + 1e-6 && a.z0 <= b.z1 + 1e-6 && b.z0 <= a.z1 + 1e-6;
    // přes manipulační plochu: začíná u levého chodníku, končí u přechodu přes křižovatku
    expect(touches(across, left!)).toBe(true);
    expect(touches(across, junction)).toBe(true);
    // přes křižovatku: navazuje na pravý chodník u zadního rohu haly
    expect(junction.z1).toBeCloseTo(right!.z0, 6);
    // jen na ploše pro vozidla (manipulační plocha nebo obslužná komunikace), nikdy v trávě
    for (const r of [across, junction]) {
      const onApron = r.x0 >= site.apron.x0 - 1e-6 && r.x1 <= site.apron.x1 + 1e-6 && r.z0 >= site.apron.z0 - 1e-6 && r.z1 <= site.apron.z1 + 1e-6;
      const onService = r.x0 >= site.serviceRoad.x0 - 1e-6 && r.x1 <= site.serviceRoad.x1 + 1e-6 && r.z0 >= site.serviceRoad.z0 - 1e-6;
      const split = r.x0 < site.apron.x1 && r.x1 > site.apron.x1; // přechod pokračuje z plochy na komunikaci
      expect(onApron || onService || split).toBe(true);
    }
    // za stojícími kamiony
    const truck = OBJECT_SIZES.trailer.lengthM + OBJECT_SIZES.cab.lengthM;
    expect(site.apron.z1 - across.z1).toBeGreaterThan(truck);
    expect(white.length).toBeGreaterThan(0);
  });

  it("bez doků není manipulační plocha ani červený přechod; boční chodníky končí u fasády", () => {
    const c = patch(configFor(), { dock_count: 0 });
    const site = layoutSurroundings(c);
    expect(layoutYardWalkways(site).red).toEqual([]);
    for (const w of site.sideWalks) expect(w.z0).toBeCloseTo(-c.dimensions.widthM / 2, 6);
  });

  it.each(CONFIGS.map((c, i) => [i, c] as const))("únikové dveře: na fasádách s chodníkem, mimo otvory a rohy, nejvýš po 45 m (#%i)", (_i, c) => {
    const doors = layoutPersonnelDoors(c);
    const placed = placeOpenings(c);
    const site = layoutSurroundings(c);
    expect(doors.length).toBeGreaterThan(2);
    for (const d of doors) {
      expect(["front", "left", "right"]).toContain(d.facade);
      const len = facadeLengthM(c.dimensions, d.facade);
      expect(d.centerU - PERSONNEL_DOOR.widthM / 2).toBeGreaterThanOrEqual(PERSONNEL_DOOR.cornerM);
      expect(d.centerU + PERSONNEL_DOOR.widthM / 2).toBeLessThanOrEqual(len - PERSONNEL_DOOR.cornerM);
      for (const o of placed.filter((o) => o.facade === d.facade && o.sillM < PERSONNEL_DOOR.heightM)) {
        expect(Math.abs(o.centerU - d.centerU)).toBeGreaterThanOrEqual((o.widthM + PERSONNEL_DOOR.widthM) / 2 + PERSONNEL_DOOR.clearanceM - 1e-6);
      }
      // dveře vedou na chodník: bod 1 m před dveřmi leží na chodníku u čela nebo na bočním chodníku
      const { lengthM: L, widthM: W } = c.dimensions;
      const nz = c.dimensions.shape === "L" ? c.dimensions.notchWidthM : 0;
      const p = d.facade === "front" ? { x: -L / 2 + d.centerU, z: W / 2 + 1 } : d.facade === "left" ? { x: -L / 2 - 1, z: -W / 2 + d.centerU } : { x: L / 2 + 1, z: W / 2 - nz - d.centerU };
      const onWalk = [site.sidewalk, ...site.sideWalks].some((r) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1);
      expect(onWalk).toBe(true);
    }
    // rozteč na bočních fasádách (bez vrat) nepřesáhne 45 m ani u rohu
    const left = doors.filter((d) => d.facade === "left").map((d) => d.centerU);
    const lenLeft = facadeLengthM(c.dimensions, "left");
    expect(left.length).toBeGreaterThanOrEqual(Math.ceil(lenLeft / PERSONNEL_DOOR.maxSpacingM));
    for (let i = 1; i < left.length; i++) expect(left[i]! - left[i - 1]!).toBeLessThanOrEqual(PERSONNEL_DOOR.maxSpacingM);
  });

  it.each(CONFIGS.map((c, i) => [i, c] as const))("potrubí pod stropem je uvnitř půdorysu i u tvaru L (#%i)", (_i, c) => {
    const { sprinkler, gas } = layoutCeilingPipes(c);
    expect(sprinkler.length).toBeGreaterThan(5);
    expect(gas).toHaveLength(1);
    for (const p of [...sprinkler, ...gas]) {
      expect(p.y).toBeLessThan(c.dimensions.clearHeightM);
      for (const x of [p.x - p.sx / 2, p.x + p.sx / 2]) expect(pointInFootprint(c.dimensions, x, p.z)).toBe(true);
    }
  });

  it("betonový sokl pásu doků sahá nad zárubně doků", () => {
    expect(DOCK_PLINTH_TOP_M).toBeGreaterThan(G.dock.sillM + G.dock.heightM);
  });
});
