# Airoperation EFB — prototype 0.1

iPad-first PWA prototype for a personal aviation information workspace.

## Included
- ICAO/IATA airport lookup with a small starter dataset.
- Flight identifier / registration lookup form (provider not connected).
- Manual ICAO FPL text import and preliminary token extraction.
- Route map using Leaflet + OpenStreetMap tiles when online.
- Local storage for saved plans and AIP source bookmarks.
- Basic app-shell service worker.

## Run
Serve this folder over HTTPS (or localhost) and open `index.html` in Safari. On iPad: Share → Add to Home Screen.

## Important limitations
This is a UI/technical prototype, NOT an operational EFB.
- No live ATS flight-plan retrieval or flight tracking provider is connected.
- No full worldwide airport/waypoint database.
- FPL parser is deliberately preliminary and must not be used to validate an ATS flight plan.
- AIP downloads are not automated; source links are bookmarks only.
- Map tiles require internet and are not cached for offline use.
- No official charts, NOTAM, METAR/TAF, navigation database, performance, W&B or dispatch calculations.
- Verify all aeronautical information with current official sources and the responsible operator. Not approved for operational use.

## Next development steps
1. Define data provider and access permissions for filed FPL / registration lookup.
2. Build country-by-country AIP source adapters and AIRAC/version tracking.
3. Add a licensed, verified worldwide airport + waypoint coordinate dataset.
4. Implement a proper ICAO FPL parser and route geometry.
5. Add secure offline chart storage, expiry flags and update workflow.
6. Validate against official publications and applicable EFB requirements before any operational use.

## Prototype 0.2
Manual route entry, unresolved token highlighting, coordinate fixes, topographic base map and ten-country AIP directory. No verified AIRAC data or airway expansion. Not for navigation.
