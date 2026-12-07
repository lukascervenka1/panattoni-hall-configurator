"use client";
import { useEffect, useRef } from "react";
import type { PublicCatalog } from "@/catalog/public";
import { ConfigProvider, useConfigStore } from "@/configurator/state/config-store";
import { CONFIG_STEPS, useUiStore } from "@/configurator/state/ui-store";
import { ConceptSection, DimensionsSection, EmployeesField, OfficeSection, OpeningsSection } from "./Controls";
import { EnergySection } from "./EnergySection";
import { LocationMap } from "./LocationMap";
import { MaterialNavigation, MaterialSections } from "./MaterialSections";
import { IconArrow, IconBuild, IconEye } from "./icons";
import { PriceBreakdown, PriceHeadline } from "./PriceCard";
import { InquiryForm } from "./InquiryForm";
import { Summary } from "./Summary";
import { usePrice } from "./usePrice";
import { Viewport } from "./Viewport";

function Header() {
  const mode = useUiStore((s) => s.mode);
  const setMode = useUiStore((s) => s.setMode);
  return (
    <header className="showroom-header">
      <a href="/" className="brand-link" aria-label="Panattoni – konfigurátor hal">
        <img src="/brand/logo-leaf-navy.svg" alt="Panattoni" width={174} height={26} />
        <span className="brand-divider" aria-hidden="true" />
        <span className="brand-product">Konfigurátor hal</span>
      </a>
      <div className="header-actions">
        <nav aria-label="Režim" className="seg mode-switch">
          <button type="button" aria-pressed={mode === "build"} onClick={() => setMode("build")}><IconBuild /><span>Stavba</span></button>
          <button type="button" aria-pressed={mode === "preview"} onClick={() => setMode("preview")}><IconEye /><span>Náhled</span></button>
        </nav>
      </div>
    </header>
  );
}

const MATERIALS_STEP = CONFIG_STEPS.findIndex((s) => s.section === "materials");

