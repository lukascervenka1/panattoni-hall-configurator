"use client";
import { propsEqualBySite } from "./memo";
import { memo, useMemo } from "react";
import type { HallConfig } from "@/configurator/schema/config";
import type { BuildAnim } from "./useBuildAnimation";
import { Instanced, type InstanceItem } from "./Instanced";
import { SPRINKLER, sprinklerLayout } from "./layout";

/**
 * Sprinklerová nádrž s čerpací stanicí (fotografie hal Panattoni): bílý válec s vodorovnými prstenci
 * a bílý domek s tmavými dveřmi. Vyroste spolu s okolím po dokončení stavby.
 */
function SprinklerTankView({ config, build }: { config: Pick<HallConfig, "dimensions">; build: BuildAnim }) {
  const { tank, pump } = useMemo(() => sprinklerLayout(config), [config]);
  const r = SPRINKLER.tankRadiusM;
  const h = SPRINKLER.tankHeightM;
  const p = SPRINKLER.pump;
  const rings: InstanceItem[] = useMemo(() => [2.2, 4.4, 6.6].map((y) => ({ x: tank.x, y, z: tank.z, sx: 1, sy: 1, sz: 1 })), [tank]);
  const house: InstanceItem[] = [{ x: (pump.x0 + pump.x1) / 2, y: p.heightM / 2, z: (pump.z0 + pump.z1) / 2, sx: p.widthM, sy: p.heightM, sz: p.depthM }];
  const door: InstanceItem[] = [{ x: (pump.x0 + pump.x1) / 2, y: 1.05, z: pump.z1 + 0.02, sx: 1.0, sy: 2.1, sz: 0.06 }];
  const shell: InstanceItem[] = [{ x: tank.x, y: h / 2, z: tank.z, sx: 1, sy: 1, sz: 1 }];
  return (
    <group>
      <Instanced items={shell} reveal={build.env} assembly color="#eef0f1" roughness={0.5} metalness={0.25} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, h, 48, 1]} />
      </Instanced>
      <Instanced items={rings} reveal={build.env} assembly color="#d4d8db" roughness={0.45} metalness={0.4}>
        <cylinderGeometry args={[r + 0.04, r + 0.04, 0.08, 48, 1, true]} />
      </Instanced>
      <Instanced items={house} reveal={build.env} assembly color="#f1f2f1" roughness={0.7} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
      </Instanced>
      <Instanced items={door} reveal={build.env} assembly color="#1d2b4a" roughness={0.6}>
        <boxGeometry args={[1, 1, 1]} />
      </Instanced>
    </group>
  );
}

/** Překreslí se jen při změně vlastních vstupů, ne při přepnutí materiálu (viz memo.ts). */
export const SprinklerTank = memo(SprinklerTankView, propsEqualBySite);
