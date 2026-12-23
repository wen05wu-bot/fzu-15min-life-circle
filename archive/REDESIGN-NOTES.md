# GIS workbench redesign

Applied design-taste-frontend's contextual audit principles. This is an analysis tool, outside its landing-page scope, so the map remains the main visual rather than generated marketing imagery.

- Fixed desktop workspace with scrollable settings sidebar and persistent map.
- Removed promotional headlines, ornamental numbering and repeated result cards.
- Compared all planning objectives in a semantic table with map links.
- Official Fluent Web Components buttons and MIT-licensed Tabler icons, bundled locally.
- Light, dark and system themes. Responsive layout at 390 px and 1366 px verified in the browser.
- Existing simulated network model retained. Independent model checks passed; baseline medical coverage 69.7%, proposed coverage 100% for three new facilities.
- Browser verification: navigation, simulation, result-to-map selection, theme switching and mobile layout. No console errors observed. Lighthouse audit was not run.

Build: npm install, then npm run build. Serve dist/ with a static HTTP server. Run npm test for independent model checks. Do not rerun redesign.mjs; it is a one-time migration from the previous markup.
