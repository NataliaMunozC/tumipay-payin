# Bitácora

Una entrada corta por tarea: qué generó el agente, qué se corrigió y cómo se validó.

## flujo-minimo-payin

> **Decisión de proceso (2026-12-28):** todas las tareas siguen TDD y cierran con `typecheck` y tests.
> `task-verifier` corre al cerrar solo T6, T7, T10, T13 y T22, donde un error cuesta más; las demás se
> verifican en los checkpoints A, B y C. Motivo: plazo de entrega del 30 de diciembre.

### T1 — Base del BFF, esquema y comandos raíz (2026-12-28)

- **Generó:** proyecto Spring Boot 4.1.4 con sus tres capas, `schema.sql`, `docker-compose.yml`,
  comandos raíz `typecheck` y `test`, y `SchemaIT`.
- **Se corrigió:** el lanzador de Maven no encontraba `mvnw.cmd` en Windows; ahora usa la ruta
  explícita. Se quitó el contenedor de Grafana que traía la plantilla.
- **Se validó:** `SchemaIT` falló sin el esquema y pasó con él; `typecheck` y `test` en verde; el BFF
  arrancó dos veces contra la misma base sin errores.

### T2 — Base de Angular y comandos de calidad (2026-12-28)

- **Generó:** proyecto Angular 22.3 estricto y zoneless, tokens de marca en Tailwind, proxy a la API,
  ESLint con accesibilidad y el helper `expectNoAxeViolations`.
- **Se corrigió:** se quitaron Prettier y la página de ejemplo del CLI. Se eliminó la paleta propia de
  Tailwind para que solo existan nuestros colores.
- **Se validó:** el test falló con la página de ejemplo y pasó con `App`; una plantilla rota hace
  fallar `typecheck` y `lint`; el servidor de desarrollo entrega `Referrer-Policy` y llega al BFF.

### T3 — Contrato OpenAPI y cliente generado (2026-12-28)

- **Generó:** `contracts/openapi.yaml` con las 7 operaciones, `OpenApiContractTest` y el cliente de
  TypeScript, creado con `npm run api:generate`.
- **Se corrigió:** nada en el contrato. Se agregaron dos códigos por campo que el plan no nombraba:
  `OUT_OF_RANGE` y `UNSUPPORTED_VALUE`.
- **Se validó:** el test falló sin contrato y sus 4 casos pasan con él; generar dos veces da archivos
  idénticos; `typecheck`, `test` y `lint` en verde.

### T4 — Transiciones de estado de `Payin` (2026-12-28)

- **Generó:** el dominio en Java sin Spring (`Payin`, `PayinStatus`, `PayinEvent`, `Amount`,
  `Transaction`, `InvalidTransitionException`) y `PayinTest`.
- **Se corrigió:** en el test se quitó una copia repetida de la orden. Queda anotado que la feature 2
  debe validar el monto y el vencimiento al detectar y confirmar.
- **Se validó:** los tests fallaron con `apply` sin implementar y sus 41 casos pasan; `typecheck` y
  `test` en verde.

### T5 — Catálogo de activos y validación de la creación (2026-12-28)

- **Generó:** el catálogo (USDC y USDT en Ethereum y Polygon), `CreatePayinCommand` con su validador y
  un código estable por campo, y sus tests.
- **Se corrigió:** nada tras el primer verde. Quedan anotadas las reglas que el spec no fijaba (formato
  de email, opcionales en blanco) y que T8 debe impedir que Jackson trunque la expiración.
- **Se validó:** 68 casos fallaron contra el esqueleto y pasan con la implementación; `typecheck` y
  `test` en verde.

### T6 — Crear cada orden exactamente una vez (2026-12-28)

- **Generó:** el caso de uso `CreatePayin` con sus puertos, los adaptadores JDBC, el hash de la
  petición, los generadores de token y referencia, y `CreatePayinIT`.
