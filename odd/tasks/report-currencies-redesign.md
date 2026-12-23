# Report in all currencies, report redesign and layout fixes

Objective: show ARS and USD together (Movimientos, monthly report, PDF), redesign the monthly report, fix desktop/mobile layout.
Branch: `feat/report-all-currencies` (worktree `~/work/finanzas-worktrees/report-currencies`). Delivery: single PR to main + release (user asked for merge + release each round). Tests: vitest (frontend), pytest + local Postgres `TEST_DATABASE_URL` (backend). Visual checks: local demo stack + Playwright screenshots (scratchpad).

## Specs

- S1 Report shows both currencies together. User: "Juntos, si esta convertido a pesos, en pesos pero que muestre que se convirtio y a que cambio. Y sino que muestre solo los dolares o el efectivo en ARS si lo precede". Converted movements (stored ARS with `tasa_cambio > 1`) show "Convertido de USD X a ARS Y".
- S2 Income must be visible like expenses. User: "Los ingresos tambien se deben ver en el reporte, ... pero los ingresos se debe ver irgual con una lista o pestaña desplegable."
- S3 Report redesign. User: "deberias usar un tipo de reporte mas moderno y bonito". Chosen: "Resumen + listas desplegables": a strip per currency (ARS and USD side by side: entró, salió, resultado, saldo); below, "Ingresos" and "Gastos" blocks where each category is a row with a % bar that expands its movements; charts and due payments at the end; one column on mobile. Keep Kanagawa identity (PRODUCT.md / DESIGN.md).
- S4 PDF: one file with every currency (pesos first), balance of each, conversion note, no characters the PDF font cannot draw (emoji showed as "C e r v e z a Ø<ßz").
- S5 Movimientos balance in both currencies. User: "el balance en mobimientos debe mostrar el saldo en las dos monedas si lo requiere no solo la que esta en pesos porque sino tengo discrepancia." Chosen "Las dos cosas": each card (Ingresos, Gastos, Balance) shows ARS and USD, plus a "Saldo" card with the accumulated balance per currency (same figure as Reportes).
- S6 Layout. User: "deberias revisar nuevamente el diseño del programa porque no encuadra correctamente ni la version web ni la version mobile." Found: at 1366px the top nav overflows (last icon cut); report month arrow covered by artwork; mobile Movimientos KPI amounts truncated ("$ 1.040.0…"); filter pills overflow with no affordance. Chosen for nav: "Agrupar en 'Más'": visible Inicio, Movimientos, Vencimientos, Objetivos, Reportes; Inversiones and Ajustes go to a "Más" menu on notebook widths; search collapses to an icon that expands; large screens unchanged.
- S7 Design work uses the impeccable skill (user: "para el diseño fijate de usar alguna skill moderna como hallmark o impeccable"); register: product.

## Tasks

- T1 S1,S2 backend income movimientos + convertido_de — inline — done c7d1c5c (83 backend tests).
- T2 S4 PDF all currencies + conversion + sanitize — inline — done 71e759e.
- T3 S1,S2,S3 report redesign: panel per currency, collapsible Ingresos/Gastos ledgers — inline — done e23adbc, f1da5d3 (mobile margins).
- T4 S5 Movimientos cards ARS+USD + Saldo card — inline — done 50cd07d.
- T5 S6 top nav "Más" + collapsible search below 1600px — inline — done 0d72dd6.
- T6 S6 mobile tabs 2x2, KPI 2x2, period label casing — inline — done ee7b55d.
- T7 verify — frontend 255/255, build ok, lint 0 errors (7 pre-existing warnings in untouched files); screenshots 1280/1366/1536/390 no overflow. Pending: PR, merge, release (needs user OK).

## Log

- L1 (2026-12-23) User, verbatim: "los balances, estan bien pero no mestra el balance en dolares muestra solo todo en pesos a lo que genera discrepancia" + answers to the currency question (S1).
- L2 (2026-12-23) User, verbatim: "Los ingresos tambien se deben ver en el reporte, deberias usar un tipo de reporte mas moderno y bonito, pero los ingresos se debe ver irgual con una lista o pestaña desplegable. ademas deberias revisar nuevamente el diseño del programa porque no encuadra correctamente ni la version web ni la version mobile. y ademas ya te explique que el balance en mobimientos debe mostrar el saldo en las dos monedas si lo requiere no solo la que esta en pesos porque sino tengo discrepancia. preguntame lo que necesites antes de avanzar, pero para el diseño fijate de usar alguna skill moderna como hallmark o impeccable"
- L3 Answers: Movimientos "Las dos cosas"; report "Resumen + listas desplegables"; nav "Agrupar en 'Más'".
- L4 Local demo: test Postgres container `finanzas-test-pg` (db `finanzas_demo`), backend :8000 with LOCAL_AUTH, vite :3100, MinIO pointed at 127.0.0.1:9 (default config points at production storage: never use it). Screenshot script: scratchpad `pw/shots.mjs` (Chromium with CORS disabled, local only).
- L5 Verification done; dark mode not captured. Next: user decides PR + merge + release v1.0.45.
