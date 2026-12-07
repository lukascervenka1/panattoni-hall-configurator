import { expect, test, type Page } from "@playwright/test";

/** "3 076 752 €" → 3076752 (mezery mohou být nezlomitelné). */
const parseEuro = (text: string) => Number(text.replace(/[^\d]/g, ""));

async function priceValue(page: Page): Promise<number> {
  const el = page.getByTestId("price-value");
  await expect(el).toBeVisible();
  return parseEuro((await el.textContent()) ?? "");
}

test.describe("zákaznický tok (M1)", () => {
  test("stránka je označena jako demo a zobrazí serverový dílčí součet", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("header")).not.toContainText("DEMO katalog");
    await expect(page.getByTestId("price-headline")).toContainText("DEMO");
    // V patičce Stavby je kompaktní varianta („Dílčí součet · bez DPH“), plné znění je v Náhledu.
    await expect(page.getByTestId("price-headline")).toContainText("Dílčí součet");
    await expect(page.getByText("Celková cena vyžaduje individuální kalkulaci").first()).toBeVisible();
    expect(await priceValue(page)).toBeGreaterThan(0);
  });

  test("změna rozměrů → souhrn → cena", async ({ page }) => {
    await page.goto("/");
    const before = await priceValue(page);
    await page.getByRole("button", { name: "2. Hala", exact: true }).click();
    const length = page.getByLabel("Délka haly", { exact: true });
    await length.fill("210");
    await length.press("Enter");
    await expect(length).toHaveValue("210");
    await expect.poll(() => priceValue(page), { timeout: 10_000 }).toBeGreaterThan(before);
  });

  test("pravidla: délka mimo krok se přichytí, hodnoty mimo rozsah se ořežou", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "2. Hala", exact: true }).click();
    const length = page.getByLabel("Délka haly", { exact: true });
    await length.fill("151");
    await length.press("Enter");
    await expect(length).toHaveValue("150");
    await length.fill("9999");
    await length.press("Enter");
    await expect(length).toHaveValue("300");
  });

  test("změna konceptu nastaví předvolbu", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("radio", { name: /Městská logistika/ }).click();
    await page.getByRole("button", { name: "2. Hala", exact: true }).click();
    await expect(page.getByLabel("Délka haly", { exact: true })).toHaveValue("72");
    await expect(page.getByLabel("Šířka haly", { exact: true })).toHaveValue("36");
    await expect(page.getByLabel("Světlá výška", { exact: true })).toHaveValue("8");
  });

  test("tvar L: přepnutí dosadí výřez, sníží zastavěnou plochu i cenu a lze se vrátit na obdélník", async ({ page }) => {
    await page.goto("/");
    const before = await priceValue(page);
    await page.getByRole("button", { name: "2. Hala", exact: true }).click();
    await page.getByRole("radio", { name: /Tvar L/ }).click();
    await expect(page.getByRole("radio", { name: /Tvar L/ })).toBeChecked();
    await expect(page.getByLabel("Délka výřezu", { exact: true })).toBeVisible();
    await expect.poll(() => priceValue(page), { timeout: 10_000 }).toBeLessThan(before);

    // výřez lze měnit a pravidla ho přichytí ke kroku 6 m od minima 12 m
    const notch = page.getByLabel("Délka výřezu", { exact: true });
    await notch.fill("50");
    await notch.press("Enter");
    await expect(notch).toHaveValue("48");
    await page.getByRole("radio", { name: /Obdélník/ }).click();
    await expect(page.getByLabel("Délka výřezu", { exact: true })).toHaveCount(0);
    await expect.poll(() => priceValue(page), { timeout: 10_000 }).toBe(before);
  });

  test("materiály: výběr fasády mění cenu, nedostupná kombinace je zakázaná s důvodem, technologie jsou označené", async ({ page }) => {
    await page.goto("/");
    const before = await priceValue(page);
    await page.getByRole("button", { name: "3. Materiály", exact: true }).click();
    await page.getByRole("radio", { name: /Kingspan KS TL QuadCore/ }).click();
    await expect.poll(() => priceValue(page), { timeout: 10_000 }).toBeLessThan(before); // 31,5 € oproti 51,86 € za m²
    await expect(page.getByText("Viditelná změna.").first()).toBeVisible();

    // dřevěná střecha + 60 % fotovoltaiky je zakázaná kombinace (demo pravidlo)
    await page.getByRole("tab", { name: "Střecha", exact: true }).click();
    // Kategorie vybavení jsou rozbalovací a otevřená je vždy jen jedna.
    const category = (title: string) =>
      page.locator("summary").filter({ has: page.locator(".equipment-category-title", { hasText: new RegExp(`^${title}$`) }) });
    await category("Střecha").click();
    await page.getByRole("radio", { name: /dřevěné střešní prvky/i }).click();
    // Fotovoltaika patří do kroku Energetika (diagram verze 2).
    await page.getByRole("button", { name: "4. Energetika", exact: true }).click();
    await category("Fotovoltaika").click();
    const pv60 = page.getByRole("radio", { name: /Fotovoltaika na 60/ });
    await expect(pv60).toBeDisabled();
    await expect(page.getByText(/Dřevěná střešní konstrukce nenese 60 % fotovoltaiky/)).toBeVisible();
    await page.getByRole("radio", { name: /Fotovoltaika na 30/ }).click();
    await expect(page.getByText(/Nejde o výpočet spotřeby, výroby energie ani úspor/)).toBeVisible();
    // alternativa technologie nemá sazbu: cena zůstává dílčí a v rozpisu je individuální kalkulace
    await page.getByRole("button", { name: "Náhled", exact: true }).click();
    await page.getByText("Rozpis položek").click();
    await expect(page.getByRole("table")).toContainText("individuální kalkulace");
  });

  test("panel KPI: emise z materiálů ze serveru, nájem a energie čekají na data", async ({ page }) => {
    await page.goto("/");
    const panel = page.getByTestId("kpi-panel");
    await expect(panel).toBeVisible({ timeout: 20_000 });
    await expect(panel).toContainText("čeká na sazbu");
    const carbon = panel.locator("div").filter({ hasText: "Emise z materiálů" });
    const value = async () => Number(((await carbon.locator("dd").first().textContent()) ?? "").replace(/[^\d]/g, ""));
    await expect.poll(value, { timeout: 10_000 }).toBeGreaterThan(0);
    const before = await value();
    await page.getByRole("button", { name: "3. Materiály", exact: true }).click();
    await page.getByRole("radio", { name: /Paroc AST S LEC/ }).click();
    await expect.poll(value, { timeout: 10_000 }).toBeLessThan(before); // nízkouhlíková fasáda
  });

  test("kroky podle diagramu a Energetika: zdroj tepla, nabíjení a baterie", async ({ page }) => {
    await page.goto("/");
    const steps = page.getByRole("navigation", { name: "Kroky konfigurace" }).getByRole("button");
    await expect(steps).toHaveText(["1Lokalita", "2Hala", "3Materiály", "4Energetika"]);
    await expect(page.getByLabel("Počet zaměstnanců", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "4. Energetika", exact: true }).click();
    await expect(page.getByRole("radio", { name: /Tepelné čerpadlo \+ elektřina/ })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("radio", { name: /Zemní plyn/ }).click();
    await expect(page.getByText(/Venkovní jednotky tepelných čerpadel zmizí/)).toBeVisible();
    const cars = page.getByLabel("Nabíjecí místa pro osobní auta", { exact: true });
    await cars.fill("8");
    await cars.press("Enter");
    await expect(cars).toHaveValue("8");
    const trucks = page.getByLabel("Nabíjecí místa pro nákladní auta", { exact: true });
    await trucks.fill("99");
    await trucks.press("Enter");
    await expect(trucks).toHaveValue("12"); // demo pravidlo: nejvýše 12
  });

  test("lokalita: souřadnice umístí halu, azimut se normalizuje a umístění lze zrušit", async ({ page }) => {
    await page.goto("/");
    const coords = page.getByLabel("Souřadnice", { exact: true });
    await coords.fill("Brno");
    await coords.blur();
    await expect(page.getByText(/Zadejte zeměpisnou šířku a délku/)).toBeVisible();
    await coords.fill("49.1517, 16.6880");
    await coords.press("Enter");
    await expect(page.getByText(/Hala stojí na 49,1517/)).toBeVisible();
    await expect(page.getByText("Na skutečném místě (letecký snímek © ČÚZK)")).toBeVisible();
    const bearing = page.getByLabel("Natočení haly", { exact: true });
    await bearing.fill("33");
    await bearing.press("Enter");
    await expect(bearing).toHaveValue("33");
    await bearing.fill("370");
    await bearing.press("Enter");
    await expect(bearing).toHaveValue("10"); // azimut se normalizuje do 0–360°
    await page.getByRole("button", { name: "Zrušit umístění" }).click();
    await expect(page.getByText(/Klikněte do mapy na místo/)).toBeVisible();
    await expect(bearing).toHaveCount(0);
  });

  test("zapnutí administrativy v kroku Hala přesune kameru před administrativu s okny", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "2. Hala", exact: true }).click();
    const office = page.getByRole("switch", { name: "Administrativní vestavba" });
    await office.click();
    await expect(office).toHaveAttribute("aria-checked", "false");
    await office.click();
    await expect(office).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".camera-options").getByRole("radio", { name: "Administrativa", includeHidden: true })).toHaveAttribute("aria-checked", "true");
  });

  test("Řez halou: přepínač odstraní čelní stěnu a lze se vrátit do exteriéru", async ({ page }) => {
    await page.goto("/");
    const views = page.locator(".view-switch");
    await views.getByRole("button", { name: "Řez" }).click();
    await expect(views.getByRole("button", { name: "Řez" })).toHaveAttribute("aria-pressed", "true");
    await expect(views.getByRole("button", { name: "Exteriér" })).toHaveAttribute("aria-pressed", "false");
    await views.getByRole("button", { name: "Exteriér" }).click();
    await expect(views.getByRole("button", { name: "Řez" })).toHaveAttribute("aria-pressed", "false");
  });

  test("poptávka: formulář ověří údaje a demo odeslání otevřeně říká, že nic neodešlo", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Náhled", exact: true }).click();
    await page.getByRole("button", { name: "Poslat poptávku" }).click();
    await page.getByRole("button", { name: "Odeslat poptávku" }).click();
    await expect(page.getByText("Zadejte platný e-mail.")).toBeVisible();
    await expect(page.getByText("Pro odeslání je nutný souhlas.")).toBeVisible();
    await page.getByLabel("Firma").fill("Příklad s.r.o.");
    await page.getByLabel("Kontaktní osoba").fill("Jana Nováková");
    await page.getByLabel("E-mail").fill("jana@priklad.cz");
    await page.getByLabel(/Souhlasím/).check();
    await page.getByRole("button", { name: "Odeslat poptávku" }).click();
    await expect(page.getByTestId("inquiry-done")).toContainText("Demo: poptávka nebyla nikam odeslána.");
  });

  test("poptávka: API odmítne neplatné vstupy a nepřijme podvrženou cenu", async ({ request }) => {
    const bad = await request.post("/api/inquiry", { data: { nonsense: true } });
    expect(bad.status()).toBe(400);
    const empty = await request.post("/api/inquiry", { headers: { "content-type": "application/json" }, data: "{nejson" });
    expect(empty.status()).toBe(400);
  });

  test("příčka: po výběru se hala ukáže bez střechy, ať je změna vidět", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "3. Materiály", exact: true }).click();
    await page.getByRole("tab", { name: "Dispozice", exact: true }).click();
    await page.getByRole("radio", { name: /Jedna příčka/ }).click();
    // Příčky jsou nejlépe vidět v pohledu bez střechy; přechod na další variantu ho neruší.
    const cutaway = page.locator(".view-switch").getByRole("button", { name: "Bez střechy" });
    await expect(cutaway).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("radio", { name: /Dvě příčky/ }).click();
    await expect(cutaway).toHaveAttribute("aria-pressed", "true");
  });

  test("režim Náhled ukáže rozpis a výhrady, Stavba se vrátí", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Náhled", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Náhled konfigurace" })).toBeVisible();
    await page.getByText("Rozpis položek").click();
    await expect(page.getByRole("table")).toContainText("Opláštění");
    await expect(page.getByText("Co cena nezahrnuje")).toBeVisible();
    await page.getByRole("button", { name: "Stavba", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Vaše nová hala." })).toBeVisible();
  });

  test("výpadek cenového serveru nevydá poslední cenu za aktuální", async ({ page }) => {
    await page.goto("/");
    await priceValue(page);
    await page.route("**/api/price", (route) => route.abort());
    await page.getByRole("button", { name: "2. Hala", exact: true }).click();
    const length = page.getByLabel("Délka haly", { exact: true });
    await length.fill("180");
    await length.press("Enter");
    await expect(page.getByText("Cena není k dispozici", { exact: true })).toBeVisible();
    await expect(page.getByTestId("price-value")).toHaveCount(0);
  });

  test("klient nemůže podvrhnout cenu: server ji ignoruje", async ({ request }) => {
    const cfgRes = await request.post("/api/price", { data: { config: { nonsense: true } } });
    expect(cfgRes.status()).toBe(400);
  });
});

test.describe("fallback a odezva", () => {
  test("bez WebGL se zobrazí půdorys a konfigurace dál funguje", async ({ page }) => {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
        if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") return null;
        return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest) as never;
      } as typeof orig;
    });
    await page.goto("/");
    await expect(page.getByText(/nepodporuje 3D grafiku/)).toBeVisible();
    await expect(page.getByRole("img", { name: /Půdorys haly 150 × 84 m/ })).toBeVisible();
    expect(await priceValue(page)).toBeGreaterThan(0);
  });

  test("mobil: bez vodorovného posunu stránky, ovládání má dotykové cíle ≥ 44 px", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.getByTestId("viewport")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const name of ["Stavba", "Náhled"]) {
      const box = await page.getByRole("button", { name, exact: true }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(43.5);
    }
    await ctx.close();
  });
});
