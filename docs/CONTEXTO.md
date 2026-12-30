# Contexto del proyecto: Pay-in en stablecoins
 
Traspaso de la fase de brainstorming (27 y 28 de diciembre de 2026). Este archivo resume decisiones. Los requisitos están en el documento de la prueba (IT-TEST-005); si algo se contradice, manda la prueba.
 
## Objetivo y plazo
 
- Prueba técnica de frontend: aplicación Angular (página de pago y consola del comercio) con un BFF en Java y Spring Boot que simula el servicio de Pay-in y la red.
- Entrega: miércoles 30 de diciembre de 2026, 6:00 pm (Bogotá). Meta interna: 5:00 pm.
 
## Alcance
 
| Prioridad | Qué incluye |
|---|---|
| Completo | Página de pago con los 8 estados, montos, QR (EIP-681), SSE con polling, aviso de datos desactualizados, reorg, duplicados y desorden, expiración, formulario de creación, simulador |
| Versión mínima | Listado con filtros en la URL, detalle en tiempo real, ON_HOLD, saldos, Storybook con los 6 componentes, Web Vitals, manejo de errores, `traceparent`, CSP y encabezados de seguridad, carga diferida de rutas y `@defer`, docker-compose con PostgreSQL |
| Solo documentado | SLI y SLO, dashboards, alertas, Prometheus, Sentry, modelo de CI, estrategia de calidad, Harness Engineering |
| Fuera | Opcionales, salvo docker-compose |
 
Lo que quede sin hacer se declara en el README.
 
## Decisiones propuestas
 
Están propuestas, no cerradas, salvo las marcadas como decididas.
 
ADR obligatorios según la prueba: estado y datos remotos, detección de cambios, tiempo real, montos y precisión, estilos y sistema de diseño, BFF y sesión. Se suma el de almacenamiento, cuya elección hay que justificar.
 
| Tema | Propuesta | Motivo |
|---|---|---|
| Frontend | Angular 22 | Única versión en soporte activo |
| BFF | Spring Boot 4.1 con arquitectura hexagonal | 4.0 pierde soporte abierto el 31/12/2026 |
| Estado | Servicios con Signals, sin NgRx | Menos código; el alcance no lo exige |
| Detección de cambios | Zoneless y OnPush | Encaja con Signals |
| Tiempo real | SSE con polling de respaldo | Los datos solo van del servidor al navegador |
| Montos | Texto en la API, `bigint` en TypeScript, `BigInteger` en Java | Precisión hasta 18 decimales |
| Conversión de montos | Función propia `toMinorUnits` | `parseUnits` de viem 2.58.15 redondea decimales sobrantes y acepta negativos |
| Almacenamiento (decidido) | PostgreSQL con Docker, con restricción única en la Idempotency-Key. Alternativas: H2, memoria | Experiencia previa con PostgreSQL, se parece a producción y garantiza la idempotencia. Costo: quien evalúa necesita Docker |
| Tests de persistencia | Testcontainers con PostgreSQL | Probar contra la misma base que usa la app |
| Estilos | Tailwind CSS con tokens propios y Angular CDK | Experiencia previa con Tailwind; CDK resuelve foco y anuncios |
| Sesión y CSRF (decidido) | Cookie de sesión `HttpOnly`, `Secure` y `SameSite=Lax`, más token XSRF con el soporte de `HttpClient` | JavaScript no puede leer la sesión; la cookie viaja sola, y `SameSite` y el token cubren el CSRF |
| Seguridad del BFF (decidido) | Spring Security, dependencia aprobada | Evita programar a mano la sesión y el CSRF |
| Redes (decidido) | USDC y USDT en Ethereum y Polygon. Stellar queda fuera y se declara en el README | Decidido el 2026-12-29: la prueba cita Stellar solo como ejemplo, y la consola tiene prioridad |
| Código QR (decidido el 2026-12-29) | `uqr`, con versión exacta. El BFF arma la URI EIP-681 con redes de prueba y contratos inventados | Sin dependencias; permite dibujar el SVG en la plantilla. Los contratos reales podrían mover dinero de verdad |
| Escenarios del simulador (decidido el 2026-12-29) | Opción `--scenario` del script, un evento a la vez | Reutiliza el endpoint existente y sirve para el video, los e2e y quien evalúa |
 
### Sesión
 
- Login simulado del comercio, sin contraseña real. Angular consulta al BFF si hay sesión; un 401 lleva al login.
- En desarrollo, un proxy une Angular y el BFF en un solo origen. No se configura CORS.
- La página de pago no usa sesión: el token del enlace solo da lectura.
 
### Stellar (fuera de alcance desde el 2026-12-29)
 
- **Memo:** en la feature 1 es un campo opcional del contrato, sin interfaz. Se conserva para una versión futura.
- **7 decimales:** se cubren en los tests de montos desde la feature 1, junto con 6 y 18.
- **Finalidad casi inmediata:** el componente de confirmaciones adapta el mensaje cuando se requiere una sola. Se documenta en Storybook desde la feature 1.
 