- **Se corrigió:** `task-verifier` rechazó la primera versión: ningún test revisaba la hora del
  historial y el de datos distintos solo cambiaba el monto. Se completaron los dos tests.
- **Se validó:** 26 casos fallaron contra el esqueleto; `typecheck` y `test` en verde, y segundo
  veredicto PASS.

### T7 — Sesión del comercio, XSRF y formato de error (2026-12-28)

- **Generó:** la configuración de Spring Security, el controlador de sesión, el formato de error
  `{ code, trace_id }` para controladores y filtros, y `SessionIT`.
- **Se corrigió:** `task-verifier` rechazó la primera versión: si la petición no aceptaba JSON, el error
  salía como un 406 vacío y el mensaje de la excepción llegaba al log. Se fijó el tipo de contenido y se
  agregó el test.
- **Se validó:** los tests fallaron antes de implementar; `typecheck` y `test` en verde, y segundo
  veredicto PASS.

### T8 — Endpoints de catálogo y creación de órdenes (2026-12-28)

- **Generó:** `GET /api/assets`, `POST /api/payins`, la configuración estricta de JSON, los errores 400 con
  `field_errors` y 409, y `PayinApiIT`.
- **Se corrigió:** un tipo JSON incorrecto devolvía 400 sin `field_errors`, contra 5.3. Se agregó el caso
  al test y se nombra el campo. Además, una `Idempotency-Key` muy larga devolvía 500; con aprobación se
  cambió 5.4 y el contrato para limitarla a 255 caracteres.
- **Se validó:** los tests fallaron antes de implementar; `typecheck` y `test` en verde, y sin la
  configuración de JSON fallan 4 casos.

### T9 — Endpoint de la vista de pago (2026-12-28)

- **Generó:** `GET /api/pay/{token}` público y de solo lectura, con `PaymentView` armada campo por campo,
  la URL del explorador, `Referrer-Policy: no-referrer` y `PaymentViewIT`.
- **Se corrigió:** el test de datos privados pasaba en vacío contra un 401; ahora exige el 200.
- **Se validó:** los tests fallaron antes de implementar; `typecheck` y `test` en verde.

### T10 — Simulador y transiciones persistidas (2026-12-29)

- **Generó:** `ApplyPayinEvent`, el guardado de la orden con su historial y transacción, el endpoint del
  simulador (solo `dev`), el 409 `INVALID_TRANSITION`, `SimulatorIT` y `SimulatorDisabledIT`.
- **Se corrigió:** con confirmaciones simultáneas se perdían 11 de 12, porque `findForUpdate` leía la
  transacción antigua; ahora bloquea primero y lee después. `task-verifier` rechazó la primera versión
  porque ningún test probaba la hora del historial.
- **Se validó:** los tests fallaron antes de implementar; `typecheck` y `test` en verde, sin `@Profile`
  falla el test de 9.2, y segundo veredicto PASS.

### T11 — Script del simulador y Checkpoint A (2026-12-29)

- **Generó:** `scripts/simulate-payin.mjs` sin dependencias, sus 3 tests con `node --test` y
  `test:scripts` dentro de `npm test`.
- **Se corrigió:** el script y el stub usaban un estado `CONFIRMING` que no existe; lo mostró la corrida
  contra el BFF real. El stub ahora pide 5 confirmaciones, para que un número fijo no pase.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde;
  Checkpoint A hasta `SETTLED` y veredicto PASS.

### T12 — Interceptores HTTP y mensajes de error (2026-12-29)

- **Generó:** `traceInterceptor`, `errorInterceptor`, `ApiError`, los mensajes en español,
  `provideHttpClient` y sus tests.
- **Se corrigió:** nada después de la primera implementación.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde.

### T13 — `toMinorUnits` (2026-12-29)

- **Generó:** `toMinorUnits` y `AmountError`, solo con texto y `bigint`, y sus 31 casos de prueba.
- **Se corrigió:** nada después de la primera implementación.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde, y
  veredicto PASS: los casos detectaron 13 variantes con errores a propósito.

