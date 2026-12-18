Objective: accountant-style monthly balance per currency, month close/reopen, report screen (web + mobile) with charts and PDF export.
Branch: feat/monthly-balance-report (worktree finanzas-worktrees/monthly-balance-report, base origin/main 3fac15d). Delivery: ask-on-risk → chain strategy stacked-to-main (one branch per slice, each PR targets the previous slice).
Test runners: backend pytest (scratch venv, not in CI yet); frontend `npm test` (Vitest).

## Specs

- S1 Balance per currency: "Por moneda (Recommended)". One balance per currency; sums use only movements of that currency (`Transaccion.moneda`), original amount (`monto`, falling back to `monto_ars` when null). Equation: Saldo inicial + Ingresos − Gastos = Saldo final.
- S2 Fix `calcular_balance_neto` so a currency's net balance only includes that currency's movements; ARS behavior for ARS-only data unchanged.
- S3 Month close: "Cierre de mes (Recommended)". "Cerrar mes" stores a snapshot and carries the closing balance as next month's opening balance (`BalanceInicial`, `origen='cierre'`). A closed month's report no longer changes. "Reabrir mes" allowed.
- S4 (assumption, user-approved in plan) Movements dated in a closed month cannot be created/edited/deleted: 409 "Este mes está cerrado. Reabrilo para modificar movimientos." Only the latest closed month can be reopened. A month can be closed only if the previous month is closed or has no data.
- S5 Dates: by `fecha_transaccion` only. "No uso mas credito, asique eso podriamos quitarlo del sistema." → credit removal is a separate follow-up, out of scope.
- S6 Output: "PDF y Pantalla con grafico, usa /impeccable para diseñar la interfaz, tanto web como mobile". Charts: "Ambos" (monthly waterfall + 6–12 month evolution). Design per PRODUCT.md / DESIGN.md (Kanagawa Violet, no glassmorphism).
- S7 Report detail: ingresos and gastos by category, gastos by payment method, goal contributions, pending payments of the month, comparison with previous month.
- S8 "Reportes" reachable from the top nav and mobile nav.

## Tasks

- T1 [S1,S2,S7] Backend calculation: `calcular_resumen_mensual` + currency fix in `calcular_balance_neto` + tests. Route: inline (no writer reason). Risk: item 3 (shared calc used by dashboard). Status: done, slice 1 on feat/monthly-balance-report. RED: USD neto 240000.0 != 200.0 + 7 missing-method failures; GREEN: 9/9, backend suite 46 passed, `import main` OK.
- T2 [S3,S4] Migration + `CierreMensual` model + close/reopen + closed-month guard + tests. Route: inline. Risk: item 1 (migration). Status: pending.
- T3 [S1,S3,S7] `/api/v1/reportes` router: mensual, evolucion, cerrar, reabrir + tests. Route: inline. Status: pending.
- T4 [S6,S7,S8] Frontend view web + mobile, nav, API client, Vitest tests. Route: inline. Status: pending.
- T5 [S6] PDF export + test. Route: inline. Status: pending.

## Log

- L1 (2026-12-18) User request: "Necesito aprender manejar el programa y que sea como cuando lo administra un contador, me gustaria que me expliques y que añadieramos para poder crear el balance mensual en un reporte y que se vea en el sistema. Pregutame lo que necesites."
- L2 (2026-12-18) Answers: moneda "Por moneda (Recommended)"; cierre "Cierre de mes (Recommended)"; tarjeta "No uso mas credito, asique eso podriamos quitarlo del sistema."; exportar "PDF y Pantalla con grafico, usa /impeccable para diseñar la interfaz, tanto web como mobile"; gráfico "Ambos". Plan approved.
- L3 Findings: `calcular_balance_neto` (balance_inicial_repository.py) ignores `Transaccion.moneda` and sums `monto_ars`. Alembic chain is not linear (several heads); latest linear revision `add_segunda_fecha_pp`. No pytest in CI (commented step). Worktree created so the dirty `feat/approved-finance-ux` checkout is untouched.
- L4 Forecast: ~1500+ authored lines → over 400; chain strategy to be asked before the second commit.
- L5 T1 done: shared helpers in `backend/app/repositories/movimientos_mensuales.py` (month_range, currency_filter, amount_in_currency, sum_income_expenses) reused by `calcular_balance_neto` and new `ReporteMensualRepository` (saldo inicial with carry-forward, totals, breakdowns by category/method, goal contributions, due payments, `monedas_del_mes`). Tests in `backend/tests/test_reporte_mensual_pg.py` run against a throwaway local Postgres (`TEST_DATABASE_URL`, skipped otherwise). Behavior change: dashboard net balance per currency now excludes other currencies (intended, S2). T1 diff: 543+/25-. Running count already over 400 → chain strategy question pending before first commit.
- L6 (2026-12-18) Chain strategy answer: "stacked-to-main". Slice 1 = T1.
