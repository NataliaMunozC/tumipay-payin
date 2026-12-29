# Sistema de diseño
 
La paleta parte de los colores públicos de tumipay.com, leídos el 28 de diciembre de 2026. No es su manual de marca. Los valores viven en `frontend/src/styles/tokens.css`; este documento explica cómo usarlos.
 
## Marca
 
| Token | Valor | Uso | Origen |
|---|---|---|---|
| `brand-950` | `#260946` | Texto | Sitio |
| `brand-900` | `#3d0f72` | Títulos y botón principal | Sitio |
| `brand-800` | `#4c0a8f` | Hover del botón principal | Sitio |
| `brand-600` | `#6355c7` | Enlaces, foco, bordes activos | Ajustado |
| `brand-400` | `#a093f8` | Decorativo, nunca texto sobre blanco | Sitio |
| `brand-200` | `#c7c8fb` | Bordes decorativos | Sitio |
| `brand-100` | `#e9e6f6` | Fondos suaves | Sitio |
| `brand-50` | `#faf7ff` | Fondo de página | Sitio |
| `text-muted` | `#665d7a` | Texto secundario | Ajustado |
 
## Por qué algunos colores cambian
 
WCAG AA pide 4.5:1 para texto normal. El degradado del sitio no lo cumple con texto blanco:
 
| Combinación | Contraste | Resultado |
|---|---|---|
| Blanco sobre `#8176e5` (degradado del sitio) | 3.71 | No cumple |
| Blanco sobre `#bb87f0` (degradado del sitio) | 2.68 | No cumple |
| Blanco sobre `brand-900` | 13.91 | Cumple |
| `brand-600` sobre blanco | 5.75 | Cumple |
| `text-muted` sobre `brand-50` | 5.81 | Cumple |
 
Por eso el botón principal usa `brand-900` sólido y no el degradado.
 
## Estados
 
| Estados | Token | Texto | Fondo | Contraste |
|---|---|---|---|---|
| CREATED, EXPIRED | `status-neutral` | `#374151` | `#e5e7eb` | 8.33 |
| AWAITING_PAYMENT | `status-waiting` | `#3d0f72` | `#e9e6f6` | 11.34 |
| DETECTED, CONFIRMED | `status-progress` | `#1e40af` | `#dbeafe` | 7.15 |
| SETTLED | `status-success` | `#166534` | `#dcfce7` | 6.49 |
| ON_HOLD | `status-warning` | `#92400e` | `#fef3c7` | 6.37 |
| FAILED | `status-error` | `#991b1b` | `#fee2e2` | 6.80 |
 
- El verde se reserva para SETTLED.
- El fondo de cada token lleva el sufijo `-soft`; por ejemplo, `status-error-soft`.
- `status-error` también se usa en los errores de los campos: el mensaje y el borde del campo inválido.
- Siempre con ícono y texto. El mapeo completo está en `docs/diagramas.md`.
 
## Tipografía y forma
 
- **Poppins** para la interfaz, la misma del sitio. Se instala con `@fontsource/poppins`, sin cargarla de un servidor externo.
- **Monoespaciada** para direcciones, hashes y memos.
- Botones en forma de píldora y tarjetas redondeadas, como en el sitio.
 
## Límites
 
- No se usa el logo ni se copian páginas de TumiPay.
- La interfaz indica que es un entorno de prueba.
 