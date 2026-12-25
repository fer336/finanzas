# Monthly balances (no carry-over) + interactive 3D report preview

Branch `feat/monthly-balance-3d` (worktree `finanzas-worktrees/monthly-3d`). Delivery: `ask-on-risk`.
Runners: backend `pytest` against the local test Postgres (port 55471), frontend `npx vitest run`, `npx eslint src`, `npx vite build`.

## Specs

- **S1 Saldo card text.** User: "si, cambiá el texto de la tarjeta saldo". The Movimientos "Saldo" card subtext must explain what it adds up: the month's opening balance plus that month's movements (replaces "Acumulado al cierre").
- **S2 Monthly balances, no carry-over.** User: "los balances deben ser mensuales y no acumulativos. no quiero arrastrar dinero de mes a mes". Decision (AskUserQuestion): "Saldo por mes, sin arrastre": each month starts at 0 or at the opening balance loaded for THAT month; the card shows "Saldo inicial del mes + movimientos del mes"; it never takes what was left over from the previous month.
  - Applies to: `/balance-inicial/neto` (Inicio, Movimientos Saldo card), the monthly report `saldo_inicial`/`saldo_final`, `/reportes/evolucion` `saldo_final`, and the month close.
  - Closing a month no longer sets the next month's opening balance, so the next month's opening balance stays editable. Only opening balances of closed months (and earlier) stay locked.
  - Inicio's "Acumulado" balance option and the Ajustes "Modo de balance" setting (accumulated history) are removed: Inicio offers "Resultado del mes" and "Saldo del mes". The Movimientos Mensual/Acumulado period filter stays (it picks which months to list; it does not carry money).
  - Stored snapshots of already-closed months are not rewritten. Their saldo fields are recomputed with the monthly rule when read; their income and expense totals stay frozen.
- **S3 Interactive 3D report preview.** User: "debe haber una previzualizacion del reporte de balance en una web usando three.js para mostrar de forms.interwctiva los.reportes". Decision (AskUserQuestion): "Dentro de Reportes": a "Vista interactiva" button in Reportes opens a 3D screen of the month being viewed. Income and expenses by category are shown as bars or blocks you can rotate, touch and open. It uses the session and real data, and the PDF can be downloaded from there.
  - Assumption: per-currency switch (ARS/USD) when the month has both; an accessible HTML list of the same data next to the canvas; reduced-motion respected; a WebGL-unavailable fallback message.

## Tasks

- [x] T1 (S2) backend: opening balance = that month's BalanceInicial or 0; neto, report, evolution, close, locks. Route: inline. Commit: 1ad6200 (RED 8 failing → GREEN 85 passed). Assess: medium, under_budget.
- [x] T2 (S1, S2) frontend copy: Saldo card, report saldo labels, PDF labels, close confirmation, Inicio balance selector, Ajustes balance mode removed. Route: inline. Commit: ce017b4 (RED 5 failing → GREEN 256 passed).
- [x] T3 (S3) 3D view: `three` dependency, scene model, lazy view, Reportes button, tests. Route: inline. Risk: item 5 (new dependency). Commit: f2824e5 (RED 3 files failing → GREEN 269 passed; build splits three into balanceScene chunk ~140 kB gzip). Assess (range origin/main, escalated item 5): high, review_due. Independent verifier: PASS S1-S3, no blockers.

## Log

- L1 (2026-12-25) User: "si, cambiá el texto de la tarjeta saldo, y los balances deben ser mensuales y no acumulativos. no quiero arrastrar dinero de mes a mes y debe haber una previzualizacion del reporte de balance en una web usando three.js para mostrar de forms.interwctiva los.reportes"
- L2 Decisions: Saldo = "Saldo por mes, sin arrastre"; 3D = "Dentro de Reportes (Recomendado)".
- L3 T1 done 1ad6200; T2 done ce017b4. Found Inicio/Ajustes accumulated balance modes; removed under S2 ("los balances deben ser mensuales y no acumulativos").
- L4 T3 done f2824e5. Screenshots (local demo, dark + light, 1366 and 390): scene renders with SwiftShader WebGL, rotate/select/currency switch work, no overflow, no console errors. Fixed during checks: camera framing (tallest bar clipped, phone too far), panel figures wrapping, dialog under the mobile bottom bar (now portal to body, z-[95]). API_AGENTS.md updated for monthly balances.
- L5 Verifier PASS (S1-S3, dependency lazy-loaded, MIT, single lockfile entry, disposal ok; backend 85 passed, frontend 269 passed). Fixed two non-blocking notes: scene now redraws when the report changes while open (test added, RED→GREEN), and a failed build disposes the partial WebGL scene.
- L6 Native review offered for range origin/main..8f920ad (medium, 27 files): user chose "Saltear esta vez" (declined). Parent spot check: backend 85 passed. Delivery (push/PR/merge/release) pending user decision.
