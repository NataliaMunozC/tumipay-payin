# ADR 0001: Mecanismo de tiempo real

- **Estado:** aceptado
- **Fecha:** 2026-12-29
- **Spec:** `docs/specs/2026-12-29-tiempo-real/`

## Contexto

El pagador debe ver cada cambio de su orden cuando ocurre: detección, confirmaciones, reorg o vencimiento. Los datos solo viajan del BFF al navegador; el pagador nunca envía nada por ese canal. La conexión se puede caer, y los mensajes pueden llegar repetidos o en desorden. La interfaz no puede deducir estados: solo muestra lo que reporta el BFF.

Hay dos decisiones: cómo viajan los cambios y qué contiene cada mensaje.

## Alternativas

### Transporte

| Opción | Ventajas | Desventajas |
|---|---|---|
| **Server-Sent Events (SSE)** | HTTP normal; en un solo sentido, como los datos; soporte nativo en el navegador y en Spring | No permite encabezados propios; con HTTP/1.1, el navegador limita a unas 6 conexiones por sitio |
| **WebSocket** | Ambos sentidos, sin ese límite de conexiones | Otro protocolo, con su propia seguridad y configuración de proxies; el envío del navegador al BFF no se usaría |
| **Solo polling** | Lo más simple; ya existía | Hasta 3 segundos de retraso y peticiones constantes aunque nada cambie; la prueba pide un canal en tiempo real |

### Contenido del mensaje

| Opción | Ventajas | Desventajas |
|---|---|---|
| **Vista completa con versión** | Un mensaje perdido se corrige con el siguiente; el mismo formato que la consulta REST | Unos cientos de bytes más por mensaje |
| **Solo un aviso de cambio** | Mensaje mínimo | Una petición más por cada cambio |
| **Solo lo que cambió** | Mensajes pequeños | El navegador tendría que armar el estado, y un mensaje perdido lo dejaría mal |

## Decisión

SSE con la vista completa y su versión, y polling cada 3 segundos solo mientras el canal está caído.

- La página descarta toda vista con versión igual o menor. Así, duplicados, desorden y polling siguen una sola regla.
- El BFF publica después de guardar en la base, nunca antes.
- Al conectar, el BFF envía la vista actual. Reconectar no exige recuperar mensajes perdidos.
- Un latido cada 15 segundos permite detectar una conexión muerta. Es un evento con nombre, porque el navegador no entrega los comentarios SSE a la página.
- La reconexión es propia, con esperas de 1, 2, 4, 8, 16 y 30 segundos. La de `EventSource` no aumenta la espera.

## Consecuencias

**A favor**

- Los cambios llegan sin esperar la siguiente consulta, y un reorg es solo una versión más alta.
- Si el canal falla, la página sigue funcionando.

**Riesgos y compromisos**

- **Una sola instancia:** las conexiones viven en la memoria del BFF. Con varias haría falta un bus compartido, como `LISTEN/NOTIFY` de PostgreSQL o Redis.
- **Muchas pestañas:** el límite de conexiones de HTTP/1.1 puede bloquear pestañas de pago abiertas a la vez. HTTP/2 lo resuelve.
- **Trazas:** la conexión SSE no lleva `traceparent`. Las peticiones REST sí.
- **Desconexiones:** el BFF nota que un navegador se fue en el siguiente envío, a más tardar en el siguiente latido.
- **Apagado:** un canal abierto nunca termina solo, así que el BFF espera 2 segundos y lo corta. Una petición que tarde más también se cortaría.
