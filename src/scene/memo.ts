/**
 * Porovnání props pro React.memo u dětí scény. Při změně materiálu nebo technologie se konfigurace změní jen
 * ve volbách (`selections`), ale dispozice zůstane: komponenty závislé jen na dispozici se pak nepřekreslují.
 * Bez toho se při každém přepnutí znovu vykresloval celý areál, doky, kamiony i provoz (profil: stovky ms
 * ve vývojovém režimu, desítky ms v produkci), a přepínání na pomalejším počítači zadrhávalo.
 */
import type { HallConfig } from "@/configurator/schema/config";

type SiteConfig = Partial<Pick<HallConfig, "dimensions" | "openings" | "office" | "daylight" | "energy">>;

/** Stejná dispozice: rozměry, otvory, administrativa, prosvětlení a energetika (volby materiálů se neporovnávají). */
export function sameSite(a: SiteConfig, b: SiteConfig): boolean {
  if (a === b) return true;
  return JSON.stringify([a.dimensions, a.openings, a.office, a.daylight, a.energy]) === JSON.stringify([b.dimensions, b.openings, b.office, b.daylight, b.energy]);
}

/** Mělké porovnání props, jen `config` se porovná podle dispozice (`sameSite`). */
export function propsEqualBySite<P extends object>(prev: P, next: P): boolean {
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  for (const key of keys) {
    const a = (prev as Record<string, unknown>)[key];
    const b = (next as Record<string, unknown>)[key];
    if (key === "config") {
      if (!sameSite(a as SiteConfig, b as SiteConfig)) return false;
    } else if (!Object.is(a, b)) return false;
  }
  return true;
}
