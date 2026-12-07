"use client";
import type { Kpis } from "@/kpi/calculate";
import type { PriceState } from "./usePrice";
import { fmtNum } from "./format";

interface KpiItem {
  label: string;
  value: string | null;
  unit: string;
  /** Krátký stav pod hodnotou (zdroj nebo proč hodnota chybí). */
  note: string;
  /** Delší vysvětlení pro najetí myší. */
  detail: string;
}

function itemsFor(kpis: Kpis | null): KpiItem[] {
  const carbon = kpis?.embodiedCarbon;
  const carbonDetail =
    carbon?.status === "ok"
      ? [
          `Emise A1–A3 na m² zastavěné plochy, celkem ${fmtNum(carbon.totalKg / 1000)} t CO₂e.`,
          carbon.includesOtherParts ? "Včetně nekonfigurovaných částí stavby podle LCA referenční haly." : "",
          carbon.notIncluded.length > 0 ? `Bez údajů: ${carbon.notIncluded.join(", ")}.` : "",
          carbon.isDemo ? "DEMO data." : "",
        ].filter(Boolean).join(" ")
      : (carbon?.reason ?? "");
  return [
    { label: "Nájem", value: null, unit: "€/m²", note: "čeká na sazbu", detail: kpis?.rent.reason ?? "" },
    { label: "Energie", value: null, unit: "€/m²", note: "čeká na data", detail: kpis?.energy.reason ?? "" },
    { label: "Emise z provozu", value: null, unit: "kg CO₂e/m²", note: "čeká na data", detail: kpis?.operationalCarbon.reason ?? "" },
    {
      label: "Emise z materiálů",
      value: carbon?.status === "ok" ? fmtNum(carbon.kgPerM2) : null,
      unit: "kg CO₂e/m²",
      note: carbon?.status === "ok" ? (carbon.isDemo ? "demo · A1–A3" : "A1–A3") : "čeká na data",
      detail: carbonDetail,
    },
  ];
}

/**
 * Ukazatele na m² v levém horním rohu 3D náhledu. Hodnoty přicházejí ze serveru spolu s cenou;
 * během přepočtu zůstává předchozí výsledek ztlumený, při chybě se nic nezobrazuje jako platné.
 */
export function KpiPanel({ state }: { state: PriceState }) {
  const kpis = state.status === "ok" ? state.data.kpis : state.status === "loading" ? (state.stale?.kpis ?? null) : null;
  const stale = state.status === "loading";
  return (
    <dl className="stage-kpis" data-testid="kpi-panel" aria-label="Ukazatele na m²" aria-busy={stale} data-stale={stale || undefined}>
      {itemsFor(kpis).map((item) => (
        <div key={item.label} title={item.detail || undefined}>
          <dt>{item.label}</dt>
          <dd>
            {item.value ?? <span aria-label="není k dispozici">–</span>} <span className="kpi-unit">{item.unit}</span>
          </dd>
          <dd className="kpi-note">{item.note}</dd>
        </div>
      ))}
    </dl>
  );
}
