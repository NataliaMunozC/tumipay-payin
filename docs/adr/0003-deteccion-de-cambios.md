# ADR 0003: Detección de cambios

- **Estado:** aceptado
- **Fecha:** 2026-12-30 (decidido el 2026-12-28)
- **Spec:** `docs/specs/2026-12-28-flujo-minimo-payin/`

## Contexto

Angular debe saber cuándo volver a dibujar. La página de pago recibe mensajes del canal, un latido cada 15 segundos y una cuenta regresiva que avanza cada segundo. La mayoría de esos eventos no cambia lo que se ve, o cambia solo un texto.

## Alternativas

| Opción | Ventajas | Desventajas |
|---|---|---|
| **Zone.js con la estrategia por defecto** | Funciona sin pensar en ello; compatible con código antiguo | Revisa los componentes ante cualquier evento, temporizador o petición; añade una librería que modifica las API del navegador |
| **Zone.js con OnPush** | Revisa menos componentes | Zone.js sigue presente y sigue iniciando una revisión con cada evento |
| **Zoneless con OnPush y Signals** | Solo se revisa cuando cambia un signal que la plantilla lee o hay un evento de la plantilla; menos código en el navegador; errores más fáciles de seguir | Un cambio fuera de un signal no se ve; algunas librerías antiguas dependen de Zone.js |

## Decisión

Zoneless, con OnPush y Signals. Es el modo por defecto de Angular 22, y el proyecto no incluye `zone.js`.

- Todos los componentes declaran `OnPush` y usan `input()` y `output()`.
- Todo lo que una plantilla lee y puede cambiar es un signal.
- Lo que se deduce de otro dato es `computed`. `effect` se reserva para lo que está fuera de Angular, como mover el foco.

## Consecuencias

**A favor**

- Un latido no provoca ningún dibujo, y la cuenta regresiva solo actualiza su componente.
- El modelo es explícito: si algo cambia en pantalla, hay un signal detrás.

**Riesgos y compromisos**

- **Olvidar un signal:** una propiedad normal que cambia deja la pantalla desactualizada sin dar error. Lo cubren los tests, que comprueban lo que ve la persona.
- **Librerías:** cada dependencia nueva debe funcionar sin Zone.js. Angular CDK lo hace.
- **Tests:** hay que esperar a que Angular termine de dibujar, en lugar de confiar en que Zone.js lo detecte.
- **Sin medición propia:** la elección se basa en cómo funciona cada modo. No se comparó el rendimiento de las tres opciones en esta aplicación.
