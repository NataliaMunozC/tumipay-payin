# Sistema de pay-in en stablecoins para pagadores y comercio
 
@docs/CONTEXTO.md
 
## Objetivo del sistema
 
Permitir al comercio crear y monitorear sus órdenes de cobro en USDC o USDT, y al pagador
completar el pago conociendo en todo momento qué debe enviar, a dónde, en qué red, cuánto
tiempo tiene y en qué estado se encuentra su operación. Todos los estados mostrados deben
provenir del backend.
 
El sistema tiene tres partes:
 
- **Página de pago** (pagador): pública, se abre con un enlace no predecible. Solo lectura.
- **Consola** (comercio): crear órdenes, listado, detalle, órdenes en ON_HOLD y saldos.
  Sesión simulada con cookie HttpOnly.
- **BFF**: expone la API y los eventos en tiempo real. Incluye un simulador del servicio de
  Pay-in y de la red blockchain.
 
**Fuera del sistema:** llaves privadas, conexión de wallets, firma o envío de transacciones,
integración real con la red o con custodia, conversión a fiat y payouts.
 
Fuentes de verdad, en orden: documento de la prueba (IT-TEST-005) → spec aprobado en
`docs/specs/` → `docs/CONTEXTO.md` → `docs/diagramas.md`. Si se contradicen, detente y pregunta.
 
## Stack
 
| Parte | Tecnología |
|---|---|
| Frontend | Angular 22, componentes standalone, TypeScript estricto con `strictTemplates` |
| Estado | Signals para el estado, RxJS para los flujos, servicios sin NgRx |
| Estilos | Tailwind CSS con tokens propios; Angular CDK para accesibilidad |
| Tests frontend | Vitest con Angular Testing Library; Playwright con axe para e2e |
| Componentes | Storybook para Angular |
| BFF | Java 21, Spring Boot 4.1, Maven, arquitectura hexagonal |
| Tests BFF | JUnit, Mockito, Testcontainers |
| Datos | PostgreSQL, levantado con docker-compose |
| Contrato | OpenAPI 3; de ahí se generan los tipos y servicios de TypeScript |
| Tiempo real | Server-Sent Events, con polling de respaldo |
 
## Estructura
 
```
frontend/    Angular: presentación, lógica de interfaz y acceso a datos separados
bff/         Spring Boot: domain, application, infrastructure
contracts/   openapi.yaml y contrato de eventos
e2e/         tests de Playwright (solo los escribe generate-tests)
docs/        CONTEXTO.md, diagramas.md, specs/, adr/, bitacora.md
```
 
## Comandos de verificación
 
Se corren desde la raíz. El `package.json` raíz los delega a `frontend/` y `bff/`.
 
```bash
npm run typecheck   # ngc --noEmit en frontend (incluye templates) + compilación del BFF
npm test            # tests unitarios de frontend (Vitest) + tests del BFF (Maven)
npm run lint        # ESLint, con reglas de accesibilidad para templates
npm run test:e2e    # playwright test (suite e2e del loop de verificación)
npm run api:generate # regenera los tipos de TypeScript desde contracts/openapi.yaml
```
 
- No uses `tsc --noEmit` para el frontend: no revisa los templates de Angular.
- `npm test` y `npm run test:e2e` necesitan Docker corriendo.
 
## Workflow de trabajo
 
`/brainstorming` (definición) → `/specify` (spec en `docs/`) → `/planning-tasks` (convergencia del plan) → ejecución (TDD) → `/verify-implementation` (loop e2e) → commit
 
- **`/brainstorming`** — explora la idea y termina con un diseño aprobado. Al aprobarlo, enlaza con `/specify`.
- **`/specify`** — formaliza el diseño aprobado en `docs/specs/<YYYY-MM-DD>-<feature>/`: primero `requirements.md` (criterios EARS), pausa para aprobación; luego `design.md`, pausa. La Fase 3 (`tasks.md`) no se escribe a mano: se delega en `/planning-tasks`.
- **`/planning-tasks`** — asegura el input (spec con `requirements.md` y `design.md` aprobados) y lanza el workflow `converge-tasks` (`.claude/workflows/converge-tasks.js`), que hace toda la planeación: bootstrap si no existe, fan-out de planners read-only por tarea, síntesis, y un único write de `tasks.md`. También sirve para re-planear o auditar tras un cambio de spec. Termina relayando el reporte del workflow y presentando el plan para aprobación del usuario.
- **`converge-tasks`** (workflow) — el motor de planeación: subagentes `planner` (`.claude/agents/planner.md`) son **read-only** (solo juzgan y proponen); el workflow reconcilia sus propuestas en un paso de síntesis y es el único que escribe `tasks.md`.
- Con el `tasks.md` aprobado, pasa a la ejecución en TDD, registrando en cada tarea su Decision log y Outcome.
- **`task-verifier`** (subagente, `.claude/agents/task-verifier.md`) — cierra cada tarea: recibe la carpeta del spec y **un** ID de tarea, lee los criterios a los que traza y el design, corre `npm run typecheck` y `npm test`, y juzga si el código cumple el criterio **y la intención** (detecta tests que pasan en vacío). Es **read-only** sobre el repo: devuelve un veredicto (PASS / FAIL / INCONCLUSIVE) con evidencia y el texto propuesto del Outcome; quien lo invoca es el único que escribe `tasks.md`. Úsalo antes de marcar una tarea como `Done`, o para auditar una que ya lo está.
 
## Loop e2e (después de implementar el spec)
 
