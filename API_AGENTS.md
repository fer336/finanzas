# Guía de API para agentes externos

Este documento es para un agente/script externo que quiere leer o cargar datos en Sistema de Gastos vía API — no para agentes que desarrollan sobre este repo.

> La URL real de tu instancia (`<tu-dominio>` en todos los ejemplos de abajo) es información de despliegue, no de este repo — no la commitees acá. Reemplazala a mano en tu copia local o pasásela al agente por variable de entorno.

## Lo más confiable: pasale el schema, no el navegador

Un agente no puede "ver" Swagger UI (`/docs`) — es una página que renderiza con JavaScript. Dale directamente el schema OpenAPI crudo:

```
https://<tu-dominio>/openapi.json
```

Eso solo alcanza para saber qué endpoints existen y qué forma tienen. Lo que sigue acá abajo son las reglas de negocio que el schema *no* explica.

## Autenticación

```bash
curl https://<tu-dominio>/api/v1/categories/ -H "Authorization: Bearer fk_live_..."
```

La API key (`fk_live_...`) se genera desde la web: Ajustes → General → "Acceso API externo". No expira salvo que se revoque. No hay forma de generarla por API — requiere un JWT humano ya logueado.

## Base URL y convenciones

- Base: `https://<tu-dominio>/api/v1`
- Todas las rutas CRUD siguen `GET /`, `GET /{id}`, `POST /`, `PATCH /{id}`, `DELETE /{id}`.
- IDs son UUID.
- Rutas sin trailing slash devuelven un 307 redirect al mismo path con `/` — mandá el trailing slash directamente para evitar el round-trip extra (ej. `/api/v1/categories/`, no `/api/v1/categories`).

## Gotchas de negocio (esto no está en el OpenAPI)

- **El signo de `monto` en transacciones es interno, no lo mandes vos.** `POST /transacciones` espera `monto > 0` siempre (`gt=0` en el schema) — el signo negativo para gastos lo aplica el backend según el campo `tipo`. Mandar un monto negativo hace fallar la validación.
- **`tipo` acepta**: `ingreso`, `gasto`, `transferencia`.
- **Carga masiva**: para cargar muchas transacciones de una, usá `POST /transacciones/bulk-create` con `{ "transactions": [...] }` (hasta 1000 filas) en vez de loopear `POST /transacciones/`. Cada item del array tiene la misma forma que el body de creación individual. La respuesta trae `created_count`, `failed_count`, `created_ids` y `errors` (primeros 10) — no asume que todo el batch se cargó si no revisás `failed_count`.
- **Marcar un vencimiento o préstamo como pagado** no es un PATCH al recurso — es `POST /pagos/registrar` con `{ "item_type": "pending_payment" | "prestamo", "item_id": "<uuid>", "monto": ..., ... }`. Esto crea el gasto real en `transacciones` y actualiza el estado del origen. Deshacer: `POST /pagos/deshacer/{id}`.
- **Comprobantes/facturas** se suben aparte a `POST /files/upload` (MinIO), que devuelve una URL — esa URL es la que va en el campo `archivo_adjunto`/`comprobante` de la transacción, no el archivo binario directo.
- **Gasto fijo/recurrente (luz, alquiler, streaming)**: no hay un flag de recurrencia en `transacciones`. El patrón es crear la transacción normal (`POST /transacciones/`, `tipo: "gasto"`) para lo que ya se pagó, y por separado un `POST /pagos-pendientes/` con `recurrente: true`, `frecuencia_recurrencia: "semanal" | "mensual" | "anual"` y `fechavencimiento` seteada al próximo período — eso es lo que hace aparecer el próximo vencimiento en Vencimientos.
- **Préstamo recibido**: `POST /prestamos/` crea el préstamo Y automáticamente una transacción `tipo: "ingreso"` por `monto_prestado` (recibir un préstamo es plata que entra) — no hace falta crearla vos aparte. La respuesta incluye `transaccion_id`. Al hacer `DELETE /prestamos/{id}` esa transacción se borra también.
- **Meses cerrados**: `POST /reportes/mensual/{YYYY-MM}/cerrar` congela el balance del mes por moneda. El body opcional `{"acumular_saldo": true}` pasa lo que sobró de cada moneda como saldo inicial del mes siguiente; sin body o con `false`, el mes siguiente arranca en 0. Solo pasan saldos positivos, y un saldo inicial cargado a mano para ese mes tiene prioridad (lo mismo vale para `/balance-inicial/neto` y `/reportes/evolucion`). Mientras el mes está cerrado, crear, editar o borrar movimientos con fecha en ese mes (incluye `/pagos/registrar`, `/pagos/deshacer`, `/prestamos`, cargas masivas) y tocar el saldo inicial de ese mes o de uno anterior responde **409** con `detail` explicando el motivo. Solo se cierran meses terminados, en orden, y solo se puede reabrir el último cerrado (`POST /reportes/mensual/{YYYY-MM}/reabrir`); al reabrirlo se deshace el arrastre y se vuelve a elegir en el próximo cierre. `GET /reportes/mensual` informa la elección en `saldo_acumulado` (`null` si el mes está abierto).
- **Resultado del mes**: cada moneda de `GET /reportes/mensual` trae `resultado_mes` (ingresos − gastos de ese mes, sin arrastrar saldos), `tasa_ahorro` (porcentaje de los ingresos que quedó; `null` si no hubo ingresos) y, en cada categoría, `total_mes_anterior`. `comparacion_mes_anterior` trae los mismos totales del mes anterior. `GET /reportes/evolucion` agrega `resultado_mes` por mes. El saldo acumulado sigue en `saldo_inicial` y `saldo_final`.

