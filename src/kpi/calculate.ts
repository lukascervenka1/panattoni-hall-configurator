/**
 * Ukazatele na m² pro panel KPI ve 3D náhledu (verze 2, docs/V2_ZADANI.md):
 * nájem, energie, emise z provozu a emise z materiálů.
 *
 * Počítá se na serveru spolu s cenou. Emise z materiálů potřebují měrnou jednotku řádku ceníku: zdrojová data
 * uvádějí GWP na stejnou jednotku jako cenu (m² fasády, m² zastavěné plochy, m² střechy bez světlíků, kus doku…).
 * Klient z ceníku nedostane nic, jen výsledné hodnoty.
 *
 * Ukazatele, pro které ještě nejsou data (sazby nájmu podle lokality, energetický model), mají stav "pending"
 * s důvodem. Nikdy je nedopočítáváme odhadem.
 */
import type { Catalog, CategoryId } from "@/catalog/schema";
import { CATEGORY_IDS } from "@/catalog/ids";
import { quantityForBasis, type Quantities } from "@/configurator/calculations/quantities";
import type { HallConfig } from "@/configurator/schema/config";

export interface KpiPending {
  status: "pending";
  /** Věta pro uživatele: proč hodnota zatím chybí. */
  reason: string;
}

export interface EmbodiedCarbonKpi {
  status: "ok";
  /** kg CO₂e (A1–A3) na m² zastavěné plochy, zaokrouhleno na 0,1. */
  kgPerM2: number;
  totalKg: number;
  /** Jmenovatel: zastavěná plocha haly (stejná míra jako referenční LCA). */
  areaM2: number;
  /** Zda součet obsahuje paušál za nekonfigurované části stavby z katalogu. */
  includesOtherParts: boolean;
  /** Zvolené položky, které do součtu nevstoupily (chybí GWP nebo měrná jednotka). */
  notIncluded: string[];
  isDemo: boolean;
}

export interface Kpis {
  rent: KpiPending;
  energy: KpiPending;
  operationalCarbon: KpiPending;
  embodiedCarbon: EmbodiedCarbonKpi | KpiPending;
}

export const KPI_PENDING_REASONS = {
  rent: "Sazby nájmu podle lokality zatím nebyly dodány.",
  energy: "Energetický model (spotřeba a ceny energií) zatím nebyl dodán.",
  operationalCarbon: "Emise z provozu se spočítají z energetického modelu, který zatím nebyl dodán.",
  embodiedCarbon: "Pro zvolené materiály nejsou k dispozici údaje o emisích.",
} as const;

export function computeKpis(config: HallConfig, catalog: Catalog, quantities: Quantities): Kpis {
  return {
    rent: { status: "pending", reason: KPI_PENDING_REASONS.rent },
    energy: { status: "pending", reason: KPI_PENDING_REASONS.energy },
    operationalCarbon: { status: "pending", reason: KPI_PENDING_REASONS.operationalCarbon },
    embodiedCarbon: computeEmbodiedCarbon(config, catalog, quantities),
  };
}

function categoryHasCarbonData(catalog: Catalog, categoryId: CategoryId): boolean {
  return catalog.options.some((o) => o.category_id === categoryId && o.details.gwp_kg_co2e !== null);
}

export function computeEmbodiedCarbon(config: HallConfig, catalog: Catalog, quantities: Quantities): EmbodiedCarbonKpi | KpiPending {
  const area = quantities.footprintAreaM2;
  let totalKg = 0;
  let counted = 0;
  const notIncluded: string[] = [];

  for (const categoryId of CATEGORY_IDS) {
    // Kategorie bez jakýchkoli údajů o emisích (technologie, příčky) pokrývá paušál ostatních částí stavby.
    if (!categoryHasCarbonData(catalog, categoryId)) continue;
    const option = catalog.options.find((o) => o.option_id === config.selections[categoryId]);
    if (!option) continue;
    const gwp = option.details.gwp_kg_co2e;
    const base = catalog.prices.find((p) => p.option_id === option.option_id && p.price_mode === "base");
    if (gwp === null || !base) {
      notIncluded.push(option.name_cs);
      continue;
    }
    totalKg += gwp * quantityForBasis(quantities, base.quantity_basis);
    counted += 1;
  }

  if (counted === 0 || area <= 0) return { status: "pending", reason: KPI_PENDING_REASONS.embodiedCarbon };

  const other = catalog.meta.other_parts_gwp_kg_co2e_per_m2;
  if (other !== null) totalKg += other * area;

  return {
    status: "ok",
    kgPerM2: Math.round((totalKg / area) * 10) / 10,
    totalKg: Math.round(totalKg),
    areaM2: area,
    includesOtherParts: other !== null,
    notIncluded,
    isDemo: catalog.meta.is_demo,
  };
}
