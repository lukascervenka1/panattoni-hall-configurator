import { describe, expect, it } from "vitest";
import { normalizeConfig } from "@/configurator/rules/normalize";
import { configFor, patch, publicCatalog } from "@/tests/helpers";
import {
  footprintOutline,
  insideCzechia,
  lngLatToScene,
  mercatorBBox,
  metersPerDegree,
  normalizeBearing,
  orthophotoImageUrl,
  orthophotoRotationY,
  orthophotoSizeM,
  parseCoordinates,
  ringToLngLat,
  sceneToLngLat,
} from "./geo";

const BRNO = { lat: 49.1951, lon: 16.6068, bearingDeg: 90 };

describe("poloha haly na mapě", () => {
  it("při azimutu 90° míří osa x na východ a čelo (z) na jih", () => {
    const m = metersPerDegree(BRNO.lat);
    const east = sceneToLngLat(BRNO, 100, 0);
    expect((east.lon - BRNO.lon) * m.lon).toBeCloseTo(100, 6);
    expect(east.lat).toBeCloseTo(BRNO.lat, 9);
    const front = sceneToLngLat(BRNO, 0, 50);
    expect((front.lat - BRNO.lat) * m.lat).toBeCloseTo(-50, 6);
  });

  it("převod tam a zpět je přesný pro libovolné natočení", () => {
    for (const bearingDeg of [0, 33, 90, 181.5, 270, 359]) {
      const loc = { ...BRNO, bearingDeg };
      for (const [x, z] of [[120, -40], [-300, 80], [0, 0]] as const) {
        const back = lngLatToScene(loc, sceneToLngLat(loc, x, z));
        expect(back.x).toBeCloseTo(x, 6);
        expect(back.z).toBeCloseTo(z, 6);
      }
    }
  });

  it("textura ortofota je natočená tak, aby sever snímku mířil na skutečný sever", () => {
    for (const bearingDeg of [0, 45, 90, 200]) {
      const loc = { ...BRNO, bearingDeg };
      // Skutečný sever ve scéně: bod 100 m severně od středu.
      const north = lngLatToScene(loc, { lat: loc.lat + 100 / metersPerDegree(loc.lat).lat, lon: loc.lon });
      // Sever nenatočené textury je -z; rotace kolem y: (x, z) -> (x cos a + z sin a, -x sin a + z cos a).
      const a = orthophotoRotationY(bearingDeg);
      expect(north.x / 100).toBeCloseTo(-Math.sin(a), 6);
      expect(north.z / 100).toBeCloseTo(-Math.cos(a), 6);
    }
  });

  it("obrys půdorysu: obdélník, nebo L bez pravého předního rohu; GeoJSON prstenec je uzavřený", () => {
    const rect = footprintOutline(configFor().dimensions);
    expect(rect).toHaveLength(4);
    const l = normalizeConfig(patch(configFor(), { shape: "L" }), publicCatalog);
    const outline = footprintOutline(l.dimensions);
    expect(outline).toHaveLength(6);
    expect(outline).toContainEqual([l.dimensions.lengthM / 2 - l.dimensions.notchLengthM, l.dimensions.widthM / 2]);
    const ring = ringToLngLat(BRNO, outline);
    expect(ring).toHaveLength(7);
    expect(ring[0]).toEqual(ring[6]);
  });

  it("souřadnice z Mapy.cz nebo GPS", () => {
    expect(parseCoordinates("49.1951, 16.6068")).toEqual({ lat: 49.1951, lon: 16.6068 });
    expect(parseCoordinates("49,1951 16,6068")).toEqual({ lat: 49.1951, lon: 16.6068 });
    expect(parseCoordinates("49.1951N, 16.6068E")).toEqual({ lat: 49.1951, lon: 16.6068 });
    expect(parseCoordinates("49.1951°N 16.6068°E")).toEqual({ lat: 49.1951, lon: 16.6068 });
    for (const bad of ["", "Brno", "91, 16", "49.1, 200", "49.1"]) expect(parseCoordinates(bad)).toBeNull();
    expect(insideCzechia({ lat: 49.1951, lon: 16.6068 })).toBe(true);
    expect(insideCzechia({ lat: 52.52, lon: 13.4 })).toBe(false);
  });

  it("azimut se normalizuje do 0–360°", () => {
    expect(normalizeBearing(-90)).toBe(270);
    expect(normalizeBearing(725)).toBe(5);
  });

  it("výřez ortofota: čtverec v Mercatoru podle zeměpisné šířky, rozumná velikost", () => {
    const [x0, , x1] = mercatorBBox(BRNO, 1000);
    expect((x1 - x0) * Math.cos((BRNO.lat * Math.PI) / 180)).toBeCloseTo(1000, 3);
    expect(orthophotoSizeM(configFor().dimensions)).toBeGreaterThanOrEqual(500);
    expect(orthophotoSizeM(patch(configFor(), { length_m: 300 }).dimensions)).toBeLessThanOrEqual(1600);
    const url = orthophotoImageUrl(BRNO, 800);
    expect(url).toMatch(/^https:\/\/ags\.cuzk\.cz\/.*\/export\?bbox=[\d.,]+&bboxSR=3857&imageSR=3857&size=2048,2048&format=jpg&f=image$/);
  });
});
