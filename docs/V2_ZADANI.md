# Verze 2: rozpis zadání z prvního feedbacku

Zdroj: `Materials.pdf` (2026-11-30), tedy diagram toku aplikace a tabulka nadstandardních položek ASTI, plus komentář zadavatele. Hodnoty v diagramu označené `xxxx` teprve dodají. Do té doby je nevymýšlíme: aplikace je zobrazí jako „čeká na data“, nebo jako demo s jasným označením.

## Cíl a publikum

- **Klient:** vizualizace vlastní haly.
- **Komerční tým:** nástroj, který na schůzce prezentuje zákazníkovi.
- **Nově se počítá s ekonomikou provozu:** nájem EUR/m² a energie EUR/m². To mění dřívější rozhodnutí „bez nájmu a energetických tvrzení“.
- **Rozsah této verze končí nad Office.** Plocha a podlaží kanceláří zůstávají v kroku Hala. Interiér office (fit-out, kuchyně), venkovní plochy a exporty patří do další verze po ostrém provozu.
- Struktura má odpovídat **Standard Building Specification** Panattoni.

## Tok aplikace podle diagramu

| Diagram | Dnes v aplikaci | Co je potřeba |
| --- | --- | --- |
| **KPI:** Nájem EUR/m², tvořený základní halou, základní office a navýšením ASTI | Orientační investiční cena (součet materiálů) | Nový panel KPI. Základní sazby závisí na lokalitě (v diagramu šipka z „Základní hala“ do „Mapy“). U ASTI je otevřené, zda se platí hotově, nebo přes nájem. |
| **KPI:** Energie EUR/m² a z ní Emise CO₂/m² | Technologie jen ilustrativně, bez výpočtu | Energetický model: spotřeba podle zdroje tepla, obálky, osvětlení a FVE, krát ceny energie a emisní faktory. Data dodají. |
| **KPI:** Emise z materiálů CO₂/m² | GWP A1–A3 u variant a štítek nejnižší stopy | Lze počítat hned: součet GWP × množství / plocha. |
| **Lokalita a klient:** Mapa | Generické okolí | Mapa vlastních pozemků, výběr pozemku a umístění haly na něj (viz kapitola Pozemky). |
| **Lokalita a klient:** Logistika, Výroba, SBU = CityBox | Koncepty `logistics`, `production`, `city_logistics` | Výchozí hodnoty podle čísel OKA standardní haly. U SBU je potřeba dočistit změny rozměrů a kót. |
| **Lokalita a klient:** Počet zaměstnanců | Nemáme | Nový vstup. Je potřeba upřesnit, co ovlivňuje (parkování, šatny, velikost office?). |
| **Hala:** Rozměry a tvar, délka, šířka, výška | Ano, včetně tvaru L | Přichytávání na **rastr PNT** (dnes jen orientační 24 × 12 m). Změna rozměru přepočítá m² všech kategorií, což už funguje. |
| **Hala:** Kanceláře, plocha a podlaží | Krok „Zázemí“ | Přesunout do kroku Hala. |
| **Materiály:** Cladding, Superstructure, Floors, Roofing, Loading Dock & Drive-in, Skylights & Windows | Kategorie existují, varianty jsou demo | Varianty podle Standard Building Spec. Atributy tloušťka, součinitel U, GWP a **toxicita** (nové pole). Minimální počty doků a vjezdů podle WB. |
| **Energetika:** zdroj tepla, tedy TČ + ELE (výchozí), TČ + CZT, CZT, nebo plyn | Vytápění haly a office zvlášť | Jeden výběr zdroje tepla se 4 variantami. |
| **Energetika:** FVE, nabíjení osobních a nákladních aut, baterie | FVE 30 / 60 % | Počty nabíjecích míst (osobní a nákladní) a baterie. Ve 3D nabíječky na parkovišti, u doků a bateriový kontejner. |
| Office, External areas | Kancelář jako objem | **Další verze.** |
| Export: PDF katalog, výkresy (šablona RG?), změny ASTI v PDF, zadání pro OKA a RG | Export JSON a obrázku | **Další verze.** Pro komerční tým je ale klíčový, rozhodne se po ostrém provozu. |

## Nadstandard ASTI (tabulka z PDF)

Tabulka má 56 skupin položek: 1–40 hala, 41–56 office. Obsahuje jen jednotky (m², ks, bm, kpl, kWp, kVA), **žádné ceny**.

- **Hala:** světlá výška nad 10 m, LED 300–500 lx a senzory, nucené větrání, vytápění na 21 °C, únosnost podlahy 7–20 t/m², povrchy podlahy, barvy fasády RAL, světlíky navíc, mezipatro 500–2000 kg/m², přístřešky nad doky, žaluzie na fasádě, doky a vjezdy (jumbo, zakládací klíny, vzduchové clony, tunelové těsnění, opěrné zdi), rovinnost podlahy (DIN 15185 a 18202), výtahy, sprinklery v regálech, záložní generátory 40–800 kVA, nabíjení akumulátorů, protipožární stěny a vrata, rychloběžná vrata, okna do haly, betonové plochy, lisy na odpad, plot, lapol, kuřárna, cyklostání, nabíjení elektroaut, ACS, vestavby, CCTV, výrobní upgrade, tepelná čerpadla (VRV, rooftop, centrální VZT), FVE, trafostanice a připojovací poplatek.
- **Office:** příčky a podhledy, sprinklery, klimatizace, zdvojená podlaha, výtah, řízení IT místnosti, sanita, UPS, senzory, čtečky karet, kabeláž, turnikety, parkovací systém, slaboproud, dveře a okna, žaluzie. Tato část patří do další verze spolu s Office.

