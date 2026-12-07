"use client";
import { ruleRange } from "@/configurator/rules/validate";
import { useConfigStore } from "@/configurator/state/config-store";
import { useUiStore } from "@/configurator/state/ui-store";
import { CategoryBlock } from "./MaterialSections";
import { ParameterField } from "./ParameterField";

/** Kamera ukáže, kde nabíjecí místa stojí: osobní u parkoviště před halou, nákladní za doky. */
function showChargers(view: "perspective" | "rear") {
  const ui = useUiStore.getState();
  ui.setRoofHidden(false);
  ui.setRoofExploded(false);
  if (ui.viewPreset !== view) ui.setViewPreset(view);
}

/**
 * Krok Energetika podle diagramu: zdroj tepla, FVE, nabíjení osobních a nákladních aut, baterie.
 * Osvětlení haly sem patří kvůli spotřebě. Nic z toho zatím nepočítá spotřebu ani náklady (KPI čekají na data).
 */
export function EnergySection() {
  const catalog = useConfigStore((s) => s.catalog);
  const config = useConfigStore((s) => s.config);
  const set = useConfigStore((s) => s.setParameter);
  const cars = ruleRange(catalog, config.productId, "car_chargers");
  const trucks = ruleRange(catalog, config.productId, "truck_chargers");

  return (
    <div className="grid gap-5">
      <div className="equipment-panel">
        <CategoryBlock categoryId="heat_source" initiallyOpen />
        <CategoryBlock categoryId="photovoltaics" />
        <CategoryBlock categoryId="battery" />
        <CategoryBlock categoryId="lighting" />
      </div>
      <section className="energy-charging grid gap-5" aria-labelledby="charging-heading">
        <h3 id="charging-heading" className="hall-subheading">Nabíjení vozidel</h3>
        <ParameterField
          label="Nabíjecí místa pro osobní auta"
          unit="míst"
          value={config.energy.carChargers}
          min={cars.min ?? 0}
          max={cars.max ?? 40}
          step={cars.step ?? 1}
          onChange={(v) => { showChargers("perspective"); set("car_chargers", v); }}
          hint="Stojany u parkovacích stání nejblíže vstupu do administrativy."
        />
        <ParameterField
          label="Nabíjecí místa pro nákladní auta"
          unit="míst"
          value={config.energy.truckChargers}
          min={trucks.min ?? 0}
          max={trucks.max ?? 12}
          step={trucks.step ?? 1}
          onChange={(v) => { showChargers("rear"); set("truck_chargers", v); }}
          hint="Stojany na okraji manipulační plochy v ose doků, nejméně 12 m od sebe."
        />
      </section>
      <p className="field-hint m-0">
        Technologie ukazujeme jen ilustračně. Nejde o výpočet spotřeby, výroby energie ani úspor. Cena alternativ vyžaduje individuální kalkulaci.
      </p>
    </div>
  );
}
