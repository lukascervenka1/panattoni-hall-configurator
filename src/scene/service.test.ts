import { describe, expect, it } from "vitest";
import { configFor, patch } from "@/tests/helpers";
import { placeOpenings } from "@/configurator/calculations/layout";
import { buildServiceOperations, gateCycle, servicePose } from "./service";
import { VEHICLE_BODY } from "./trafficWorld";
// Kamiony u doků: viz dockTrucks.test.ts.

/** Úsek, ve kterém karoserie protíná rovinu fasády x = wall (nebo null, když ji neprotíná). */
function wallCrossing(pose: { x: number; z: number; rotY: number }, wall: number): [number, number] | null {
  const { halfLength: hl, halfWidth: hw } = VEHICLE_BODY.van;
  const f = [Math.sin(pose.rotY), Math.cos(pose.rotY)] as const;
  const r = [f[1], -f[0]] as const;
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [pose.x + f[0] * hl * a! + r[0] * hw * b!, pose.z + f[1] * hl * a! + r[1] * hw * b!] as const);
  const zs: number[] = [];
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % 4]!;
    if ((p[0] - wall) * (q[0] - wall) <= 0 && p[0] !== q[0]) zs.push(p[1] + ((wall - p[0]) / (q[0] - p[0])) * (q[1] - p[1]));
  });
  return zs.length ? [Math.min(...zs), Math.max(...zs)] : null;
}

describe("illustrative loading and gate operations", () => {
  it("removes service vehicles when openings are removed", () => {
    expect(buildServiceOperations(patch(configFor(), { dock_count: 0, drive_in_count: 0 }), false)).toEqual([]);
  });

  it.each(["rect", "L"] as const)("dodávka projíždí fasádou %s haly jen plně otevřenými vraty a celá se do nich vejde", (shape) => {
    const config = patch(configFor(), { shape, drive_in_count: 3 });
    const wall = config.dimensions.lengthM / 2;
    const vans = buildServiceOperations(config, false);
    expect(vans.length).toBeGreaterThan(0);
    for (const van of vans) {
      const gate = placeOpenings(config).find((o) => o.id === van.id)!;
      let entered = false;
      let exited = false;
      for (let t = 0; t < 2 * van.cycle; t += 0.02) {
        const pose = servicePose(van, t);
        if (!pose.visible) continue;
        expect([pose.x, pose.z, pose.rotY].every(Number.isFinite)).toBe(true);
        const crossing = wallCrossing(pose, wall);
        if (crossing) {
          expect(gateCycle(van, t).open).toBe(1);
          expect(crossing[0]).toBeGreaterThan(van.z - gate.widthM / 2 + 0.1);
          expect(crossing[1]).toBeLessThan(van.z + gate.widthM / 2 - 0.1);
        }
        if (pose.x < wall - 3) entered = true;
        if (entered && pose.x > wall + 3) exited = true;
      }
      expect(entered && exited).toBe(true);
    }
  });

  it("dodávka se nikde neotáčí na místě a vycouvá zádí napřed", () => {
    const config = patch(configFor(), { drive_in_count: 3 });
    for (const van of buildServiceOperations(config, false)) {
      let prev = servicePose(van, 0);
      for (let t = 0.02; t < van.cycle; t += 0.02) {
        const pose = servicePose(van, t);
        if (pose.visible && prev.visible) {
          const moved = Math.hypot(pose.x - prev.x, pose.z - prev.z);
          const turn = Math.abs(Math.atan2(Math.sin(pose.rotY - prev.rotY), Math.cos(pose.rotY - prev.rotY)));
          // Natočení se mění jen za jízdy a nejvýš tolik, kolik dovolí oblouk zatáčky (nejmenší poloměr kvadratického oblouku ~3,5 m).
          expect(turn).toBeLessThanOrEqual(moved / 3.5 + 1e-3);
          if (pose.reversing && moved > 1e-4) {
            const dot = (pose.x - prev.x) * Math.sin(pose.rotY) + (pose.z - prev.z) * Math.cos(pose.rotY);
            expect(dot).toBeLessThan(0);
          }
        }
        prev = pose;
      }
    }
  });
});
