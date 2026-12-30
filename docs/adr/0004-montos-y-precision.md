# ADR 0004: Montos y precisión decimal

- **Estado:** aceptado
- **Fecha:** 2026-12-30 (decidido el 2026-12-28)
- **Spec:** `docs/specs/2026-12-28-flujo-minimo-payin/`

## Contexto

Un error en un monto es dinero perdido o un pago que queda en revisión. `number` guarda decimales en binario: `0.1 + 0.2` da `0.30000000000000004`, y por encima de 2^53 pierde enteros. Un activo con 18 decimales supera ese límite con menos de 0,01 unidades.

El comercio escribe `1250.50`, y la red trabaja con unidades mínimas: `1250500000` con 6 decimales. Hay que convertir, transportar y mostrar sin perder un dígito.

## Alternativas

### Representación

| Opción | Ventajas | Desventajas |
|---|---|---|
| **Texto en la API, `bigint` en TypeScript y `BigInteger` en Java, en unidades mínimas** | Exacto a cualquier tamaño; nativo en ambos lados | JSON no tiene `bigint`, así que hay que convertir desde texto |
| **`number`** | Lo más simple | Pierde precisión; la prueba y las reglas del proyecto lo prohíben |
| **Librería decimal**, como `decimal.js` | Cómoda para dividir y redondear | Una dependencia para operaciones que no se necesitan |

### Conversión de lo que se escribe

| Opción | Ventajas | Desventajas |
|---|---|---|
| **Función propia, `toMinorUnits`** | Rechaza lo que sobra; sus errores son los códigos que muestra el formulario | Hay que probarla y mantenerla |
| **`parseUnits` de viem** | Conocida en el ecosistema | En la versión revisada, 2.58.15, redondea los decimales sobrantes y acepta negativos; añade una dependencia |

## Decisión

Unidades mínimas en todo el sistema y `toMinorUnits` propia.

- La función valida con una expresión regular, completa los ceros como texto y termina en `BigInt`. Nunca pasa por `number`.
- **Un decimal de más se rechaza**, aunque sea un cero. Redondear cambiaría el monto sin que nadie lo pidiera.
- Los decimales de cada activo y red vienen del BFF.
- Para mostrar, `formatMinorUnits` separa la parte entera y los decimales con `bigint`. `Intl.NumberFormat` recibe solo la parte entera, también como `bigint`.
- El BFF valida de nuevo y rechaza un monto que llegue como número en el JSON.
- PostgreSQL lo guarda como `numeric(78,0)`, que alcanza para el entero más grande de una red EVM.

## Consecuencias

**A favor**

- El monto que ve el pagador, el del código QR y el de la base son el mismo número.
- El mismo código sirve para 6, 7 o 18 decimales. Los tests cubren los tres.

**Riesgos y compromisos**

- **El tipo generado es `string`:** el compilador no impide pasar otro texto. La conversión se hace en un solo lugar.
- **Más estricto al escribir:** `1.1000000` con 6 decimales es un error, y también `1,5`. El formulario explica el formato.
- **Sin operaciones complejas:** comisiones o cambio de moneda exigirían decidir reglas de redondeo. Están fuera del alcance.
