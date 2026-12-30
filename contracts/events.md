# Contrato de eventos en tiempo real

Hay dos canales, ambos con Server-Sent Events. Las reglas del final valen para los dos.

## Canal de la página de pago

Ruta: `GET /api/pay/{token}/events` (`text/event-stream`). Es público: el token del enlace solo da lectura. La ruta y sus errores están en `openapi.yaml`.

### `payment`

La vista completa de la orden, con el mismo formato que `GET /api/pay/{token}` (esquema `PaymentView`). Se envía al abrir el canal y después de cada cambio guardado.

```
event: payment
id: 7
data: {"reference":"PAY-DEMO000001","status":"DETECTED","version":7,"amount":"125500000","asset":"USDC","decimals":6,"network":"POLYGON","deposit_address":"0x1111222233334444555566667777888899990000","address_memo":null,"confirmations":3,"required_confirmations":5,"tx_hash":"0xaaaabbbbccccddddeeeeffff0000111122223333444455556666777788889999","explorer_url":"https://amoy.polygonscan.com/tx/0xaaaabbbbccccddddeeeeffff0000111122223333444455556666777788889999","expires_at":"2026-12-29T12:30:00Z","server_time":"2026-12-29T12:05:00Z","payment_uri":null,"hold_reason":null,"reorg_detected":false}
```

`id` es la versión de la orden, igual que `version` dentro de `data`.

### `heartbeat`

Prueba que el canal sigue vivo. Se envía cada 15 segundos. Es un evento con nombre y no un comentario SSE, porque el navegador no entrega los comentarios a la página.

```
event: heartbeat
data: {"server_time":"2026-12-29T12:05:15Z"}
```

## Canal del detalle de la consola

Ruta: `GET /api/payins/{payin_id}/events` (`text/event-stream`). Necesita la sesión del comercio dueño de la orden; cualquier otra orden responde 404.

### `change`

Avisa que la orden tiene una versión, sin sus datos. Se envía al abrir el canal y después de cada cambio guardado. Quien lo recibe consulta `GET /api/payins/{payin_id}` si la versión es mayor que la mostrada.

```
event: change
id: 7
data: {"version":7}
```

También envía `heartbeat`, igual que el otro canal.

## Reglas para quien consume

- **Versión:** descartar toda vista con `version` igual o menor a la mostrada. Los mensajes pueden llegar repetidos o en desorden.
- **Reconexión:** el primer mensaje siempre es la vista o la versión actual, así que no hay que recuperar los perdidos. El BFF ignora `Last-Event-ID`.
- **Silencio:** sin ningún mensaje durante 35 segundos, la conexión se da por perdida.
- **Trazas:** `EventSource` no permite encabezados propios, así que esta conexión no lleva `traceparent`.