### Enlace de pago
 
- El BFF genera un token aleatorio con `SecureRandom` al crear la orden y devuelve `payment_url` (`/pay/:token`).
- El token es distinto de `payin_id` y de `client_order_id`. Solo da lectura.
- La misma Idempotency-Key devuelve el mismo enlace. Una orden vencida sigue abriendo y muestra EXPIRED.
- Token inválido: 404. No se escribe en logs. `Referrer-Policy: no-referrer`.
 
### Features, una a la vez
 
1. **Base y flujo mínimo (`flujo-minimo-payin`):** estructura, contrato, sesión simulada, creación de orden, página de pago con polling y simulador de pago exacto hasta SETTLED.
2. **Tiempo real y casos difíciles:** duplicados, desorden, reorg, expiración y cuenta regresiva, SSE con reconexión, ON_HOLD, QR y contenido de la página para EXPIRED, ON_HOLD y FAILED.
3. **Consola:** listado, filtros, detalle, excepciones y saldos. El encabezado con "Cerrar sesión" (ícono en móvil, texto desde 640 px), hoy en `create-payin.page.ts`, pasa a un layout común con `<router-outlet>` para todas las pantallas de la consola.
4. **Cierre de calidad:** Web Vitals, revisión final de accesibilidad y seguridad, y documentos pendientes.
 
La calidad no espera a la feature 4: Storybook, axe, `ErrorHandler` global y `traceparent` empiezan en la feature 1, y cada componente compartido se documenta al crearlo.
 
## Reglas que no se rompen
 
- El backend decide estados, saldos y confirmaciones. Ante la duda, el frontend vuelve a consultar.
- Nunca `number` para operar montos, ni `double` o `float` en Java.
- Los decimales de cada activo y red vienen del backend.
- Campos de la API en `snake_case`; montos en unidades mínimas como texto.
- Un evento con versión igual o menor a la actual se descarta.
- DETECTED nunca se presenta como pago exitoso.
- La página de pago no muestra datos personales ni información interna.
- Sin `bypassSecurityTrust*` con datos externos, sin tokens en `localStorage`, sin secretos en el repo.
 
### `toMinorUnits(input: string, decimals: number): bigint`
 
| Entrada | Decimales | Resultado |
|---|---|---|
| `"125.50"` | 6 | `125500000n` |
| `"0.0000001"` | 7 | `1n` |
| `"1"` | 18 | `1000000000000000000n` |
| `"1.1234567"` | 7 | `11234567n` |
| `"1.1234567"` | 6 | Error, sin redondear ni recortar |
| `""`, `"-5"`, `"1e6"`, `"1,5"` | 6 | Error |
| `"1.1000000"` | 6 | Error: supera los decimales permitidos, aunque sobren ceros |
 
## Suposiciones aprobadas
 
Aprobadas el 28 de diciembre de 2026. Se declaran en el README.
 
1. **Reorg:** si la orden sigue vigente y no se ha acreditado, vuelve a AWAITING_PAYMENT. Si ya venció o ya se acreditó, pasa a ON_HOLD.
2. **Monto distinto:** se evalúa al completar las confirmaciones, no al detectar la transferencia.
3. **Pago a tiempo:** cuenta el momento en que se detecta.
4. **ON_HOLD:** la revisión ocurre fuera de esta aplicación.
5. **Un solo pago por orden:** no se suman transferencias parciales.
6. **Inicio de la vigencia:** el tiempo de expiración corre desde que se asigna la dirección, no desde que se crea la orden.
 
## Pendiente de explicar en el README

- **La dirección de depósito no se asigna sola (2026-12-29).** Una orden nueva queda en "Preparando" (`CREATED`)
  hasta que el simulador le asigna la dirección, con `scripts/simulate-payin.mjs` (es su primer paso) o con el
  evento `ASSIGN_ADDRESS`. No es un error ni depende de la vigencia. Motivo: en producción la asigna otro
  servicio, que puede tardar o fallar, y así se puede mostrar cada estado. Incluir el comando para continuar.
- **Logs del BFF (2026-12-29).** Salen en la consola en JSON; con el perfil `dev`, en texto.

## Estado
 
- [x] Diagramas de estados, flujo, contexto, contenedores y componentes frontend (`docs/diagramas.md`)
- [x] Aprobar suposiciones
- [ ] `toMinorUnits` y sus tests
- [ ] Spec, OpenAPI y contrato de eventos
- [ ] BFF y simulador
- [ ] Flujo mínimo hasta SETTLED
- [ ] Casos difíciles: duplicados, desorden, reorg, expiración, reconexión
- [ ] Consola
- [ ] Storybook, accesibilidad, E2E, observabilidad
- [ ] ADR, README, video
 