### T14 — Login, servicio de sesión y guard (2026-12-29)

- **Generó:** `SessionService`, `sessionGuard`, `LoginPage`, `CreatePayinPage` con cierre de sesión, las
  rutas diferidas, el estilo de botón y sus tests.
- **Se corrigió:** un error de T12: en `login` y `logout` el error del BFF llegaba como texto y se
  perdía su código.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde. La prueba manual en
  Chrome pasó.

### T15 — Selección de activo y red (2026-12-29)

- **Generó:** `CatalogService`, `CreatePayinForm` con activo y red, el estilo de campo y sus 7 tests.
- **Se corrigió:** nada después de la primera implementación.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde. Sin
  prueba manual en el navegador.

### T16 — Campos y validación del formulario (2026-12-29)

- **Generó:** los 13 campos de la orden, sus validadores, la lista ISO de países, los mensajes
  asociados a cada campo, el foco en el primer error y la salida `submitted`, con 42 tests nuevos.
- **Se corrigió:** en la revisión de Natalia, el país mostraba solo el nombre; ahora muestra el código de
  dos letras (`CO - Colombia`), como pide la prueba.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde. Sin
  prueba manual en el navegador.

### T17 — `CreatePayinStore` (2026-12-29)

- **Generó:** `CreatePayinStore`, con un envío a la vez y la misma `Idempotency-Key` en los reintentos, y
  sus 8 tests.
- **Se corrigió:** un campo mal nombrado en los datos de prueba (`full_name` en vez de `name`); lo
  detectó el compilador.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde, y los
  tests detectaron 5 variantes con errores a propósito.

### T2b — Configuración de Storybook (2026-12-29)

- **Generó:** Storybook 11.1 para Angular sin addons opcionales, la story `Foundations/Tokens` y los
  comandos `storybook` y `build-storybook`.
- **Se corrigió:** el build pasaba, pero `npm run storybook` fallaba porque faltaba `browserTarget`; lo
  mostró la prueba del servidor. A pedido de Natalia, se agregó la sección de espaciado.
- **Se validó:** `build-storybook` falló antes de implementar; `typecheck`, `test`, `lint` y
  `build-storybook` en verde. Natalia revisó la story en el navegador: botones, espaciado,
  colores y los tres pesos de Poppins.

### T18 — `address-display` y acción de copiar (2026-12-29)

- **Generó:** `AddressDisplay`, el botón interno `CopyButton` sobre Angular CDK, sus 3 stories y 11
  tests. Se instaló `@angular/cdk`, ya aprobado en el stack.
- **Se corrigió:** nada después de la primera implementación.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test`, `lint` y
  `build-storybook` en verde. Natalia probó la copia de las 3 stories
  en el navegador.

### T19 — Envío de la orden, resultado y errores del BFF (2026-12-29)

- **Generó:** el envío del formulario, los errores del BFF en cada campo, el reintento, el resultado con
  el enlace y el `payin_id`, y 14 tests.
- **Se corrigió:** el mensaje de identificador repetido, que no coincidía con el spec, y un test que no
  detectaba el `disabled` nativo; lo encontró la verificación. A pedido de Natalia, se agregó "Crear
  otra orden" como criterio 5.14 del spec.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde, y
  veredicto PASS. Natalia hizo la prueba manual y vio el error en su campo. El botón "Crear otra
  orden" se agregó después; Natalia también lo probó en el navegador.

### T20 — Formato de montos y `amount-display` (2026-12-29)

- **Generó:** `formatMinorUnits`, `toPlainAmount`, el componente `AmountDisplay` con el botón de copiar de
  T18, sus 4 stories y 22 tests.
- **Se corrigió:** nada después de la primera implementación.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test`, `lint` y
  `build-storybook` en verde. Natalia revisó las 4 stories en el navegador.

