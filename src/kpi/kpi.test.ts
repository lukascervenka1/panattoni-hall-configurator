import { describe, expect, it } from "vitest";
import { DEMO_CATALOG } from "@/catalog/demo/build";
import { CATEGORY_IDS } from "@/catalog/ids";
import { computeQuantities, quantityForBasis } from "@/configurator/calculations/quantities";
import { computePrice } from "@/pricing/calculate";
import { cloneCatalog, configFor, patch } from "@/tests/helpers";
import { KPI_PENDING_REASONS, computeEmbodiedCarbon, computeKpis, type EmbodiedCarbonKpi } from "./calculate";

const okCarbon = (r: ReturnType<typeof computeEmbodiedCarbon>): EmbodiedCarbonKpi => {
  if (r.status !== "ok") throw new Error("očekávány emise z materiálů: " + JSON.stringify(r));
  return r;
};

/** Nezávislý přepočet podle zdrojového HTML: Σ GWP × množství + paušál ostatních částí × zastavěná plocha. */
function expectedKg(config: ReturnType<typeof configFor>) {
  const q = computeQuantities(config);
  let kg = (DEMO_CATALOG.meta.other_parts_gwp_kg_co2e_per_m2 ?? 0) * q.footprintAreaM2;
  for (const c of CATEGORY_IDS) {
    const option = DEMO_CATALOG.options.find((o) => o.option_id === config.selections[c])!;
    const base = DEMO_CATALOG.prices.find((p) => p.option_id === option.option_id && p.price_mode === "base");
    if (option.details.gwp_kg_co2e === null || !base) continue;
    kg += option.details.gwp_kg_co2e * quantityForBasis(q, base.quantity_basis);
  }
  return { kg, area: q.footprintAreaM2 };
}

describe("KPI: emise z materiálů", () => {
  it("odpovídá součtu GWP × množství plus ostatní části stavby, na m² zastavěné plochy", () => {
    for (const product of ["logistics", "production", "city_logistics"]) {
      const config = configFor(product);
      const r = okCarbon(computeEmbodiedCarbon(config, DEMO_CATALOG, computeQuantities(config)));
      const { kg, area } = expectedKg(config);
      expect(r.areaM2).toBe(area);
      expect(r.totalKg).toBe(Math.round(kg));
      expect(r.kgPerM2).toBeCloseTo(kg / area, 1);
      expect(r.includesOtherParts).toBe(true);
      expect(r.isDemo).toBe(true);
      expect(r.notIncluded).toEqual([]);
    }
  });

  it("nízkouhlíková fasáda hodnotu sníží, rozměry ji přepočítají", () => {
    const base = configFor();
    const lowCarbon = patch(base, { cladding: "cladding.paroc" });
    const kpi = (c: typeof base) => okCarbon(computeEmbodiedCarbon(c, DEMO_CATALOG, computeQuantities(c)));
    expect(kpi(lowCarbon).totalKg).toBeLessThan(kpi(base).totalKg);
    const bigger = patch(base, { length_m: base.dimensions.lengthM + 24 });
    expect(kpi(bigger).totalKg).toBeGreaterThan(kpi(base).totalKg);
  });

  it("bez paušálu ostatních částí počítá jen konfigurovatelné materiály", () => {
    const config = configFor();
    const catalog = cloneCatalog((c) => (c.meta.other_parts_gwp_kg_co2e_per_m2 = null));
    const without = okCarbon(computeEmbodiedCarbon(config, catalog, computeQuantities(config)));
    const withOther = okCarbon(computeEmbodiedCarbon(config, DEMO_CATALOG, computeQuantities(config)));
    expect(without.includesOtherParts).toBe(false);
    expect(withOther.kgPerM2 - without.kgPerM2).toBeCloseTo(73.6, 0);
  });

  it("volba bez údaje o emisích se vyjmenuje jako nezahrnutá, nepočítá se jako nula potichu", () => {
    const config = configFor();
    const catalog = cloneCatalog((c) => {
      c.options.find((o) => o.option_id === config.selections.cladding)!.details.gwp_kg_co2e = null;
    });
    const r = okCarbon(computeEmbodiedCarbon(config, catalog, computeQuantities(config)));
    expect(r.notIncluded).toEqual([catalog.options.find((o) => o.option_id === config.selections.cladding)!.name_cs]);
  });

  it("bez jakýchkoli údajů o emisích vrací čekající stav", () => {
    const config = configFor();
    const catalog = cloneCatalog((c) => c.options.forEach((o) => (o.details.gwp_kg_co2e = null)));
    expect(computeEmbodiedCarbon(config, catalog, computeQuantities(config))).toEqual({
      status: "pending",
      reason: KPI_PENDING_REASONS.embodiedCarbon,
    });
  });
});

describe("KPI: nájem a energie", () => {
  it("bez dodaných sazeb a energetického modelu se hodnoty nevymýšlejí", () => {
    const config = configFor();
    const k = computeKpis(config, DEMO_CATALOG, computeQuantities(config));
    expect(k.rent).toEqual({ status: "pending", reason: KPI_PENDING_REASONS.rent });
    expect(k.energy).toEqual({ status: "pending", reason: KPI_PENDING_REASONS.energy });
    expect(k.operationalCarbon).toEqual({ status: "pending", reason: KPI_PENDING_REASONS.operationalCarbon });
  });

  it("serverová cena vrací KPI spolu s výsledkem", () => {
    const r = computePrice(configFor(), DEMO_CATALOG);
    if (r.status !== "ok") throw new Error("očekávána platná cena");
    expect(r.kpis.embodiedCarbon.status).toBe("ok");
    expect(r.kpis.rent.status).toBe("pending");
  });
});
