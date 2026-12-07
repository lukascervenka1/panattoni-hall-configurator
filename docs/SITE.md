# Hala na skutečném místě (krok Lokalita)

Verze 2, rozhodnutí z 2026-11-30: klient vybere libovolné místo na mapě. Vlastní pozemky Panattoni se přidají jako další vrstva, až budou dodaná data (formát a otázky v [V2_ZADANI.md](V2_ZADANI.md)).

## Jak to funguje

1. **Mapa** (`src/ui/LocationMap.tsx`, MapLibre GL 6.18.0, BSD-3): letecký snímek ČÚZK. Klient klikne na místo, nebo vloží souřadnice zkopírované z Mapy.cz či GPS (`49.1951, 16.6068`, `49,1951 16,6068`, `49.1951N, 16.6068E`). Na mapě je navy půdorys haly ve skutečném měřítku a přerušovaný obrys plánovaného areálu (manipulační plocha, parkoviště, obslužná komunikace).
2. **Natočení:** azimut podélné osy haly od severu, po 5°. Výchozí je 90°: hala vede od západu na východ a čelo se vstupem míří na jih.
3. **Konfigurace:** poloha je v `config.site.location` (`lat`, `lon`, `bearingDeg`). Změna konceptu ji zachová. Do poptávky a CRM jde jako řádek „Místo stavby“.
4. **3D** (`src/scene/SiteOrthophoto.tsx`): pod halu se načte čtvercový výřez ortofota (500–1600 m podle velikosti haly, 2048 × 2048 px, sever nahoře) a natočí se tak, aby sever snímku mířil na skutečný sever. Ilustrativní okolí (pozemek, pole, les, provoz na silnici) se schová, zůstane hala a plánovaný areál. Popisky v náhledu dostanou podklad jako v interiéru.

## Souřadnice

Osa x scény je podélná osa haly natočená na `bearingDeg`, osa z míří k čelní fasádě (`src/site/geo.ts`). Převod metrů na stupně je lokální (tečná rovina, vzorce pro WGS84). Na vzdálenost do 1 km je chyba v řádu centimetrů. Natočení textury a převod souřadnic ověřují testy v `src/site/geo.test.ts`.

## Zdroj snímku a licence

- Služba: `https://ags.cuzk.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer` (Web Mercator, dlaždice pro mapu, `export` pro 3D). Ověřeno 2026-11-30: odpovídá a povoluje CORS, takže snímek jde použít jako texturu.
- Licence: ČÚZK zveřejňuje Ortofoto ČR od 1. 7. 2023 jako otevřená data pod CC BY 4.0. Aplikace uvádí „© ČÚZK“ v mapě i v 3D náhledu. **Před ostrým provozem ověřit** podmínky prohlížecí služby (zda licence platí i pro ni a zda nejsou omezení počtu požadavků). Při velkém provozu zvážit vlastní cache dlaždic.
- Snímek pokrývá jen ČR. Mimo ni se zobrazí upozornění a 3D zůstane bez okolí.
- Prohlížeč návštěvníka načítá dlaždice přímo z ČÚZK (ČÚZK tedy vidí jeho IP adresu, nic dalšího se neposílá).

## Technické poznámky

- MapLibre 6 spouští dlaždice ve web workeru. Výchozí cestu workeru Next (Turbopack) neobslouží, proto ho `scripts/copy-maplibre-worker.mjs` před `dev` a `build` kopíruje do `public/vendor/maplibre/` (necommituje se) a mapa ho najde přes `setWorkerUrl`.
- Mapa se načítá až v kroku Lokalita (dynamický import), úvodní načtení stránky nezvětšuje.
- Kolečko myši mapu přibližuje jen se stisknutým Ctrl/⌘ (`cooperativeGestures`), aby neblokovalo posouvání panelu. Na mobilu se mapa posouvá dvěma prsty.

## Co zatím chybí

- Vrstva vlastních pozemků (GeoJSON/KML nebo čísla parcel) a kontrola, zda se hala na pozemek vejde (odstupy, zastavěnost).
- Terén: snímek leží na rovině. Výškový model DMR 5G nebo model z dronu je fáze 3.
- Vyhledávání adresy (vyžaduje geokódovací službu, např. Mapy.cz API s klíčem).
