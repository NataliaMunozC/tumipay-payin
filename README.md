# Pay-in en stablecoins

Aplicación para cobrar en USDC o USDT. El comercio crea órdenes y el pagador sigue su pago en una página
pública que se actualiza en tiempo real. Un BFF simula el servicio de Pay-in y la red blockchain.

> **Entorno de prueba.** Las transacciones y los contratos son simulados. No envíes fondos reales.

## Requisitos

- Node.js 24 (24.15 o superior) y npm
- Java 21, con `JAVA_HOME` configurado
- Docker, en ejecución
- Chrome o Firefox. Safari puede rechazar la cookie de sesión en `http://localhost`, porque es `Secure`.

Los puertos 4200, 8080 y 5432 deben estar libres.

## Cómo ejecutarlo

Desde la raíz del proyecto:

```bash
npm ci
npm --prefix frontend ci
npm run dev
```

`npm run dev` levanta PostgreSQL, el BFF y el frontend. La primera vez tarda más, porque descarga las
dependencias de Java. Cuando aparezca `Started PayinApplication`, abre <http://localhost:4200>.

Se detiene con Ctrl+C. PostgreSQL sigue corriendo; para detenerlo, usa `docker compose stop`.

### Falta `JAVA_HOME`

Si la terminal no encuentra Java 21, `npm run dev` se detiene con `JAVA_HOME is not set in this terminal`, y Maven,
en los demás comandos, con `The JAVA_HOME environment variable is not defined correctly`. Compruébalo con
`echo $env:JAVA_HOME` en PowerShell, o `echo $JAVA_HOME` en macOS y Linux: debe mostrar la carpeta de un JDK 21.

- **Si acabas de instalar Java o de definir la variable:** cierra la terminal y el editor por completo, y ábrelos
  de nuevo. Los programas abiertos no ven las variables nuevas.
- **Para definirla solo en la terminal actual,** con la ruta de tu JDK:

  ```powershell
  $env:JAVA_HOME = 'C:\ruta\al\jdk-21'   # PowerShell
  ```

  ```bash
  export JAVA_HOME=/ruta/al/jdk-21       # macOS y Linux
  ```

## Recorrido

1. Entra con el botón de la pantalla de inicio. La sesión es simulada y no pide contraseña.
2. Crea una orden. Al terminar verás el **enlace de pago** y el **identificador de la orden** (`payin_id`).
3. Abre el enlace de pago. Dirá "Preparando".
4. En otra terminal, simula el pago:

   ```bash
   node scripts/simulate-payin.mjs <payin_id>
   ```

La página avanza sola hasta "Pago completado".

### Consola del comercio

| Pantalla | Qué muestra |
|---|---|
| Órdenes | Las órdenes, con filtros y búsqueda. Los filtros quedan en la URL |
| Detalle | Una orden con su historial y sus transacciones, en tiempo real. Se abre desde su `payin_id` |
| En revisión | Las órdenes que necesitan revisión, con su motivo |
| Saldos | El saldo de cada activo |

### La orden se queda en "Preparando"

Es lo esperado hasta que corras el simulador, y no depende de la vigencia. En un sistema real, otro servicio
asigna la dirección de depósito, y puede tardar o fallar. Aquí la asigna el simulador, como primer paso, para
poder mostrar cada estado.

### Escenarios

```bash
node scripts/simulate-payin.mjs <payin_id> --scenario reorg --delay 1000
```

| Escenario | Qué muestra |
|---|---|
| `exact` (por defecto) | Pago correcto, hasta "Pago completado" |
| `underpaid`, `overpaid` | Monto menor o mayor: queda "En revisión" |
| `late` | Pago después del vencimiento: queda "En revisión" |
| `expired` | Orden vencida sin pago |
| `reorg` | La red revierte la transferencia |
| `duplicate`, `out-of-order` | Avisos repetidos o en desorden, que no alteran el resultado |
| `failed` | Error no recuperable |

Cada escenario necesita una orden nueva. `--delay` es la pausa entre pasos, en milisegundos.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run typecheck` | Revisa los tipos del frontend, con sus plantillas, y compila el BFF |
| `npm test` | Tests del frontend, de los scripts y del BFF. Necesita Docker |
| `npm run lint` | ESLint, con reglas de accesibilidad |
| `npm run test:e2e` | Tests en un navegador real. Levanta la aplicación si no está corriendo |
| `npm run storybook` | Catálogo de los componentes compartidos |

Antes de la primera ejecución de `npm run test:e2e`, instala el navegador:

```bash
npx playwright install chromium
```

## Base de datos

El esquema está en `bff/src/main/resources/schema.sql` y se aplica al arrancar. No se usa Flyway porque hay una
sola versión del esquema y no hay datos de producción; en un sistema que evoluciona sería la opción adecuada.

Después de un cambio en el esquema hay que recrear la base. **Borra todas las órdenes:**

```bash
docker compose down -v
```

## Logs

El BFF escribe en la consola un objeto JSON por línea. Con el perfil `dev`, el que usa `npm run dev`, escribe
texto. Cada petición lleva su `trace_id`, el mismo que devuelven los errores de la API. El BFF no escribe el
token del enlace ni datos personales.

## Seguridad en el navegador

`npm run dev` sirve las páginas con una Content-Security-Policy que solo admite recursos propios, impide los scripts en
línea y no deja incrustar la aplicación en otra página. También envía `X-Content-Type-Options: nosniff` y
`Referrer-Policy: no-referrer`.

En desarrollo se permiten estilos en línea, porque Angular los inserta. En producción no hacen falta, y el servidor web
que publique la aplicación debe enviar:

```
Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Strict-Transport-Security: max-age=31536000
```

## Web Vitals

La aplicación mide LCP, INP y CLS, y los escribe en la consola del navegador como un objeto JSON por línea, con la
ruta como patrón (`/pay/:token`) y sin el token. INP y CLS aparecen al ocultar o cerrar la pestaña: activa "Preserve
log" para verlos.

## Suposiciones

1. **Reorg:** si la orden sigue vigente y no se ha acreditado, vuelve a esperar el pago. Si ya venció o ya se
   acreditó, pasa a revisión.
2. **Monto distinto:** se evalúa al completar las confirmaciones, no al detectar la transferencia.
3. **Pago a tiempo:** cuenta el momento en que se detecta.
4. **Revisión:** ocurre fuera de esta aplicación.
5. **Un solo pago por orden:** no se suman transferencias parciales.
6. **Vigencia:** corre desde que se asigna la dirección, no desde que se crea la orden. Si no se indica, es de
   30 minutos.

## Alcance

- Redes: Ethereum y Polygon. Stellar queda fuera.
- La wallet de origen es opcional. Se guarda, pero no se compara con la que envía el pago.
- Solo el detalle de una orden se actualiza en tiempo real. El listado, las órdenes en revisión y los saldos se
  actualizan con el botón "Actualizar" y muestran la hora del último dato.

## Documentación

- [Diagramas](docs/diagramas.md)
- [Sistema de diseño](docs/design-system.md)
- [Observabilidad: SLI, SLO, trazas y alertas](docs/observabilidad.md)
- [Decisiones de arquitectura](docs/adr/)
- [Especificaciones](docs/specs/)
- [Bitácora del trabajo con agentes](docs/bitacora.md)
- [Contrato de la API](contracts/openapi.yaml) y [de los eventos](contracts/events.md)
