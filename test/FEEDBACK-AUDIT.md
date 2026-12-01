# Feedback checks — December 1, 2026

The deployed model baseline is 3f9318a. This change does not alter species envelopes or scoring rules.

| Report | Evidence in current code | Result |
|---|---|---|
| Food category missing | 702 species carry food or fruit tags, but food was absent from the use selector; defaults selected native trees | New edible preset selects food OR fruit, all growth forms and all origins; invasive exclusions remain |
| Hazelnut missing around Ordu | test/check.mjs uses an Ordu climate fixture and country-native evidence | Existing test passes at score >= 0.4, with a frost penalty. This is not an independent validation of the entire region |
| Apricot missing in Malatya | Existing fixture checks that rainfed rainfall limits remain, alongside irrigation tests elsewhere in the suite | Search now exposes low-score species and the limiting factors; irrigation explanation requires a positive score change when actually rescored |
| Vitex recommended around İncesu despite cold | Existing fixture tests -20.6 C and country-native evidence | Existing test passes with frost penalty and score <= 0.5. Marginal ranking remains possible and should not be interpreted as verified survival |
| Familiar plants absent from recommendations | Native/tree/use filters excluded species while search bypassed those filters | Search explicitly identifies current-filter exclusions, model factors and missing database matches |

These are targeted regression checks using existing saved fixtures, not a new ground-truth benchmark or a replay of all 91 submitted polygons. Reports about cherries, olives, local climate and other crops still require individual field/source validation. No report is automatically treated as a verified botanical fact.

New feedback includes a bounded context object: app and model versions, query, filters, site inputs, and up to five expanded or searched species with scores/factors/scoring evidence. Run scripts/feedback_context.sql before expecting these snapshots in the database. The server falls back to saving the original message if PostgREST reports the context column missing, to avoid losing feedback during rollout. The old Supabase management token returned 401 on December 1; migration remains pending until authorized credentials are refreshed or the SQL is run in the dashboard.
