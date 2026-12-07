"use client";
import { useEffect, useState } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import type { HallConfig } from "@/configurator/schema/config";
import { orthophotoImageUrl, orthophotoRotationY, orthophotoSizeM, type SiteLocation } from "@/site/geo";

/**
 * Letecký snímek ČÚZK pod halou (verze 2): když má konfigurace polohu, nahradí ilustrativní okolí skutečným.
 * Čtverec kolem středu haly, sever snímku míří na skutečný sever podle natočení haly (`orthophotoRotationY`).
 * Při chybě načtení (offline, mimo ČR) se nevykreslí nic a zůstane neutrální podklad scény.
 */
export function SiteOrthophoto({ location, dimensions, night }: { location: SiteLocation; dimensions: HallConfig["dimensions"]; night: boolean }) {
  const sizeM = orthophotoSizeM(dimensions);
  const url = orthophotoImageUrl(location, sizeM);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const maxAnisotropy = useThree((s) => s.gl.capabilities.getMaxAnisotropy());

  useEffect(() => {
    let alive = true;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(
      url,
      (t) => {
        if (!alive) return t.dispose();
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = Math.min(8, maxAnisotropy);
        setTexture(t);
        invalidate();
      },
      undefined,
      () => alive && setTexture(null),
    );
    return () => {
      alive = false;
    };
  }, [url, invalidate, maxAnisotropy]);

  useEffect(() => () => texture?.dispose(), [texture]);

  if (!texture) return null;
  return (
    <group rotation-y={orthophotoRotationY(location.bearingDeg)}>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.03} receiveShadow>
        <planeGeometry args={[sizeM, sizeM]} />
        {/* Večer se snímek ztlumí, aby odpovídal nočnímu osvětlení scény. */}
        <meshStandardMaterial map={texture} roughness={1} metalness={0} color={night ? "#5d6874" : "#ffffff"} />
      </mesh>
    </group>
  );
}