**Návrh:** v kroku Materiály a Energetika se ukáže jen to, co mění vzhled nebo KPI. Kompletní seznam ASTI bude samostatný přehled „Nadstandard“, s množstvím odvozeným z rozměrů haly (m², bm) nebo zadaným ručně (ks). Výsledek se promítne do KPI nájmu: buď jako jednorázová platba, nebo jako navýšení nájmu podle anuity (doba nájmu, výnos).

## Pozemky: hala na skutečném místě

Úkol je proveditelný postupně. Každá fáze sama o sobě přináší viditelný výsledek.

**Fáze 1: pozemek na mapě (2D)**
- Data: seznam pozemků s hranicí, ideálně GeoJSON nebo KML z GISu. Případně katastrální území a čísla parcel, ze kterých hranice načteme z katastru ČÚZK.
- Mapa: MapLibre GL s ortofotem ČÚZK (otevřená data, licenci ověříme) a markery pozemků.
- Hala se do pozemku vloží jako půdorys: posun, otočení, kontrola, zda se vejde. Volitelně odstupy, zastavěnost v % a maximální výška, pokud pro pozemek existují regulativy.

**Fáze 2: hala na pozemku ve 3D**
- Generické okolí v 3D scéně nahradí výřez ortofota v metrech (lokální souřadnice kolem středu pozemku, chyba na 1 km je v řádu centimetrů).
- Přidá se hranice pozemku a hala s areálem (parkování, doky, kamiony) otočený podle umístění z fáze 1.
- Klient tak uvidí skutečné sousedy, silnice a příjezd.

**Fáze 3: reálný terén a model z dronu**
- Diagram zmiňuje „areál z dronu: mračno bodů a sítě“. Fotogrammetrický model z dronu (Pix4D, DJI Terra, Agisoft) se exportuje jako glTF se souřadnicemi, zmenší se přes `gltf-transform` (meshopt, KTX2) a načte jako podklad scény.
- Alternativa bez dronu je terén DMR 5G z ČÚZK.
- Fotorealistické 3D dlaždice (Google, Cesium) jsou placené a mají licenční podmínky. Jsou to až poslední možnost.

**Citlivost:** seznam vlastněných pozemků je obchodní informace. Pokud aplikaci vidí i klient bez doprovodu, mapa všech pozemků by měla být jen v režimu komerčního týmu, klient uvidí jen pozemek ze své nabídky.

## Úkoly

**A. Lze začít hned s demo daty (jasně označenými)**
1. ~~Nový tok kroků~~ **hotovo (2026-11-30):** Lokalita (koncept + počet zaměstnanců) → Hala (rozměry, doky a vrata, kanceláře) → Materiály (konstrukce, střecha, vrata a okna, dispozice) → Energetika → Náhled s poptávkou. Doky zůstaly v kroku Hala (rozhodnutí 2026-11-30).
2. ~~Panel KPI~~ **hotovo (2026-11-30):** vlevo nahoře ve 3D náhledu, serverový výpočet spolu s cenou. Nájem, energie a emise z provozu zobrazují „čeká na sazbu/data“. Volitelně může sazbu na schůzce zadat obchodník (zatím ne).
3. ~~Emise z materiálů CO₂/m²~~ **hotovo:** z GWP v katalogu plus paušál nekonfigurovaných částí podle LCA referenční haly (viz `docs/PRICING.md`).
4. ~~Krok Energetika~~ **hotovo:** jeden zdroj tepla (4 varianty, dřívější vytápění haly a administrativy zrušeno), FVE, osvětlení, baterie a počty nabíjecích míst. Ve 3D: venkovní jednotky TČ, stojany u parkoviště a na manipulační ploše, bateriový kontejner. Spotřeba se zatím nepočítá.
5. Režim „Klient“ a „Obchod“: co vidí kdo (sazby, mapa pozemků).
6. ~~Pozemky fáze 1 a 2~~ **hotovo (2026-11-30) pro libovolné místo:** mapa s leteckým snímkem ČÚZK v kroku Lokalita, umístění kliknutím nebo souřadnicemi, natočení haly, ve 3D hala na skutečném snímku (viz [SITE.md](SITE.md)). Vrstva vlastních pozemků a kontrola, zda se hala vejde, čekají na data.

**B. Čeká na data**
7. Rastr PNT a čísla OKA standardních hal pro Logistiku, Výrobu a SBU.
8. Varianty materiálů (`xxxx`) s tloušťkou, U, GWP a toxicitou.
9. Sazby nájmu (hala a office) podle lokality a ceny položek ASTI.
10. Energetický model: spotřeby, ceny a emisní faktory.
11. Seznam pozemků s hranicemi, případně model z dronu.

**C. Další verze**
12. Office (konstrukce a obálka, PNT standard a varianty, interiér, kuchyně), venkovní plochy, exporty (PDF katalog, výkresy, ASTI v PDF, zadání pro OKA a RG).

## Otevřené otázky

1. Nájem je EUR/m² měsíčně, nebo ročně? Jedna sazba za lokalitu, nebo zvlášť hala a office?
2. ASTI se platí hotově, nebo přes nájem? Pokud přes nájem, jaká je doba a výnos (yield)?
3. Energie EUR/m² ročně? Kdo dodá model spotřeby (OKA?), ceny energií a emisní faktory?
4. Co přesně je rastr PNT (např. 12 × 24 m) a jaký je krok délky a šířky?
5. K čemu slouží počet zaměstnanců?
6. Co znamenají zkratky OKA, RG a WB a kdo je vlastníkem dat?
7. Pozemky: v jakém formátu je máte (GIS, KML, čísla parcel), existují regulativy a máte už modely z dronu?
8. Smí klient vidět nájem a mapu všech pozemků, nebo jen obchodník?
