# ADR 0005: Estilos y sistema de diseño

- **Estado:** aceptado
- **Fecha:** 2026-12-30 (decidido el 2026-12-28)
- **Guía:** `docs/design-system.md`

## Contexto

La página de pago y la consola deben verse como un solo producto. Un estado siempre debe tener el mismo color, ícono y texto: si "Pago detectado" pareciera un éxito, el pagador se confundiría. Hay que cumplir WCAG 2.2 AA y el plazo es corto.

## Alternativas

| Opción | Ventajas | Desventajas |
|---|---|---|
| **Tailwind CSS con tokens propios y Angular CDK** | Rápido; el diseño se controla por completo; el CSS final solo incluye lo usado; CDK resuelve piezas de accesibilidad sin imponer apariencia | Plantillas con muchas clases; los componentes se construyen a mano |
| **Angular Material** | Componentes completos y accesibles | Apariencia muy reconocible; adaptarla a otra marca cuesta tiempo; incluye más de lo que se necesita |
| **SCSS encapsulado por componente** | Sin dependencias; aislamiento total | Más lento de escribir; la consistencia depende de la disciplina de cada persona |

## Decisión

Tailwind CSS 4 con tokens propios, y Angular CDK para la accesibilidad.

- **Los tokens viven en un solo archivo**, `frontend/src/styles/tokens.css`. La paleta original de Tailwind se elimina, así que un color que no sea del sistema no existe.
- **Los colores se eligieron por contraste.** Algunos de la marca no llegaban a 4.5:1 y se ajustaron.
- **Un solo mapa de estado a presentación.** Es un `Record` de TypeScript: si aparece un estado nuevo sin color, ícono y texto, no compila.
- **Lo delicado se muestra siempre con su componente compartido:** monto, estado, dirección, confirmaciones, cuenta regresiva y QR. Todos están en Storybook con sus variantes.
- **CDK** aporta el portapapeles y los anuncios para lectores de pantalla.
- La fuente se sirve desde la aplicación, no desde un tercero.

## Consecuencias

**A favor**

- Cambiar un color es cambiar una línea.
- Verde significa siempre "completado", en cualquier pantalla.

**Riesgos y compromisos**

- **Clases largas en las plantillas:** lo que se repite pasa a un componente o a una clase común, como `btn-primary`.
- **Valores sueltos:** Tailwind permite escribir una medida arbitraria. Lo evitan las reglas del proyecto y la revisión, no una herramienta.
- **Componentes propios:** su accesibilidad es responsabilidad nuestra. Se revisa con axe, que solo detecta una parte de los problemas, y a mano con el teclado.
- **Marca:** la paleta parte del sitio público de TumiPay. No es su manual de marca.
