// MapLibre GL 6 spouští dlaždice ve web workeru, jehož výchozí cestu bundler Next (Turbopack) neobslouží.
// Před `dev` a `build` se worker zkopíruje z nainstalované verze do public/ a mapa ho najde přes setWorkerUrl
// (src/ui/LocationMap.tsx). Kopie se necommituje, takže vždy odpovídá verzi v package-lock.json.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs");
const target = join(root, "public", "vendor", "maplibre", "maplibre-gl-worker.mjs");
mkdirSync(dirname(target), { recursive: true });
copyFileSync(source, target);
console.log("maplibre worker → public/vendor/maplibre/maplibre-gl-worker.mjs");
