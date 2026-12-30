# ADR 0007: Almacenamiento

- **Estado:** aceptado
- **Fecha:** 2026-12-30 (decidido el 2026-12-28)
- **Spec:** `docs/specs/2026-12-28-flujo-minimo-payin/`

## Contexto

El BFF guarda órdenes, su historial, sus transacciones y las claves de idempotencia. La prueba permite memoria, H2 o PostgreSQL, y pide justificar la elección.

Dos reglas dependen del almacenamiento: dos peticiones simultáneas con la misma `Idempotency-Key` crean una sola orden, y dos eventos simultáneos sobre una orden se aplican uno después del otro.

## Alternativas

| Opción | Ventajas | Desventajas |
|---|---|---|
| **PostgreSQL con Docker** | Restricciones, bloqueos y transacciones reales; los datos sobreviven a un reinicio; se parece a producción | Quien evalúa necesita Docker |
| **H2** | Sin instalar nada; SQL | Sus bloqueos y su dialecto no son iguales a los de PostgreSQL: un test podría pasar en H2 y fallar en producción |
| **Memoria** | Lo más simple y rápido | Habría que programar a mano la unicidad, los bloqueos y las transacciones; todo se pierde al reiniciar |

## Decisión

PostgreSQL 18, con SQL directo mediante `JdbcClient` y sin ORM.

- **Idempotencia:** la clave primaria `(merchant_id, key)` decide quién llegó primero. La clave y la orden se guardan en la misma transacción: si la orden falla, la clave queda libre.
- **Un evento a la vez:** la orden se bloquea con `SELECT … FOR UPDATE` antes de leerla y cambiarla.
- **Montos:** `numeric(78,0)`, exacto.
- **Tests contra la misma base:** Testcontainers levanta un PostgreSQL real.
- **Detrás de un puerto:** el dominio y los casos de uso no conocen SQL. Cambiar de base afecta solo a los adaptadores.

## Consecuencias

**A favor**

- La base garantiza la unicidad aunque haya varias instancias del BFF o un error en el código.
- Los tests prueban los mismos bloqueos y restricciones que usa la aplicación.

**Riesgos y compromisos**

- **Docker es obligatorio** para ejecutar la aplicación y sus tests. `npm run dev` levanta la base para reducir el esfuerzo.
- **Tests más lentos** que con una base en memoria.
- **Sin migraciones:** `schema.sql` solo crea lo que falta. Cambiar una tabla existente exige recrear la base local. En un sistema con datos reales se usaría Flyway.
- **SQL a mano:** más texto que con un ORM, a cambio de ver exactamente qué se ejecuta y qué se bloquea.
