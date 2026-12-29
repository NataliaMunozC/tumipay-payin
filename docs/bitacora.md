# Bitácora

Una entrada corta por tarea: qué generó el agente, qué se corrigió y cómo se validó.

## flujo-minimo-payin

### T1 — Base del BFF, esquema y comandos raíz (2026-12-28)

- **Generó:** proyecto Spring Boot 4.1.4 con sus tres capas, `schema.sql`, `docker-compose.yml`,
  comandos raíz `typecheck` y `test`, y `SchemaIT`.
- **Se corrigió:** el lanzador de Maven no encontraba `mvnw.cmd` en Windows; ahora usa la ruta
  explícita. Se quitó el contenedor de Grafana que traía la plantilla.
- **Se validó:** `SchemaIT` falló sin el esquema y pasó con él; `typecheck` y `test` en verde; el BFF
  arrancó dos veces contra la misma base sin errores.

### T2 — Base de Angular y comandos de calidad (2026-12-28)

- **Generó:** proyecto Angular 22.3 estricto y zoneless, tokens de marca en Tailwind, proxy a la API,
  ESLint con accesibilidad y el helper `expectNoAxeViolations`.
- **Se corrigió:** se quitaron Prettier y la página de ejemplo del CLI. Se eliminó la paleta propia de
  Tailwind para que solo existan nuestros colores.
- **Se validó:** el test falló con la página de ejemplo y pasó con `App`; una plantilla rota hace
  fallar `typecheck` y `lint`; el servidor de desarrollo entrega `Referrer-Policy` y llega al BFF.

### T3 — Contrato OpenAPI y cliente generado (2026-12-28)

- **Generó:** `contracts/openapi.yaml` con las 7 operaciones, `OpenApiContractTest` y el cliente de
  TypeScript, creado con `npm run api:generate`.
- **Se corrigió:** nada en el contrato. Se agregaron dos códigos por campo que el plan no nombraba:
  `OUT_OF_RANGE` y `UNSUPPORTED_VALUE`.
- **Se validó:** el test falló sin contrato y sus 4 casos pasan con él; generar dos veces da archivos
  idénticos; `typecheck`, `test` y `lint` en verde.

### T4 — Transiciones de estado de `Payin` (2026-12-28)

- **Generó:** el dominio en Java sin Spring (`Payin`, `PayinStatus`, `PayinEvent`, `Amount`,
  `Transaction`, `InvalidTransitionException`) y `PayinTest`.
- **Se corrigió:** en el test se quitó una copia repetida de la orden. Queda anotado que la feature 2
  debe validar el monto y el vencimiento al detectar y confirmar.
- **Se validó:** los tests fallaron con `apply` sin implementar y sus 41 casos pasan; `typecheck` y
  `test` en verde.
