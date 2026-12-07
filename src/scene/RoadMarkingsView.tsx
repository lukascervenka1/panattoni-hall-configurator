"use client";
import { useMemo } from "react";
import { Instanced } from "./Instanced";
import type { Rect, SurroundingsLayout } from "./layout";
import { layoutRoadMarkings, layoutYardWalkways } from "./roadMarkings";

/** `walkway`: manipulační plocha je vykreslená (hala má doky), proto na ní je i červený chodník. */
export function RoadMarkings({ layout, road, night, serviceEnabled = true, walkway = false }: { layout: SurroundingsLayout; road: Rect; night: boolean; serviceEnabled?: boolean; walkway?: boolean }) {
  const markings = useMemo(() => layoutRoadMarkings(layout, road, serviceEnabled), [layout, road, serviceEnabled]);
  const yard = useMemo(() => (walkway ? layoutYardWalkways(layout) : { red: [], white: [] }), [layout, walkway]);
  const white = useMemo(() => [...markings, ...yard.white], [markings, yard]);
  return <>
    <Instanced items={white} color={night ? "#b4bdb7" : "#f4f5ee"} roughness={0.9}><boxGeometry /></Instanced>
    <Instanced items={yard.red} color={night ? "#7c3238" : "#c43e48"} roughness={0.85}><boxGeometry /></Instanced>
  </>;
}