### T21 — Colores de estado y `status-badge` (2026-12-29)

- **Generó:** los 6 colores de estado en `tokens.css`, el mapa protegido de los 8 estados, el componente
  `StatusBadge` con sus 8 stories y 35 tests. Los errores de campo pasaron a `status-error`.
- **Se corrigió:** un test de los íconos que renderizaba varias veces, algo que Angular no permite. Y el
  conteo de tests del BFF en T2b, T18, T19 y T20, que omitía los 124 unitarios.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test`, `lint` y
  `build-storybook` en verde. Natalia revisó las stories y los errores del formulario en el navegador.

### T22 — `PaymentStore` y polling (2026-12-29)

- **Generó:** `PaymentStore`, que consulta la orden cada 3 segundos, descarta versiones repetidas o
  anteriores y marca los datos desactualizados, y sus 16 tests.
- **Se corrigió:** faltaba un test para un error 500 del BFF; lo encontró la verificación. El código ya
  era correcto.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde, y
  veredicto PASS. Sin prueba en el navegador, porque aún no tiene interfaz.

### T23 — Página de pago: enlace e instrucciones (2026-12-29)

- **Generó:** la ruta pública `/pay/:token` y `PaymentPage`, con la carga, el enlace inválido, los datos
  para pagar, el aviso de entorno de prueba y la etiqueta `no-referrer`, y sus 18 tests.
- **Se corrigió:** un test que esperaba coma decimal, cuando el formato aprobado usa punto. Además,
  Natalia vio en pantalla el aviso de copia para lectores de pantalla, que debía estar oculto: era un
  defecto de T18, y se corrigió con su propio test y commit.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde. Natalia
  revisó la página a 320 px y aprobó el texto de la advertencia sobre la red y el activo.

### Ajuste a T19 — Enlace de pago navegable (2026-12-29)

- **Generó:** a pedido de Natalia, el enlace de pago de "Orden creada" se puede abrir en otra pestaña,
  además de copiarse. Se amplió el criterio 5.12, y `AddressDisplay` tiene una story y 3 tests más.
- **Se corrigió:** faltaba un espacio entre el enlace y "(abre otra pestaña)" para lectores de pantalla;
  lo detectó un test.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test`, `lint` y
  `build-storybook` en verde.

### T24a — `confirmation-progress` (2026-12-29)

- **Generó:** `ConfirmationProgress`, que muestra las confirmaciones con una barra ("5 de 12") o un
  mensaje adaptado cuando la red pide una sola, con sus 5 stories y 11 tests.
