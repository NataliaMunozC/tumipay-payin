# Observabilidad

Qué se mide para saber si el comercio puede cobrar y el pagador puede pagar, y qué se hace cuando algo falla.

> **Estado.** Lo marcado como **Implementado** está en el código. Lo marcado como **Propuesto** describe cómo se haría
> en producción: no hay Prometheus, Sentry, tableros ni alertas funcionando. Los objetivos son de referencia y se
> ajustarían con datos reales.

## Resumen

| Señal | Implementado | Propuesto |
|---|---|---|
| Web Vitals | LCP, INP y CLS en la consola del navegador, con la ruta como patrón | Enviarlos al BFF y exponerlos para Prometheus |
| Errores del navegador | `ErrorHandler` global, sin mensajes ni URL. Llegan al log del BFF | Enviarlos a Sentry, que los agrupa y avisa |
| Logs del BFF | Una línea JSON por petición, con ruta, estado y `trace_id` | Reunirlos en Loki o una herramienta similar |
| Trazas | `traceparent` desde el navegador hasta el BFF | Exportarlas con OpenTelemetry y unir todo el recorrido |
| Métricas del BFF | — | Micrometer, expuesto para Prometheus |
| Tableros y alertas | — | Grafana y Alertmanager |

## SLI y SLO

Un **SLI** es lo que se mide. Un **SLO** es el objetivo para esa medida. Todos se calculan sobre 28 días, salvo que se
indique otra cosa.

| # | SLI | SLO | Por qué importa |
|---|---|---|---|
| 1 | Web Vitals de la página de pago, percentil 75 | LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 | El pagador llega con tiempo limitado, a menudo desde el celular. Un salto de la página puede hacer que copie el dato equivocado |
| 2 | Web Vitals de la consola, percentil 75 | Los mismos valores | El comercio la usa todo el día |
| 3 | Visitas sin errores de JavaScript, por ruta | ≥ 99.5 % | Un error puede dejar la página sin instrucciones de pago |
| 4 | Peticiones a la API sin errores 5xx, por ruta | ≥ 99.9 % | Mide la disponibilidad que percibe el usuario. Los 4xx se miran aparte, porque suelen ser datos inválidos |
| 5 | Tiempo entre un cambio de estado y su aparición en pantalla, percentil 95 | ≤ 2 s | Si tarda, el pagador puede creer que su pago se perdió y enviar otro |
| 6 | Tiempo de las páginas abiertas con el canal en tiempo real conectado | ≥ 99 % | Sin canal, la página consulta cada 3 segundos: funciona, pero con más retraso y carga |
| 7 | Órdenes con pago detectado que llegan a `SETTLED` | ≥ 98 % | Es el resultado del negocio. Las demás terminan en `ON_HOLD` o `FAILED` |
| 8 | Créditos y reversos que coinciden con el historial de la orden | 100 % | Es dinero: no admite margen de error |

**Indicadores sin objetivo.** Las reconexiones por visita, las órdenes `EXPIRED` y los motivos de `ON_HOLD` se vigilan,
pero no llevan SLO, porque dependen también del pagador y de la red. Sirven para detectar cambios bruscos.

**Presupuesto de error.** Un SLO de 99.9 % permite unos 40 minutos de fallas en 28 días. Si se agota, se pausan los
cambios que no sean correcciones hasta recuperarlo.

## Cómo se implementa cada indicador

| SLI | Fuente | Métrica propuesta |
|---|---|---|
| 1 y 2 | `web-vitals` en el navegador | `web_vitals_lcp_seconds`, `web_vitals_inp_seconds`, `web_vitals_cls`, por `route` |
| 3 | `ErrorHandler` y número de visitas | `frontend_errors_total` y `page_views_total`, por `route` |
| 4 | Micrometer, ya integrado en Spring | `http_server_requests_seconds_count`, por `uri`, `method` y `status` |
| 5 | Hora del cambio y hora en que se pinta | `payin_update_delay_seconds`, por `channel` (`sse` o `polling`) |
| 6 | Canal en el navegador y en el BFF | `realtime_connected_seconds_total`, `realtime_reconnections_total`, `realtime_open_channels` |
| 7 | Cambios de estado en el BFF | `payin_transitions_total`, por `from`, `to`, `asset`, `network` y `hold_reason` |
| 8 | Consulta periódica entre `payin_status_history` y `ledger_entries` | `ledger_mismatches` |

- **Sin identificadores en las etiquetas.** El `payin_id`, el hash o el comercio crearían una serie por valor. Van en
  los logs y en las trazas.
- **SLI 5:** el evento necesita un campo nuevo con la hora del cambio, porque `server_time` es la hora del envío. En el
  navegador se compara con el reloj del servidor, no con el del dispositivo.
- **SLI 7:** la proporción se calcula por orden y no por cambio, porque un reorg puede repetir estados.
- **Envío desde el navegador:** los errores ya llegan al BFF. Los Web Vitals usarían un punto parecido, en el mismo
  origen, así la CSP no cambia. INP y CLS se emiten al cerrar la página, así que necesitan `sendBeacon` o `fetch` con
  `keepalive`.

## Web Vitals

**Implementado** en `frontend/src/app/core/web-vitals.ts`, con la librería `web-vitals`:

```json
{"metric":"LCP","value":256,"rating":"good","route":"/pay/:token"}
```

- LCP lleva la primera ruta de la visita. INP y CLS se emiten al ocultar la página, con la ruta abierta en ese momento.
- **Límite:** es una aplicación de una sola página, así que INP y CLS resumen toda la visita y no cada pantalla.

## Errores

**Implementado**