function StepNavigation() {
  const step = useUiStore((s) => s.step);
  const setStep = useUiStore((s) => s.setStep);
  return (
    <nav className="step-navigation" data-compact={step === MATERIALS_STEP} aria-label="Kroky konfigurace">
      {CONFIG_STEPS.map((item, i) => (
        <button key={item.section} type="button" aria-label={`${i + 1}. ${item.label}`} aria-current={step === i ? "step" : undefined} onClick={() => setStep(i)}>
          <span className="step-number">{i + 1}</span><span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}

function BuildPanel({ price }: { price: ReturnType<typeof usePrice> }) {
  const step = useUiStore((s) => s.step);
  const setStep = useUiStore((s) => s.setStep);
  const setMode = useUiStore((s) => s.setMode);
  const scrollRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const previousSection = useRef<string | null>(null);
  const active = CONFIG_STEPS[step]!;
  const isMaterials = active.section === "materials";
  const equipmentSection = useUiStore((s) => s.openSection);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
    if (step === MATERIALS_STEP && previousStep.current === MATERIALS_STEP && previousSection.current !== equipmentSection && window.matchMedia("(max-width: 1023px)").matches) {
      const content = scrollRef.current;
      const navigation = content?.previousElementSibling;
      if (content && navigation instanceof HTMLElement && navigation.classList.contains("equipment-navigation")) {
        const stickyTop = Number.parseFloat(getComputedStyle(navigation).top) || 0;
        window.scrollBy({ top: content.getBoundingClientRect().top - stickyTop - navigation.offsetHeight, behavior: "instant" });
      }
    }
    if (previousStep.current !== step) headingRef.current?.focus({ preventScroll: true });
    previousStep.current = step;
    previousSection.current = equipmentSection;
  }, [step, equipmentSection]);
  return (
    <>
      <div className={`panel-intro${isMaterials ? " equipment-intro" : ""}`}><h1>Vaše nová hala.</h1>{!isMaterials && <p>Od první představy k vlastnímu prostoru.</p>}</div>
      <StepNavigation />
      {isMaterials && <MaterialNavigation />}
      <div className="panel-scroll" ref={scrollRef}>
        <div className={`step-content${isMaterials ? " equipment-content" : ""}`} key={step}>
          {!isMaterials && <div className="step-heading"><p className="step-counter">Krok {step + 1} z {CONFIG_STEPS.length}</p><h2 ref={headingRef} tabIndex={-1}>{active.title}</h2><p>{active.description}</p></div>}
          {active.section === "location" && <>
            <ConceptSection embedded />
            <h3 className="hall-subheading">Místo stavby</h3>
            <LocationMap />
            <h3 className="hall-subheading">Klient</h3>
            <EmployeesField />
          </>}
          {active.section === "hall" && <>
            <h3 className="hall-subheading">Rozměry a tvar</h3>
            <DimensionsSection embedded />
            <h3 className="hall-subheading">Nakládací doky a vrata</h3>
            <OpeningsSection embedded />
            <h3 className="hall-subheading">Kanceláře</h3>
            <OfficeSection embedded />
          </>}
          {isMaterials && <MaterialSections />}
          {active.section === "energy" && <EnergySection />}
        </div>
      </div>
      <div className="panel-footer build-footer">
        <PriceHeadline state={price.state} onRetry={price.retry} compact />
        <div className="step-actions">
          <button type="button" className="btn back-button" disabled={step === 0} onClick={() => setStep(step - 1)} aria-label="Předchozí krok"><IconArrow back /></button>
          <button type="button" className="btn btn-primary next-button" onClick={() => step < CONFIG_STEPS.length - 1 ? setStep(step + 1) : setMode("preview")}>
            {step < CONFIG_STEPS.length - 1 ? "Pokračovat" : "Zobrazit konfiguraci"}<IconArrow />
          </button>
        </div>
      </div>
    </>
  );
}

function PreviewPanel({ price }: { price: ReturnType<typeof usePrice> }) {
  const setMode = useUiStore((s) => s.setMode);
  return (
    <>
      <div className="panel-intro preview-intro"><p className="step-counter">Váš návrh</p><h1>Náhled konfigurace</h1><p>Prostor přizpůsobený vašim potřebám.</p></div>
      <div className="panel-scroll preview-content"><Summary withPlan /><PriceBreakdown state={price.state} /><InquiryForm /></div>
      <div className="panel-footer"><PriceHeadline state={price.state} onRetry={price.retry} /><button type="button" className="btn btn-primary next-button" onClick={() => setMode("build")}><IconBuild />Upravit konfiguraci</button></div>
    </>
  );
}

/** Krok Hala: po zapnutí administrativy kamera ukáže čelní část s okny, vstupem a parkovištěm. */
const HALL_STEP = CONFIG_STEPS.findIndex((s) => s.section === "hall");

function useOfficeFocus() {
  const step = useUiStore((s) => s.step);
  const enabled = useConfigStore((s) => s.config.office.enabled);
  const previous = useRef<{ step: number; enabled: boolean } | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = { step, enabled };
    if (step !== HALL_STEP || !enabled || !before || before.step !== HALL_STEP || before.enabled) return;
    const ui = useUiStore.getState();
    ui.setRoofHidden(false);
    ui.setRoofExploded(false);
    ui.setViewPreset("office");
  }, [step, enabled]);
}

function Shell() {
  const mode = useUiStore((s) => s.mode);
  const config = useConfigStore((s) => s.config);
  const price = usePrice(config);
  useOfficeFocus();
  return (
    <div className="showroom-shell">
      <Header />
      <main className="workspace" data-mode={mode}>
        <section className="stage" aria-label="3D náhled haly"><Viewport price={price.state} /></section>
        <div className="panel" role="region" aria-label={mode === "build" ? "Konfigurace" : "Náhled a souhrn"}>
          {mode === "build" ? <BuildPanel price={price} /> : <PreviewPanel price={price} />}
        </div>
      </main>
    </div>
  );
}

export function Configurator({ catalog }: { catalog: PublicCatalog }) {
  return <ConfigProvider catalog={catalog}><Shell /></ConfigProvider>;
}