- **Se corrigió:** faltaba un espacio entre la etiqueta y el conteo para lectores de pantalla; lo detectó
  un test.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test`, `lint` y
  `build-storybook` en verde. Natalia eligió el texto del mensaje y revisó las 5
  stories en el navegador.

### T24b — Página de pago: confirmaciones y estados finales, y Checkpoint C (2026-12-29)

- **Generó:** el contenido de los 6 estados que faltaban en `PaymentPage`: progreso, transacción con su
  enlace al explorador, resumen del pago y referencia que se puede copiar, con sus tests.
- **Se corrigió:** faltaban dos tests que señaló la verificación: abrir otro enlace muestra la otra orden,
  y el progreso solo aparece en `DETECTED`. El código ya era correcto.
- **Se validó:** los tests del contenido nuevo fallaron antes de implementar; `typecheck`, `test` y `lint`
  en verde, y veredicto PASS. Natalia siguió una orden hasta "Pago completado" en el navegador y revisó la
  página a 320 px.

## Feature 2: tiempo real y casos difíciles (`tiempo-real`)

### Especificación (2026-12-29)

- **Generó:** `requirements.md`, `design.md`, `tasks.md` y el ADR de tiempo real, a partir del diseño
  aprobado en el brainstorming.
- **Se corrigió:** Natalia sacó Stellar del alcance, quitó una petición redundante al reconectar y pidió el
  canal sin timeout y el apagado en 2 segundos. La herramienta `Workflow` no estaba disponible, así que se
  siguieron a mano los pasos de `converge-tasks`: 8 agentes `planner` encontraron, entre otros, que T1 dejaba
  los tests en rojo y que los del QR pasaban sin probar nada.
- **Se validó:** cada criterio tiene tarea, y Natalia aprobó los tres documentos.

### T1 — Contrato (2026-12-29)

- **Generó:** la ruta del canal, los campos nuevos y los eventos del simulador en `openapi.yaml`,
  `contracts/events.md`, los tipos de TypeScript y los campos en el BFF, vacíos hasta T4.
- **Se corrigió:** el agente empezó T1 sin la aprobación explícita de Natalia; ella decidió después conservar
  el código.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde. En la primera
  corrida, 3 tests del frontend agotaron su tiempo al correr junto con los del BFF; solos, pasaron.

### T2 — Dominio: montos, vencimiento, reorg y duplicados (2026-12-29)

- **Generó:** las reglas nuevas de `Payin`, los eventos de vencimiento, reorg y error, los motivos de
  `ON_HOLD` y sus tests. Agregó a `docs/diagramas.md` la transición aprobada para un pago tardío.
- **Se corrigió:** el test de transiciones inválidas usaba el mismo hash del pago ya registrado, así que ya no
  habría probado el rechazo de otro pago.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde. Tres errores
  introducidos a propósito en una copia fueron detectados.

### T3 — Persistencia y vencimiento automático (2026-12-29)

- **Generó:** las columnas nuevas, la lectura de la transacción vigente, `ExpirePayins` y el proceso que vence
  las órdenes cada 5 segundos, con sus tests.
- **Se corrigió:** dos tests de la feature 1 insertaban transacciones con SQL y ahora indican cuál es la
  vigente. Un evento que no cambia la orden ya no se guarda.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde. Cinco errores
  introducidos a propósito en una copia fueron detectados. La base local se recreó con aprobación de Natalia.

### T4 — Canal en tiempo real (2026-12-29)

- **Generó:** el canal SSE con su latido, la publicación después del commit, la vista con el motivo de
  `ON_HOLD`, el aviso de reorg y la URI del QR, los exploradores de las redes de prueba y sus tests.
- **Se corrigió:** el test de un cambio revertido no provocaba el error en la base, porque la fila de prueba
  tenía el mismo estado que el cambio. La primera prueba de Ctrl+C no llegó al BFF y se repitió.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde. Cinco errores
  introducidos a propósito en dos copias fueron detectados. Con `curl` se leyó el canal por el proxy de
  Angular, y el BFF se apagó en 2,3 segundos con un canal abierto.

### T5 — Simulador y escenarios (2026-12-29)

- **Generó:** los eventos nuevos del simulador, la repetición de las dos últimas vistas y la opción
  `--scenario` del script, con sus tests.
- **Se corrigió:** `task-verifier` revisó T1–T5 y encontró que los tests de T2 no probaban un pago repetido en
  `FAILED`; se agregó. También avisó de un texto de prueba de Natalia en el botón "Cerrar sesión", que ella
  quitó.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde. Cuatro errores
  introducidos a propósito en una copia fueron detectados. Los 9 escenarios llegaron a su resultado contra un
  BFF real.

### T6 — La página sigue el canal y se reconecta (2026-12-29)

- **Generó:** `PaymentChannel`, con el límite de silencio y los reintentos; los cambios de `PaymentStore` para
  consultar solo con el canal caído; la hora del servidor y `refresh()` para T8; un `EventSource` falso para
  los tests, y el canal en `docs/diagramas.md`.
- **Se corrigió:** los tests de la feature 1 que consultaban cada 3 segundos ahora lo hacen con el canal
  caído, y `SETTLED` ya no detiene el seguimiento, como aprobó el spec.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` y `lint` en verde. Seis errores
  introducidos a propósito en una copia fueron detectados. Natalia lo probó en el navegador: con el BFF
  apagado la página conservó el estado, y al volver el canal se detuvieron las consultas.

