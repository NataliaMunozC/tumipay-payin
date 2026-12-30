# ADR 0002: Estado y datos remotos

- **Estado:** aceptado
- **Fecha:** 2026-12-30 (decidido el 2026-12-28)
- **Spec:** `docs/specs/2026-12-28-flujo-minimo-payin/`

## Contexto

Casi todo el estado de la interfaz viene del BFF: la orden, el catálogo de redes y la sesión. Cambia por peticiones, por el canal en tiempo real y por el polling. Cada pantalla usa sus propios datos, y casi nada se comparte entre pantallas. La interfaz nunca calcula estados ni saldos.

Hay que decidir dónde vive ese estado y cómo llega a los componentes.

## Alternativas

| Opción | Ventajas | Desventajas |
|---|---|---|
| **Servicios con Signals, y RxJS para los flujos** | Sin dependencias; poco código; el estado vive y muere con su pantalla | Las convenciones las pone el equipo; sin herramienta para ver el historial de cambios |
| **NgRx SignalStore** | Estructura común y extensiones listas | Una dependencia y una API más que aprender; para tres flujos aporta poco |
| **NgRx Store** | Historial de acciones y depuración muy completa; bueno para equipos grandes y mucho estado compartido | Acciones, reducers, efectos y selectores para cada caso; aquí casi no hay estado compartido |

## Decisión

Servicios con Signals, sin NgRx.

- **RxJS recibe y transforma; Signals expone.** Reintentos, cancelación y tiempos de espera son flujos. Lo que lee la plantilla es un signal de solo lectura.
- **Un store por pantalla**, creado y destruido con ella: `PaymentStore` y `CreatePayinStore`. Solo la sesión es global.
- **Los estados son tipos cerrados**, como `idle`, `submitting`, `created` y `failed`. No puede haber a la vez "enviando" y "error".
- **El operador expresa la regla:** `exhaustMap` ignora un segundo envío mientras hay uno en curso; `switchMap` abandona la orden anterior al abrir otra.
- **Una sola puerta de entrada:** toda vista de una orden, venga del canal o de una petición, pasa por la misma regla de versión.
- Los tipos y servicios HTTP se generan desde OpenAPI. No se editan a mano.

## Consecuencias

**A favor**

- Los stores se prueban sin componentes.
- Cambiar de pantalla libera sus suscripciones y conexiones.

**Riesgos y compromisos**

- **Sin caché entre pantallas:** volver a una pantalla consulta otra vez. Es aceptable, porque el dato válido es el del BFF.
- **Sin historial de cambios:** depurar depende de los tests y del `trace_id`.
- **Cuándo revisarla:** si varias pantallas editaran los mismos datos o creciera el equipo, SignalStore sería el siguiente paso. Los componentes no cambiarían, porque ya leen signals.
