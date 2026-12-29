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