### T7 — Motivos, aviso de reorg y datos desactualizados (2026-12-29)

- **Generó:** los mensajes de cada motivo de `ON_HOLD`, el aviso de reorg sin los datos de pago, la advertencia
  de datos desactualizados y la zona que anuncia cada estado, con sus tests.
- **Se corrigió:** al probarlo, Natalia notó que los motivos no decían qué hacer. Aprobó cuatro textos nuevos,
  que piden contactar a soporte, y se cambió el criterio 9.2 del spec. Un test que no probaba nada (el de no
  repetir anuncios) también se corrigió.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `test` del frontend y `lint` en verde.
  Cuatro errores introducidos a propósito en una copia fueron detectados. Natalia probó en el navegador todos
  los motivos, el reorg y el aviso, apagando y encendiendo el BFF. Cierra también T25 de la feature 1.

### T8 — Cuenta regresiva y código QR (2026-12-29)

- **Generó:** la cuenta regresiva con la hora del servidor y el código QR de la URI de pago, con sus tests e
  historias de Storybook. Agregó la dependencia aprobada `uqr`, con versión exacta.
- **Se corrigió:** `task-verifier` revisó T6 a T8 y encontró que, si una orden dejaba de existir con la página
  abierta, su último estado seguía visible. Se corrigió con un test, y se agregaron otros dos que faltaban.
- **Se validó:** los tests fallaron antes de implementar; `typecheck`, `lint` y los 370 tests del frontend en
  verde. Un lector independiente leyó el QR dibujado, y los errores introducidos a propósito en una copia
  fueron detectados. Natalia aprobó los textos y probó en el navegador la cuenta, el escaneo, los 320 px y la
  llegada a cero.

### T26 de la feature 1 — Privacidad del token y `trace_id` en los logs (2026-12-29)

- **Generó:** una línea de log por petición, con la plantilla de la ruta y el `trace_id`, y el test
  `LogPrivacyIT`, que revisa los logs y las trazas.
- **Se corrigió:** el test encontró dos fugas que el plan no mencionaba: Tomcat escribía la ruta que no podía
  interpretar, y las trazas de Spring Security guardaban el mensaje de las excepciones. También se corrigió el
  propio test, porque un fallo hacía fallar a los siguientes.
- **Se validó:** 13 de los 14 tests iniciales fallaron antes de implementar. Todas las suites en verde. Cinco
  errores introducidos a propósito en copias fueron detectados. Natalia comprobó en la terminal del BFF que
  las líneas no tienen el token ni datos del pagador.

### T27 de la feature 1 — Registro de errores del navegador (2026-12-29)

- **Generó:** `AppErrorHandler`, que registra cada error inesperado como JSON con nombre, código, `trace_id` y
  plantilla de la ruta, y sus tests.
- **Se corrigió:** dos tests fallaban porque `TestBed` vuelve a lanzar cada error y se registraba dos veces;
  ahora usan una aplicación creada con la configuración real.
- **Se validó:** los 12 tests fallaron antes de implementar. `typecheck`, `lint`, build y los 382 tests del
  frontend en verde. Cinco errores introducidos a propósito en una copia fueron detectados. Natalia lo probó
  en la consola de la página de pago.
- **Decisión de Natalia:** en la feature 4, un endpoint del BFF recibirá estos errores y los Web Vitals.

### Ajuste a T26 — Logs del BFF en JSON (2026-12-29)

- **Generó:** el formato JSON de los logs, con cada dato en su campo, y sus tests. El perfil `dev` sigue en
  texto, para leerlo en la terminal.
- **Se corrigió:** Natalia preguntó si los logs salían en JSON. T26 los había dejado como texto, aunque la
  prueba pide logs estructurados.
