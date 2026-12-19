# Monthly result report

Objective: make the monthly report read month by month (the month result leads, accumulated balance is secondary) and redesign the screen with Hallmark.
Branch: `feat/monthly-result-report` from main (v1.0.41). Delivery: single-pr unless it grows past the budget. Runners: pytest (TEST_DATABASE_URL), Vitest.

## Specs

- S1: "el balance debe poder hacerse por mes y no por acumulacion". Decision (L3): "Resultado protagonista (Recommended)": the headline is the month result (income − expenses) and the comparison with the previous month; the accumulated balance stays as secondary data and the close still carries it forward to the next month.
- S2: Interpretable month to month, as an accountant reads it ("me gustaria que sea facil de interpretar mes a mes"): month result vs previous month, expense and income categories vs previous month, savings rate (share of income kept). Assumption: the savings rate is included because it was named as missing in the answer the user accepted.
- S3: "mejora el diseño usando /hallmark para que tenga un toque moderno", web and mobile, inside the locked DESIGN.md system (Kanagawa Violet tokens and faces).
- S4: The PDF follows the same reading: month result first, accumulated balance secondary.
- Non-goals: removing credit-card features; changing the close/reopen rules.

## Tasks

- [x] T1 S1-S2 backend: `resultado_mes`, `tasa_ahorro`, previous-month result and per-category previous totals in `/reportes/mensual`; `resultado` per month in `/reportes/evolucion`. Additive fields only. Route: inline. Risk: none (additive fields). RED 4 failed → GREEN 9 passed; backend suite 78 passed.
- [x] T2 S1-S3 frontend redesign (Hallmark, app screen): result-led header, figures vs previous month, month-only waterfall, tables with variation, evolution of the monthly result, secondary accumulated balance. Route: inline. RED 6 failed → GREEN; Vitest 239 passed, build OK, sloplint --scope app 0 FAIL (26b waived).
- [x] T3 S4 PDF reorder. Route: inline. RED 1 failed → GREEN 3 passed.

## Log

- L1 (2026-12-19) user: "si, borra las ramas y ademas, el balance debe poder hacerse por mes y no por acumulacion asique hace ese cambio, tambien mejora el diseño usando /hallmark para que tenga un toque moderno\n\npor otro lado vos me decis que esto ya cumple con lo que un contador ve? porque me gustaria que sea facil de interpretar mes a mes"
- L2 Branches `feat/monthly-balance-report*` deleted (remote and local) after confirming they are in origin/main.
- L3 (2026-12-19) user chose: "Resultado protagonista (Recommended)".
- L4 Route evidence: one feature, two deliverables (API fields, screen redesign) with no parallel writer reason; inline.
- L5 Hallmark run: app screen, full redesign inside locked DESIGN.md. Signature: the month strip (income against expenses) beside the result. Table heads moved to sentence case body face (Hallmark Floor 9 over DESIGN.md's tracked mono heads). Render-checked light, dark and a real 390px mobile viewport (chrome-headless-shell; headless=new clamps to 500px). Fixes from the render: Cormorant lining numerals, short "Cambio" head on mobile, negative bar label below the bar.
