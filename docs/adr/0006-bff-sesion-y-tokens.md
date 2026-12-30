# ADR 0006: BFF, sesión y tokens en el navegador

- **Estado:** aceptado
- **Fecha:** 2026-12-30 (decidido el 2026-12-28)
- **Spec:** `docs/specs/2026-12-28-flujo-minimo-payin/`

## Contexto

Hay dos públicos. El comercio entra con sesión y crea órdenes. El pagador abre un enlace, sin cuenta, y solo lee. El navegador no es un lugar seguro: cualquier script que se cuele en la página puede leer lo que JavaScript puede leer.

Hay que decidir quién habla con el servicio de Pay-in y dónde se guarda la prueba de que el comercio inició sesión.

## Alternativas

### Quién habla con el servicio

| Opción | Ventajas | Desventajas |
|---|---|---|
| **BFF** (un backend propio de esta interfaz) | Las credenciales nunca llegan al navegador; cada vista recibe solo sus datos; un solo origen | Un servicio más que mantener |
| **El navegador llama directo** | Menos piezas | Expone credenciales y datos internos; exige CORS |

### Dónde vive la sesión

| Opción | Ventajas | Desventajas |
|---|---|---|
| **Cookie `HttpOnly` con sesión en el servidor** | JavaScript no puede leerla; cerrar sesión la invalida de inmediato | El navegador la envía solo, así que hay que proteger contra CSRF; el servidor guarda estado |
| **Token en `localStorage`** | Simple; sin CSRF | Un XSS se lo lleva y puede usarse desde otro equipo; la prueba lo prohíbe |
| **Token solo en memoria** | No queda guardado | Se pierde al recargar, y renovarlo exige igualmente una cookie |

## Decisión

BFF en Spring Boot, con sesión en el servidor y cookie `HttpOnly`, `Secure` y `SameSite=Lax`.

- **CSRF:** Spring Security entrega un token en otra cookie, que Angular lee y devuelve en un encabezado. Otro sitio puede provocar el envío de la cookie, pero no puede leer ese token. `SameSite=Lax` es una segunda barrera.
- **Un solo origen:** en desarrollo, un proxy une Angular y el BFF. No se configura CORS.
- **Al iniciar sesión cambia su identificador**, para que uno plantado antes no sirva.
- **La interfaz solo guarda en memoria el nombre del comercio.** Tras recargar, pregunta al BFF.
- **Enlace de pago:** un token aleatorio, distinto de los identificadores de la orden, que solo permite leer. No se escribe en los logs, y `Referrer-Policy: no-referrer` evita que viaje a otros sitios.
- **La vista pública** no incluye datos del pagador ni del comercio.

## Consecuencias

**A favor**

- Un XSS no puede llevarse la sesión.
- El contrato público y el del comercio están separados desde el diseño.

**Riesgos y compromisos**

- **Un XSS sigue siendo grave:** no roba la cookie, pero puede actuar mientras la página está abierta. Lo previenen la sanitización de Angular y no usar `bypassSecurityTrust*`. La Content-Security-Policy es otra barrera: impide los scripts en línea y los de otros sitios.
- **El token del enlace está en la URL:** quien tenga el enlace ve el estado del pago. Es el propósito del enlace, y por eso solo da lectura.
- **Sesión en memoria:** reiniciar el BFF cierra las sesiones. Con varias instancias haría falta un almacén compartido, como Spring Session.
- **`Secure` en local:** Safari puede rechazar la cookie en `http://localhost`. El README lo advierte.
- **Login simulado:** no hay contraseña. En producción iría OpenID Connect, terminado en el BFF, sin cambiar el navegador.
