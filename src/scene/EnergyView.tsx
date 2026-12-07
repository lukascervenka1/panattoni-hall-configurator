"use client";
import { propsEqualBySite } from "./memo";
import { memo, useMemo } from "react";
import type { HallConfig } from "@/configurator/schema/config";
import type { BuildAnim } from "./useBuildAnimation";
import { Instanced, type InstanceItem } from "./Instanced";
import { ENERGY, layoutEnergy, type SurroundingsLayout } from "./layout";
import { useAppear } from "./motion";

/** Limetkový akcent z brand manuálu označuje nabíjení (pruh na stojanu), tělo stojanu je světlé jako fasáda. */
const LIME = "#93d50a";

/**
 * Energetika v areálu (verze 2): nabíjecí stojany u parkovacích stání a na manipulační ploše, bateriový kontejner.
 * Ilustrativní rozmístění podle počtů z konfigurace; nejde o návrh přípojek ani výkonů.
 */
function EnergyViewView({ config, layout, battery, build }: { config: HallConfig; layout: SurroundingsLayout; battery: boolean; build: BuildAnim }) {
  const energy = useMemo(() => layoutEnergy(config, layout, battery), [config, layout, battery]);
  const appear = useAppear(`${energy.carChargers.length}-${energy.truckChargers.length}-${battery}`, build.env);

  const c = ENERGY.carCharger;
  const t = ENERGY.truckCharger;
  const bodies: InstanceItem[] = useMemo(() => [
    ...energy.carChargers.map((p) => ({ x: p.x, y: c.heightM / 2, z: p.z, sx: c.widthM, sy: c.heightM, sz: c.depthM })),
    ...energy.truckChargers.map((p) => ({ x: p.x, y: t.heightM / 2, z: p.z, sx: t.widthM, sy: t.heightM, sz: t.depthM })),
  ], [energy, c, t]);
  const bands: InstanceItem[] = useMemo(() => [
    ...energy.carChargers.map((p) => ({ x: p.x, y: c.heightM - 0.3, z: p.z, sx: c.widthM + 0.02, sy: 0.12, sz: c.depthM + 0.02 })),
    ...energy.truckChargers.map((p) => ({ x: p.x, y: t.heightM - 0.35, z: p.z, sx: t.widthM + 0.02, sy: 0.16, sz: t.depthM + 0.02 })),
  ], [energy, c, t]);

  const b = ENERGY.battery;
  const container: InstanceItem[] = energy.battery
    ? [{ x: energy.battery.x, y: b.heightM / 2 + 0.15, z: energy.battery.z, sx: b.lengthM, sy: b.heightM, sz: b.widthM, rotY: energy.battery.rotY }]
    : [];
  const containerBand: InstanceItem[] = energy.battery
    ? [{ x: energy.battery.x, y: b.heightM - 0.25, z: energy.battery.z, sx: b.lengthM + 0.02, sy: 0.18, sz: b.widthM + 0.02, rotY: energy.battery.rotY }]
    : [];
  const slab: InstanceItem[] = energy.battery
    ? [{ x: energy.battery.x, y: 0.075, z: energy.battery.z, sx: b.lengthM + 2 * b.padM, sy: 0.15, sz: b.widthM + 2 * b.padM, rotY: energy.battery.rotY }]
    : [];

  return (
    <group>
      <Instanced items={bodies} reveal={appear} color="#eef0f2" roughness={0.5} metalness={0.2} castShadow>
        <boxGeometry args={[1, 1, 1]} />
      </Instanced>
      <Instanced items={bands} reveal={appear} color={LIME} emissive={LIME} emissiveIntensity={0.35} roughness={0.4}>
        <boxGeometry args={[1, 1, 1]} />
      </Instanced>
      <Instanced items={slab} reveal={appear} color="#b9bdc2" roughness={0.9} receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
      </Instanced>
      <Instanced items={container} reveal={appear} color="#e9ecef" roughness={0.55} metalness={0.3} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
      </Instanced>
      <Instanced items={containerBand} reveal={appear} color="#001844" roughness={0.6}>
        <boxGeometry args={[1, 1, 1]} />
      </Instanced>
    </group>
  );
}

/** Překreslí se jen při změně vlastních vstupů, ne při přepnutí materiálu (viz memo.ts). */
export const EnergyView = memo(EnergyViewView, propsEqualBySite);