- **Navegador** (`app-error-handler.ts`): captura los errores que nadie manejó, también las promesas rechazadas y las
  fallas al arrancar. Registra el tipo, el código, el `trace_id` y la ruta como patrón. **No escribe el mensaje**, porque
  puede citar la URL con el token o datos del pagador.
- **Del navegador al log del BFF:** `POST /api/client-errors` recibe esos mismos datos y escribe una línea `WARN`. Es
  público, porque la página de pago no tiene sesión. Por eso solo acepta rutas conocidas y textos cortos con un formato
  fijo, y exige el token XSRF. El navegador envía 10 por visita como máximo y no reintenta.
- **Límite:** los errores al arrancar, o antes de la primera respuesta del BFF, se quedan en la consola.
- **BFF:** todo error responde con un código estable y un `trace_id`, sin detalles internos. En el log queda la pila de
  llamadas, sin los mensajes de las excepciones.

**Propuesto:** Sentry en el `ErrorHandler`, con mapas de código fuente privados y sin datos personales
(`sendDefaultPii: false`). `beforeSend` borraría el mensaje, la URL y las migas de navegación. Habría que permitir su
dominio en `connect-src` de la CSP.

## Logs

**Implementado:** una línea por petición, en JSON; con el perfil `dev`, en texto. Campos: `method`, `route`, `status` y
`trace_id`.

- La ruta es la plantilla (`/api/pay/{token}`), nunca la dirección real. Por eso está apagado el registro de accesos de
  Tomcat.
- No incluyen el token del enlace ni datos personales.

**Propuesto:** agregar la duración de cada petición y una línea por cambio de estado, con `payin_id`, `from`, `to`,
`version` y `trace_id`.

## Trazas

**Implementado**

1. El navegador crea un `traceparent` (estándar W3C) en cada petición de `HttpClient`.
2. El BFF continúa esa traza y escribe su `trace_id` en el log.
3. Si algo falla, la respuesta trae el mismo `trace_id`, que también queda en el error del navegador.

Así, con el `trace_id` de un error se encuentra la petición exacta en el BFF.

**Límites actuales**

- Cada petición es una traza distinta: todavía no hay una que una todo el recorrido.
- `EventSource` no permite encabezados propios, así que el canal en tiempo real no lleva `traceparent`.
- Las trazas no se exportan a ninguna herramienta.

**Propuesto**

- **Navegador:** el SDK web de OpenTelemetry, con una traza por acción del usuario.
- **BFF:** exportar por OTLP a un colector, con Tempo o Jaeger para consultarlas.
- **De la orden a la transacción:** los tramos que cambian una orden llevarían `payin.id` y `tx.hash` como atributos. El
  proceso que escucha la red corre en otro momento, así que cada traza suya se **enlazaría** con la que creó la orden
  (*span links*), en vez de mantener una abierta durante minutos. Buscar por `payin.id` mostraría la creación, la
  detección, las confirmaciones y la acreditación.

## Tableros (propuesto)

| Tablero | Para quién | Qué muestra |
|---|---|---|
| **Salud del cobro** | Producto y guardia | SLI 7 y 8, órdenes por estado, motivos de `ON_HOLD`, tiempo entre detección y acreditación |
| **Experiencia** | Frontend | Web Vitals y errores por ruta, visitas, navegador y tipo de dispositivo |
| **API y tiempo real** | Backend | Tasa, errores y duración por ruta; canales abiertos, reconexiones y retraso de los cambios |
| **SLO** | Todos | Cumplimiento y presupuesto de error que queda |

## Alertas (propuesto)

Una alerta **urgente** avisa a la persona de guardia. Una **normal** crea un ticket. Solo es urgente lo que afecta el
dinero o impide pagar.

| Alerta | Condición | Nivel | Qué acción dispara |
|---|---|---|---|
| Descuadre del ledger | `ledger_mismatches` > 0 | Urgente | Detener las acreditaciones, comparar el historial con los movimientos y corregir con un movimiento nuevo, nunca editando |
| Errores de la API | El presupuesto de error se gasta 14 veces más rápido de lo previsto, en 1 hora y en 5 minutos | Urgente | Buscar la ruta afectada, revisar la última versión y revertirla si coincide |
| Sin detecciones | Hay órdenes esperando pago y ninguna detección en 30 minutos, cuando lo habitual es que haya | Urgente | Revisar el nodo y el proceso que escucha la red |
| Pagos sin acreditar | Órdenes en `CONFIRMED` por más de 10 minutos | Urgente | Revisar el paso de acreditación y las órdenes detenidas |
| Tiempo real caído | Canal conectado < 95 % durante 15 minutos | Normal | Revisar el proxy, los tiempos de espera y las conexiones. La página sigue con consultas |
| Aumento de `ON_HOLD` | El doble de lo habitual en 1 hora | Normal | Separar por motivo: muchos `UNDERPAID` apuntan a las instrucciones; muchos `REVERTED`, a la red |
| Errores de JavaScript | > 1 % de las visitas en 30 minutos | Normal | Buscar en Sentry la ruta y la versión donde empezó |
| Web Vitals | Percentil 75 fuera del objetivo durante 1 día | Normal | Comparar con la última versión y revisar el tamaño de los archivos |

La alerta de errores mira dos ventanas para no avisar por un pico breve y para apagarse pronto cuando todo se recupera.

## Privacidad

- Ninguna señal lleva el token del enlace, ni nombre, documento o correo del pagador.
- Las rutas se escriben siempre como patrón, tanto en el navegador como en el BFF.
- Hay tests que buscan esos datos en los registros y fallan si aparecen.