- **Se validó:** los tests fallaron antes del cambio, y las suites del BFF quedaron en verde. `LogPrivacyIT`
  ahora lee cada línea como JSON, también las de errores.

### T29 de la feature 1 — Arranque con un comando, Playwright y README (2026-12-29)

- **Generó:** `npm run dev`, la configuración de Playwright para escritorio y 320 px, y el README.
- **Se corrigió:** se quitó de Playwright la salida del BFF, que llenaba la terminal.
- **Se validó:** se siguió el README en una copia limpia y un test temporal pasó en un navegador real, con axe.
  Todas las suites en verde. Al detener el BFF, el lanzador cerró también el frontend. Natalia comprobó el
  cierre con Ctrl+C.

### Loop e2e de la feature 1 (2026-12-29)

- **Generó:** el plan de 3 casos, sus tests de Playwright (`generate-tests`) y el reporte (`healer`).
- **Se corrigió:** los archivos de los agentes, que esperaban otro puerto y otra estructura. La aplicación no
  necesitó cambios.
- **Se validó:** los 3 casos pasan en escritorio y a 320 px. `healer` comprobó con copias alteradas que los tests
  detectan una recarga de la página, una clave de idempotencia distinta y un contraste insuficiente.
- **Desviación:** el MCP de Playwright no estaba disponible; los agentes usaron la librería de Playwright.

### ADR pendientes (2026-12-30)

- **Generó:** los ADR 0002 a 0007: estado, detección de cambios, montos, estilos, BFF y sesión, y almacenamiento.
- **Se corrigió:** nada en el código. El ADR 0006 declara que la Content-Security-Policy sigue pendiente.
- **Se validó:** cada afirmación sobre la aplicación se contrastó con el código. Falta la lectura de Natalia.

### Spec de la consola (2026-12-30)

- **Generó:** `requirements.md`, `design.md` y, con el workflow `converge-tasks`, `tasks.md`.
- **Se corrigió:** Natalia ajustó la búsqueda, la posición de las páginas, la tabla y los decimales. El límite de
  6 tareas se escribió en el diseño, porque el workflow solo recibe la carpeta.
- **Se validó:** el plan respeta el límite, el orden y los ajustes, y cubre todos los criterios.

### Consola, T1: contrato, ledger y saldos (2026-12-30)

- **Generó:** el contrato de las cuatro rutas de la consola, la tabla del ledger, `GET /api/balances` y el control
  de decimales al arrancar.
- **Se corrigió:** un test propio que llamaba dos veces al servicio y fallaba sin que hubiera un error en el código.
- **Se validó:** todas las suites, `task-verifier` con fallos introducidos en copias, y la aplicación real: el saldo
  subió al acreditar y volvió a cero con un reorg. La base local se recreó con autorización.

### Consola, T2: listado con filtros y layout (2026-12-30)

- **Generó:** `GET /api/payins` con filtros, búsqueda y páginas por posición; el layout de la consola y la pantalla
  del listado, con los filtros en la URL.
- **Se corrigió:** un formateador cambió archivos ajenos a la tarea y se restauraron. `task-verifier` pidió dos
  tests más, sin errores en el código.
- **Se validó:** todas las suites, los e2e de la feature 1, fallos introducidos en una copia y un recorrido en el
  navegador, también con teclado a 320 px.

### Consola, T3: detalle de la orden (2026-12-30)

- **Generó:** `GET /api/payins/{payin_id}` y la pantalla del detalle, con historial, transacciones y datos para
  soporte.
- **Se corrigió:** dos errores en los tests propios: una referencia repetida entre comercios y una búsqueda ambigua
  en la pantalla. El código no cambió por ellos.
- **Se validó:** todas las suites, `task-verifier` con fallos introducidos en una copia y un recorrido en el navegador
  con una orden revertida, también a 320 px. Natalia aprobó los textos.