Cuando la implementación del spec termina (todas las tareas `Done`, `typecheck` y
`npm test` en verde), arranca el **loop e2e**, que valida la feature contra la app real:
 
```
/verify-implementation → /plan-test-cases → [generate-tests] → [healer] ─┐
        ▲                                                                │
        └──────────── code defect → corregir en TDD ──────────────────────┘
```
 
- **`/verify-implementation`** (skill, `.claude/skills/verify-implementation/`) — orquesta el
  loop: valida el gate (tareas `Done`, suite verde, app levantable), llama a los tres
  componentes en orden, lee el veredicto del `healer` y decide si el loop gira otra vez
  (defecto de test → regenerar tests; defecto de código → volver a ejecución en TDD).
  Corta a las 3 vueltas sin verde. **No escribe ninguno de los artefactos.**
- **`/plan-test-cases`** (skill, `.claude/skills/plan-test-cases/`) — deriva del spec
  exactamente **3 casos** (1 happy path + 2 de fallo) y escribe
  `docs/specs/<spec>/e2e-tests-plan.md`. Es su único write.
- **`generate-tests`** (subagente, `.claude/agents/generate-tests.md`) — recorre el flujo real
  con el MCP de Playwright para anclar selectores y copy, y escribe los specs de
  `@playwright/test` en `e2e/`. Es el **único** que escribe en `e2e/`, y nunca toca el código
  de la app para hacer pasar un test.
- **`healer`** (subagente, `.claude/agents/healer.md`) — corre `npm run test:e2e`, reproduce
  los fallos en el navegador y diagnostica, caso por caso, si falla el **test** o el
  **código**. No modifica tests ni código: su único write es
  `docs/specs/<spec>/e2e-tests-report.md`.
 
Un artefacto, un autor: plan → skill, `e2e/` → `generate-tests`, reporte → `healer`.
Nunca se debilita ni se borra un test para llegar a verde.
 
## Navegador
 
Para cualquier automatización de navegador (abrir la app, hacer clic, llenar formularios,
screenshots, leer la consola) usa el MCP **Playwright** (`mcp__playwright__*`), configurado en
`.mcp.json`. **No** uses `claude-in-chrome`: está denegado en `.claude/settings.json`.
 
## Reglas
 
- Una feature a la vez. No abrir frentes en paralelo.
- TDD: test que falla → implementar → test que pasa.
- No agregar dependencias sin necesidad. Las de la tabla de stack ya están aprobadas.
- Commits pequeños, uno por tarea cerrada.
 
### Reglas de negocio (no se cambian sin aprobación humana)
 
- El backend decide estados, saldos y confirmaciones. El frontend nunca los calcula ni los
  infiere; ante la duda, vuelve a consultar al BFF.
- Montos en unidades mínimas: texto en la API, `bigint` en TypeScript, `BigInteger` en Java.
  Prohibido operar montos con `number`, `parseFloat`, `double` o `float`.
- Un monto con más decimales de los permitidos se rechaza. Nunca se redondea ni se recorta.
- Los decimales de cada activo y red vienen del backend, nunca fijos en el frontend.
- Un evento con versión igual o menor a la actual se descarta.
- DETECTED no es un pago exitoso. Solo SETTLED se presenta como completado.
- Las transiciones válidas son las de `docs/diagramas.md`.
- Crear una orden exige `Idempotency-Key`; los reintentos reutilizan la misma clave.
- El tiempo restante se calcula con la hora del servidor.
 
### API
 
- Primero cambia `contracts/openapi.yaml`, después el código.
- Campos en `snake_case`, también en los tipos generados.
- El código generado no se edita a mano.
- Los errores usan un código estable; el frontend lo traduce a un mensaje claro, sin detalles
  internos.
 
### Angular
 
- Componentes standalone, OnPush y zoneless. `input()` y `output()` en vez de decoradores.
- RxJS recibe y transforma eventos; el resultado se expone como signal de solo lectura.
- Toda suscripción se cierra: `takeUntilDestroyed`, `toSignal` o pipe `async`.
- Rutas con `loadComponent` o `loadChildren`.
 
### Sistema de diseño
 
- Colores, tipografía y formas salen de `frontend/src/styles/tokens.css`; el espaciado, de la
  escala de Tailwind. Sin valores sueltos en los componentes. Guía: `docs/design-system.md`.
- Los tokens y el mapeo de estado a color, ícono y texto están protegidos: cambiarlos
  requiere aprobación.
- Montos, estados, direcciones, confirmaciones, cuenta regresiva y QR se muestran siempre con
  su componente compartido, documentado en Storybook con todas sus variantes.
 
### Accesibilidad (WCAG 2.2 AA)
 
- HTML semántico, todo operable con teclado y foco visible.
- El color nunca es la única señal: siempre con ícono y texto.
- Los cambios de estado se anuncian con `aria-live`. La cuenta regresiva no se anuncia cada
  segundo.
- Cada campo tiene etiqueta, y sus errores se asocian con `aria-describedby`.
 
### Seguridad
 
- Sin secretos ni datos reales en el código, la documentación o los prompts.
- Prohibido `bypassSecurityTrust*` con datos externos.
- Sin tokens ni datos sensibles en `localStorage`.
- La página de pago no expone datos personales ni información interna del comercio.
- Los logs no incluyen datos personales ni el token del enlace de pago.
 
### Control de los agentes
 
- Al cerrar cada tarea, agrega una entrada en `docs/bitacora.md`: qué generó el agente, qué se
  corrigió y cómo se validó.
- Si el código se desvía del spec, detente. Se corrige el código o se aprueba un cambio al
  spec; nunca se ajusta el spec en silencio.
 