"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import { useConfigStore } from "@/configurator/state/config-store";
import { useUiStore } from "@/configurator/state/ui-store";
import { layoutSurroundings } from "@/scene/layout";
import {
  DEFAULT_BEARING_DEG,
  ORTHOPHOTO,
  footprintOutline,
  insideCzechia,
  orthophotoTiles,
  parseCoordinates,
  rectRing,
  ringToLngLat,
} from "@/site/geo";
import { ParameterField } from "./ParameterField";
import { fmtNum } from "./format";

const CZ_CENTER: [number, number] = [15.47, 49.8];
const NAVY = "#001844";

type Polygon = GeoJSON.Feature<GeoJSON.Polygon>;
const polygon = (ring: Array<[number, number]>): Polygon => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } });
const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

/**
 * Krok Lokalita: klient klikne na místo stavby, hala se na leteckém snímku ČÚZK ukáže ve skutečném měřítku
 * a lze ji natočit. Poloha se uloží do konfigurace a 3D náhled pod halu načte stejný snímek.
 * Vlastní pozemky Panattoni se přidají jako další vrstva, až budou data (docs/V2_ZADANI.md).
 */
export function LocationMap() {
  const config = useConfigStore((s) => s.config);
  const setLocation = useConfigStore((s) => s.setLocation);
  const location = config.site.location;
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [coords, setCoords] = useState("");
  const [coordsError, setCoordsError] = useState<string | null>(null);
  // Klik v mapě čte aktuální natočení přes ref (handler se registruje jen jednou).
  const bearingRef = useRef(location?.bearingDeg ?? DEFAULT_BEARING_DEG);
  bearingRef.current = location?.bearingDeg ?? DEFAULT_BEARING_DEG;

  const place = (lngLat: { lon: number; lat: number }) => {
    setLocation({ lat: Number(lngLat.lat.toFixed(6)), lon: Number(lngLat.lon.toFixed(6)), bearingDeg: bearingRef.current });
    const ui = useUiStore.getState();
    ui.setRoofHidden(false);
    ui.setRoofExploded(false);
    ui.setViewPreset("perspective");
  };
  const placeRef = useRef(place);
  placeRef.current = place;

  useEffect(() => {
    let cancelled = false;
    let instance: MapLibreMap | null = null;
    import("maplibre-gl")
      .then((maplibregl) => {
        if (cancelled || !container.current) return;
        maplibregl.setWorkerUrl("/vendor/maplibre/maplibre-gl-worker.mjs");
        const start = location;
        const m = new maplibregl.Map({
          container: container.current,
          style: {
            version: 8,
            sources: {
              ortho: { type: "raster", tiles: [orthophotoTiles], tileSize: 256, maxzoom: ORTHOPHOTO.maxZoom, attribution: `Letecký snímek ${ORTHOPHOTO.attribution}` },
            },
            layers: [
              { id: "background", type: "background", paint: { "background-color": "#e8ebe5" } },
              { id: "ortho", type: "raster", source: "ortho" },
            ],
          },
          center: start ? [start.lon, start.lat] : CZ_CENTER,
          zoom: start ? 15.5 : 6.3,
          maxZoom: 19,
          cooperativeGestures: true,
          attributionControl: { compact: false },
          locale: {
            "CooperativeGesturesHandler.WindowsHelpText": "Mapu přiblížíte kolečkem se stisknutým Ctrl",
            "CooperativeGesturesHandler.MacHelpText": "Mapu přiblížíte kolečkem se stisknutým ⌘",
            "CooperativeGesturesHandler.MobileHelpText": "Mapu posunete dvěma prsty",
            "NavigationControl.ZoomIn": "Přiblížit",
            "NavigationControl.ZoomOut": "Oddálit",
            "NavigationControl.ResetBearing": "Natočit k severu",
          },
        });
        instance = m;
        m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
        m.on("load", () => {
          m.addSource("site", { type: "geojson", data: empty });
          m.addSource("hall", { type: "geojson", data: empty });
          m.addLayer({ id: "site-line", type: "line", source: "site", paint: { "line-color": "#ffffff", "line-width": 1.5, "line-dasharray": [3, 2] } });
          m.addLayer({ id: "hall-fill", type: "fill", source: "hall", paint: { "fill-color": NAVY, "fill-opacity": 0.55 } });
          m.addLayer({ id: "hall-line", type: "line", source: "hall", paint: { "line-color": "#ffffff", "line-width": 2 } });
          setReady(true);
        });
        m.on("click", (e) => placeRef.current({ lon: e.lngLat.lng, lat: e.lngLat.lat }));
        map.current = m;
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      instance?.remove();
      map.current = null;
    };
    // Mapa se vytvoří jednou; poloha a obrysy se dál jen aktualizují.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Obrys haly a areálu podle aktuálních rozměrů, polohy a natočení.
  const shapes = useMemo(() => {
    if (!location) return null;
    const site = layoutSurroundings(config);
    const area = [site.apron, site.parking, site.serviceRoad, { x0: -config.dimensions.lengthM / 2, x1: config.dimensions.lengthM / 2, z0: -config.dimensions.widthM / 2, z1: config.dimensions.widthM / 2 }];
    const bounds = {
      x0: Math.min(...area.map((r) => r.x0)),
      x1: Math.max(...area.map((r) => r.x1)),
      z0: Math.min(...area.map((r) => r.z0)),
      z1: Math.max(...area.map((r) => r.z1)),
    };
    return {
      hall: polygon(ringToLngLat(location, footprintOutline(config.dimensions))),
      site: polygon(ringToLngLat(location, rectRing(bounds))),
    };
  }, [config, location]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource("hall") as GeoJSONSource | undefined)?.setData(shapes?.hall ?? empty);
    (m.getSource("site") as GeoJSONSource | undefined)?.setData(shapes?.site ?? empty);
  }, [shapes, ready]);

  const goTo = () => {
    const p = parseCoordinates(coords);
    if (!p) {
      setCoordsError("Zadejte zeměpisnou šířku a délku, například 49.1951, 16.6068.");
      return;
    }
    setCoordsError(null);
    place(p);
    map.current?.jumpTo({ center: [p.lon, p.lat], zoom: 15.5 });
  };

  const setBearing = (bearingDeg: number) => location && setLocation({ ...location, bearingDeg });

  return (
    <div className="grid gap-4">
      <div className="location-map" ref={container} role="application" aria-label="Mapa: kliknutím umístíte halu" data-testid="location-map" />
      {failed && <p className="field-hint m-0" role="status">Mapu se nepodařilo načíst. Polohu můžete zadat souřadnicemi.</p>}
      <p className="field-hint m-0" aria-live="polite">
        {location
          ? `Hala stojí na ${fmtNum(location.lat, 5)}, ${fmtNum(location.lon, 5)}. Kliknutím jinam ji přesunete.`
          : "Klikněte do mapy na místo, kde má hala stát. Bez umístění ukazujeme ilustrativní okolí."}
      </p>
      {location && !insideCzechia(location) && (
        <p className="field-hint m-0 text-[color:var(--warn-text)]">Letecký snímek ČÚZK pokrývá jen Českou republiku; jinde se okolí nezobrazí.</p>
      )}
      <div className="field">
        <label htmlFor="site-coords" className="field-label">Souřadnice</label>
        <div className="flex gap-2">
          <input
            id="site-coords"
            className="text-input min-w-0 flex-1"
            inputMode="decimal"
            autoComplete="off"
            value={coords}
            onChange={(e) => setCoords(e.target.value)}
            onBlur={() => coords.trim() && !parseCoordinates(coords) && setCoordsError("Zadejte zeměpisnou šířku a délku, například 49.1951, 16.6068.")}
            onKeyDown={(e) => e.key === "Enter" && goTo()}
            aria-describedby="site-coords-hint"
            aria-invalid={Boolean(coordsError)}
          />
          <button type="button" className="btn" onClick={goTo}>Přejít</button>
        </div>
        <p id="site-coords-hint" className={`field-hint m-0 ${coordsError ? "text-[color:var(--warn-text)]" : ""}`}>
          {coordsError ?? "Šířka a délka, jak je zkopírujete z Mapy.cz nebo GPS."}
        </p>
      </div>
      {location && (
        <>
          <ParameterField
            label="Natočení haly"
            unit="°"
            value={Math.round(location.bearingDeg)}
            min={0}
            max={355}
            step={5}
            onChange={setBearing}
            hint="Azimut podélné osy haly od severu. Při 90° vede hala od západu na východ a vstup je na jihu."
          />
          <div>
            <button type="button" className="btn btn-sm" onClick={() => setLocation(null)}>Zrušit umístění</button>
          </div>
        </>
      )}
    </div>
  );
}