### Consola, T4: órdenes en revisión y saldos (2026-12-30)

- **Generó:** las pantallas `/exceptions` y `/balances`, sus enlaces en el menú y la columna del motivo en la tabla
  compartida.
- **Se corrigió:** nada en el código después de los tests.
- **Se validó:** todas las suites, `task-verifier` con 14 fallos introducidos en una copia, todos detectados, y la
  aplicación real: el saldo subió al acreditar y volvió a su valor con un reorg. Natalia aprobó los textos.

### Consola, T5: tiempo real del detalle (2026-12-30)

- **Generó:** el canal `GET /api/payins/{payin_id}/events`, que solo avisa la versión, y el seguimiento de la orden en
  el detalle, con consultas cada 3 segundos si el canal se cae. La conexión, el silencio y los reintentos pasaron a
  código común con la página de pago.
- **Se corrigió:** `task-verifier` dio FAIL por dos tests débiles, sin errores en la aplicación: uno pasaba aunque los
  avisos llegaran a otras órdenes, y otro se colgaba en vez de fallar.
- **Se validó:** todas las suites, los e2e de la feature 1, fallos introducidos en una copia y un recorrido en el
  navegador que incluyó apagar y encender el BFF.

### Consola, T6: estados de las vistas y accesibilidad (2026-12-30)

- **Generó:** los estados de carga, vacío, error y datos desactualizados en las cuatro vistas, la hora del último dato
  y el manejo del foco cuando desaparece el control que lo tenía. El README ya describe la consola.
- **Se corrigió:** `task-verifier` dio PASS, pero encontró dos huecos en los tests, sin errores en la aplicación. Se
  reforzaron, y ahora detectan los fallos que antes pasaban.
- **Se validó:** todas las suites, los e2e de la feature 1, 25 fallos introducidos en una copia y un recorrido en el
  navegador con el BFF apagado, con teclado y a 320 px. Natalia aprobó los textos.

### Consola: loop e2e (2026-12-30)

- **Generó:** el plan con 3 casos, `e2e/consola.spec.ts` y el reporte de `healer`.
- **Se corrigió:** nada en la aplicación ni en los tests. Al empezar falló un test del BFF porque la terminal tenía
  definido `SPRING_PROFILES_ACTIVE=dev`; sin esa variable, todo pasa.
- **Se validó:** GREEN en la primera vuelta, con 12 de 12 tests en escritorio y a 320 px, incluidos los de la feature 1.

### Cierre de calidad, T1: Web Vitals y encabezados de seguridad (2026-12-30)

- **Generó:** la captura de LCP, INP y CLS, la Content-Security-Policy y `e2e/seguridad.spec.ts`.
- **Se corrigió:** se desactivó el CSS crítico que Angular incrusta en producción, porque necesita un script en línea y
  la política lo impide.
- **Se validó:** todas las suites, 16 de 16 e2e, `task-verifier` con 6 fallos introducidos en una copia (detectó 5) y la
  compilación de producción con la política estricta. El sexto fallo muestra un límite: ningún test automático
  comprueba la librería real, que se revisó en el navegador. Natalia aprobó el diseño y la dependencia.

### Errores del navegador en el log del BFF (2026-12-30)

- **Generó:** `POST /api/client-errors`, el envío desde `AppErrorHandler`, sus tests y el spec `errores-frontend`.
- **Se corrigió:** Natalia preguntó por este pendiente y el agente respondió que no estaba anotado, pero sí lo estaba, en
  T27. `task-verifier` dio PASS y señaló que la lista de rutas del BFF podía quedar atrás; ahora el test la lee del
  contrato.
- **Se validó:** todas las suites, 16 de 16 e2e, 12 fallos introducidos en una copia, todos detectados, y 12 errores
  reales en el navegador. Esa prueba mostró que un error anterior a la primera respuesta del BFF recibe 403, y se declaró
  como límite. Los Web Vitals siguen en la consola del navegador.
