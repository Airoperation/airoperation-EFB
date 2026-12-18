AIROPERATION EFB 0.8 — iPad TEST
Utgångspunkt: den senare utvecklingsversionen Airoperation AIP Engine 0.7.2.
Den nya utgåvan är en statisk webapp avsedd för GitHub Pages och iPad.
Behåll 0.7.2 på PC: den har en separat Python-server för svenska AIP-index
och AWC-briefing, vilket denna statiska iPad-version ännu INTE har.

INSTALLATION PÅ GITHUB PAGES (PC, ingen programmering)
1. Behåll backup av gamla GitHub-koden och spara tidigare planfil om det behövs.
2. Extrahera ZIP-filen. Inuti finns index.html, manifest.json, sw.js, två
   ikoner samt mappen planner. Öppna befintligt GitHub-repository.
3. Klicka Add file > Upload files; dra in innehållet i den extraherade mappen
   (inte själva zipfilen och inte den yttre mappen). Bevara planner-mappen.
4. Commit changes. Kontrollera att GitHub Pages byggt klart den nya versionen.
   Öppna sedan appens befintliga adress i Safari på iPad.
5. Kontrollera att rubriken visar 0.8 · iPad TEST. Om du ser den gamla
   versionen: prova en ny Safari-flik och ladda om.
6. Safari > Dela > Lägg till på hemskärmen. Öppna den sparade appen och
   välj Data / Offline > Prepare offline app + map database. Kontrollera
   cachebeskedet och prova sedan med flygplansläge. Testa på marken.

NYTT I 0.8
- 2 875 flygplatser / 1 968 navaids från befintlig OurAirports-snapshot,
  samt tidigare Natural Earth-landgränser, sjöar, städer och banor.
  Data följer med appen och behöver inte ett kart-API för baskartan.
- Flight Deck med val av flygplats och kartkategori, runwayfilter,
  bokmärken och lokala PDF-filer. Importera tillåtna original-PDF:er
  under AIP & Charts. Ange titel, källa, datum och kategori.
  PDF lagras i IndexedDB; ingen automatisk uppdatering. Visning kan variera
  på iPad, använd "Open original PDF in new tab" om inbäddning inte fungerar.
- Add Flight setup > Import filed FPL text. Klistra in en färdplan som du
  redan har. Identifierare, avgång, ankomst och route extraheras, och
  originaltext sparas med planen. En manuell import är inte ATS-validering.
- Route: DCT, entydig matchning, koordinater i grader/minuter, eventuella
  speed/level-suffix (endast punktdelen), luftvägar i tillåtna GeoJSON-data.
  Rött betyder olöst; grönt betyder hittad lokalt. Inga påhittade
  anslutningar över luckor; inga slutsatser om SID/STAR, tillstånd eller höjd.
- Terrain-knapp: OpenTopoMap online topografisk referens. Inga lokala
  höjddata, validerade bergstoppar, terrängvarningar eller MSA/MORA.
- National AIS-länkar till de tio prioriterade länderna från 0.7.2.
  Ingen automatisk hämtning av aktuella AIP/NOTAM/METAR/TAF.
- Tidigare GeoJSON-import för rutter, fixes, luftrum och geografiska
  maritima gränser; range rings; loadsheet original-PDF; temaval bevarade.
- Appskal, kartdata och kod cachelagras lokalt efter första HTTPS-besöket.
  Lagring är en webbläsarfunktion och kan raderas. Kartlager från
  externa tjänster och AIS-portaler cachelagras inte.
- Planer från 0.7.2 kan importeras via Open plan file. Lokala PDF-filer
  och GeoJSON-importer ingår inte i planexporten.

TESTSTATUS
JavaScript-syntax, ruttolkning (inklusive explicit DCT, importerad luftväg,
olösta luckor, koordinater och speed/level-suffix), FPL-extraktion,
GeoJSON-validering, HTML-ID och cachemanifest har kontrollerats.
Webbläsartest kunde inte köras på utvecklingsdatorn eftersom Chromium-
binären saknas. Ingen publicering, faktisk iPad-testning eller offline-
verifiering på fysisk enhet har utförts. Detta är inte operativt godkänt
eller validerat för navigation eller någon form av flygoperativt beslut.
AIP- och väderlänkar är vidareförda från tidigare version; deras aktuella
funktion är inte live-verifierad. Kontrollera alltid officiella källor.

KÄLLOR (från föregående version)
https://ourairports.com/data/
https://www.naturalearthdata.com/about/terms-of-use/
https://www.opentopomap.org/
https://aviationweather.gov/data/api/
Leaflet 1.9.4 (BSD-2-Clause; planner/LEAFLET_LICENSE.txt)