## Analizar reportes

Para analizar los balances usá `GET /reportes/analisis?mes=YYYY-MM&meses=N` (`meses` de 1 a 12, por defecto 1; el período termina en `mes`). Es de solo lectura y trae todo en una llamada:

- `formato`: `finanzas.reporte-analisis/v1`, para validar que entendés la respuesta.
- `guia`: qué significa cada campo (saldos mensuales y su arrastre, monedas separadas, conversiones, meses cerrados).
- `resumen_por_moneda`: ingresos, gastos, resultado, tasa de ahorro y gastos por categoría de todo el período, por moneda.
- `meses`: el reporte de cada mes, igual al de `/reportes/mensual` (sin los campos de los botones de la app), con cada movimiento por categoría.

```bash
curl "https://<tu-dominio>/api/v1/reportes/analisis?mes=2026-12&meses=3" -H "Authorization: Bearer fk_live_..."
```

## Endpoints principales

| Recurso | Prefijo |
|---|---|
| Transacciones | `/transacciones` *(+ `/ingresos`, `/gastos`, `/estadisticas`, `/anios`, `/bulk-create`, `/bulk-delete`)* |
| Categorías | `/categories` |
| Métodos de pago | `/payment-methods` |
| Pagos pendientes (vencimientos) | `/pagos-pendientes` |
| Préstamos | `/prestamos` |
| Objetivos de ahorro | `/objetivos` |
| Presupuestos | `/presupuestos` |
| Monedas del usuario | `/monedas-usuario` |
| Balance neto | `/balance-inicial` *(`GET /neto` para el cálculo)* |
| Reporte mensual | `/reportes/analisis?mes=YYYY-MM&meses=3`, `/reportes/mensual?mes=YYYY-MM`, `/reportes/evolucion?hasta=YYYY-MM&meses=12&moneda=ARS`, `POST /reportes/mensual/{mes}/cerrar`, `POST /reportes/mensual/{mes}/reabrir` |
| Patrimonio | `/patrimonio?mes=YYYY-MM` (lo que tenés menos lo que debés, por moneda: dinero del mes, objetivos, préstamos y vencimientos impagos se calculan; el resto se carga a mano), `/patrimonio/items`, `POST /patrimonio/items`, `PATCH /patrimonio/items/{id}`, `DELETE /patrimonio/items/{id}` |
| Cambios de moneda | `/cambios-moneda?desde=YYYY-MM-DD&hasta=YYYY-MM-DD`, `POST /cambios-moneda` (`fecha`, `moneda_origen`, `monto_origen`, `moneda_destino`, `monto_destino`, `notas`), `DELETE /cambios-moneda/{id}`. Mueve el saldo de las dos monedas sin contar como ingreso ni gasto |
| Registrar/deshacer pago | `/pagos/registrar`, `/pagos/deshacer/{id}` |
| Subir archivo (MinIO) | `/files/upload` |

Para el detalle exacto de cada request/response (campos, tipos, requeridos), leé `openapi.json` — ahí está completo y actualizado siempre, esta guía solo cubre lo que el schema no dice.
