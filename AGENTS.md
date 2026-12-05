# Replantio UI and interaction rules

These are explicit user preferences from the local Glisse prototype work. Apply them to future changes; do not reintroduce rejected designs.

## Visual design
- Keep the minimalist floating controls. No full-width navbar, eyebrows, footers, or explanatory clutter.
- Keep the current winding-path Replantio mark and Oficina wordmark. Never restore the old canopy/tree logo.
- Keep Avenir for interface text. Use regular weight for controls, search, and result names; do not add bold to improve contrast.
- Use actual Glisse components with visible transparency and refraction. Avoid milky, pale, heavily frosted surfaces.
- Honor reduced-transparency and increased-contrast preferences with solid dark green surfaces; never layer dark glass over a white system Canvas that turns it gray.
- Default controls and analysis to dark transparent glass with clear light text and icons. Apply this consistently to hints, About, map zoom/location controls, and popups.
- The user-selected popup preset below is an explicit exception to the low-blur default.
- Preserve the MCBR mark's red color; use its light wordmark on dark surfaces.
- Avoid bright scrollbars, opaque input strips, heavy focus rectangles, and contrasting header blocks. Preserve keyboard accessibility with restrained focus treatment.

## Glass tuning
- Shift+D opens/closes local tuning controls; never intercept normal typing in text fields.
- Changes apply immediately and persist locally. Each slider has a reset beside it; also keep reset for the selected surface.
- Controls: edge highlight 0.36. Analysis: edge highlight 0.25.
- Other popups: bend -0.30, depth 0.26, dispersion 1.45, magnification 1.00, blur 4.5 px, opacity 0.30, highlight 0.34.
- Reset must use these user-approved defaults. Preserve other saved settings when adopting a specifically requested change.

## Localization
- Every user-facing feature must use the selected app language in all supported languages, including React islands, placeholders, accessible labels, loading/error states, details, charts, and dates.
- Reuse the central i18n dictionaries and shared language resolver. Do not hardcode English or pass an English locale into localized UI. Preserve scientific names and use available localized common names.
- Run translation parity and localized browser checks when adding or changing UI copy.

## Search is separate from drawing
- “Can I grow…?” replaces the Import toolbar action and opens centered Spotlight-style plant search.
- Search has one close × only. Do not expose a second browser-native search-clear ×.
- On opening, show only the search bar. No location preamble, “Current map view,” model explanation, or unsolicited loading paragraph.
- Load current-view conditions in the background. If the user types before they are ready, show the analyzing icon and “Gathering data…”. Clearing the query restores the compact empty search.
- Rank by name relevance before suitability. Exact Potato must appear before Onion matching the alias “potato onion,” regardless of scores. Keep scientific names and aliases searchable.
- Show a square species photo to the left of each result, with a quiet placeholder when unavailable.
- Replace the suitability/soil explanatory paragraph with the single action “Select area to see soil profile”. Only clicking this explicit action may close search and arm drawing; never auto-create an area. Use compact visual facts for planting method and season; use “Year-round” for a 12-month season.
- Clicking a result directly reveals its details in the search. No separate “View details” button or extra confirmation step.
- Reuse loaded conditions and scores. Opening details must not fetch the same data or rerun analysis.
- Opening search/results must NEVER create/select a polygon, save an area, change the map/hash, start a planting simulation, or overwrite the drawn-area analysis. The viewport is search context, not a planting project.
- Keep the center-point screening limitation accurate in model/details context; do not imply whole-viewport spatial sampling or certain outcomes. Do not clutter the empty search with caveats.

## Loading and simulation
- Analysis loading is a compact content-sized progress card. No empty skeleton chart/list blocks or large blank panel. Expand when results arrive.
- Loading indicators must reflect real work and missing data; never fake percentages or success.
- Simulation strip: plant name, time slider, year/date, info icon, close. Measurements and manipulation instructions belong in the collapsed info control.
- Simulation starts only through the explicit drawing/planting flow, never by searching or opening search results.

## Verification and scope
- Test search ranking, direct detail opening without extra network requests, and unchanged map geometry/storage/hash.
- Verify desktop/mobile layout and real controls. For land scanning, distinguish actual empty results from service failures, use bounded requests/caching, and support cancellation and endpoint failure.
- Local preview work stays local unless deployment is explicitly requested. Do not overwrite production or another checkout merely to show a prototype.
- Follow the parent secrets/deployment guard instructions for any separately authorized deployment.
