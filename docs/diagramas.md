# Diagramas: Pay-in en stablecoins
 
La prueba no define algunas transiciones. Las suposiciones están al final, en "Suposiciones".
 
## 1. Máquina de estados
 
El backend decide todas las transiciones. La interfaz solo las muestra.
 
```mermaid
stateDiagram-v2
    [*] --> CREATED: orden registrada
    CREATED --> AWAITING_PAYMENT: dirección asignada
    CREATED --> FAILED: error no recuperable al asignar
    AWAITING_PAYMENT --> DETECTED: transferencia observada
    AWAITING_PAYMENT --> EXPIRED: vence sin pago
    AWAITING_PAYMENT --> ON_HOLD: pago detectado después de vencer
    DETECTED --> CONFIRMED: confirmaciones completas y monto exacto
    DETECTED --> ON_HOLD: confirmaciones completas y monto distinto
    DETECTED --> AWAITING_PAYMENT: reorg, orden vigente
    DETECTED --> ON_HOLD: reorg, orden vencida
    CONFIRMED --> SETTLED: acreditado en el ledger
    CONFIRMED --> AWAITING_PAYMENT: reorg, orden vigente
    CONFIRMED --> ON_HOLD: reorg, orden vencida
    CONFIRMED --> FAILED: error no recuperable al acreditar
    EXPIRED --> ON_HOLD: pago tardío
    SETTLED --> ON_HOLD: reorg después de acreditar
 
    classDef neutro fill:#e5e7eb,stroke:#374151,color:#374151
    classDef espera fill:#e9e6f6,stroke:#3d0f72,color:#3d0f72
    classDef progreso fill:#dbeafe,stroke:#1e40af,color:#1e40af
    classDef exito fill:#dcfce7,stroke:#15803d,color:#166534
    classDef alerta fill:#fef3c7,stroke:#b45309,color:#92400e
    classDef error fill:#fee2e2,stroke:#b91c1c,color:#991b1b
    class CREATED,EXPIRED neutro
    class AWAITING_PAYMENT espera
    class DETECTED,CONFIRMED progreso
    class SETTLED exito
    class ON_HOLD alerta
    class FAILED error
```
 
### Representación visual
 
El color nunca va solo: siempre lo acompañan el ícono y el texto.
 
| Estado | Etiqueta | Color | Ícono | Mensaje al pagador | Acciones |
|---|---|---|---|---|---|
| CREATED | Preparando | Gris | Spinner | Estamos preparando tu dirección de pago. | Ninguna |
| AWAITING_PAYMENT | Esperando pago | Lavanda | Reloj | Envía el monto exacto por la red indicada. | Copiar dirección, monto y memo; ver QR |
| DETECTED | Pago detectado | Azul | Lupa | Vimos tu transferencia. Aún no está confirmada. | Ver transacción |
| CONFIRMED | Confirmado, por acreditar | Azul | Un check | La red confirmó tu pago. Falta acreditarlo al comercio. | Ver transacción |
| SETTLED | Pago completado | Verde | Doble check | El pago fue acreditado al comercio. | Ver resumen y transacción |
| EXPIRED | Vencida | Gris | Reloj tachado | La orden venció. No envíes fondos. Si ya enviaste, contacta a soporte con esta referencia. | Copiar referencia |
| ON_HOLD | En revisión | Ámbar | Pausa | Según el motivo, en la tabla siguiente | Copiar referencia |
| FAILED | Error | Rojo | Alerta | No pudimos procesar la orden. Contacta a soporte. | Copiar referencia |
 
**Motivos de ON_HOLD:**
 
| Motivo | Texto para el comercio | Mensaje al pagador |
|---|---|---|
| UNDERPAID | Pago insuficiente | Tu pago está en revisión: recibimos menos del monto indicado. Contacta a soporte con esta referencia. |
| OVERPAID | Pago en exceso | Tu pago está en revisión: recibimos más del monto indicado. Contacta a soporte con esta referencia. |
| LATE | Pago tardío | Tu pago está en revisión: llegó después del vencimiento. Contacta a soporte con esta referencia. |
| REVERTED | Pago revertido | Tu pago está en revisión: la red revirtió la transferencia. No vuelvas a pagar todavía: contacta a soporte con esta referencia. |
 
**Regresión por reorg:** al volver a AWAITING_PAYMENT, la página avisa: "La red revirtió la transferencia que habíamos detectado. No vuelvas a pagar todavía: revisa tu wallet o contacta a soporte." La transacción revertida queda en el historial.
 
## 2. Flujo del Pay-in
 
```mermaid
flowchart TD
    A([Comercio llena el formulario]) --> B{¿Datos válidos?}
    B -- No --> A1[Mostrar errores por campo] --> A
    B -- Sí --> C[BFF recibe la solicitud con Idempotency-Key]
    C --> C1{¿Clave ya usada?}
    C1 -- "Sí, mismos datos" --> C2[Devolver la orden original]
    C1 -- "Sí, otros datos" --> C3[Rechazar con 409]
    C1 -- No --> D["CREATED: se guardan la orden y la clave"]
    C2 --> E
    D --> E[Comercio comparte el enlace de pago]
    D --> F0[Servicio de Pay-in asigna dirección, y memo si la red lo pide]
    F0 --> F{¿Dirección asignada?}
    F -- No --> X[FAILED]
    F -- Sí --> G[AWAITING_PAYMENT]
    E --> H[Pagador abre la página de pago]
    G --> H
    H --> I{¿Llega una transferencia antes de vencer?}
    I -- No --> J[EXPIRED]
    J -- Llega tarde --> R[ON_HOLD]
    I -- Sí --> K[DETECTED]
    K --> L{¿Hubo reorg?}
    L -- "Sí, orden vigente" --> G
    L -- "Sí, orden vencida" --> R
    L -- No --> M{¿Confirmaciones completas?}
    M -- No --> K
    M -- Sí --> N{¿Monto exacto?}
    N -- No --> R
    N -- Sí --> O[CONFIRMED]
    O --> P{¿Resultado al acreditar?}
    P -- "Reorg, orden vigente" --> G
    P -- "Reorg, orden vencida" --> R
    P -- Error no recuperable --> X
    P -- Acreditado --> Q[SETTLED]
    Q -- Reorg posterior --> R
```
 
## 3. Contexto (C4, nivel 1)
 
```mermaid
flowchart TB
    comercio["<b>Comercio</b><br/>[Persona]<br/>Crea y monitorea órdenes"]
    pagador["<b>Pagador</b><br/>[Persona]<br/>Paga desde su propia wallet"]
    app["<b>Pay-in en stablecoins</b><br/>[Sistema]<br/>Página de pago, consola y BFF"]
    payin["<b>Servicio de Pay-in y ledger</b><br/>[Externo, simulado]<br/>Decide estados y saldos"]
    red["<b>Red blockchain</b><br/>[Externo, simulado]<br/>Transferencias y confirmaciones"]
    explorador["<b>Explorador de bloques</b><br/>[Externo]<br/>Detalle público de la transacción"]
 
    comercio -->|Crea y consulta órdenes| app
    comercio -.->|Comparte el enlace| pagador
    pagador -->|Ve instrucciones y estado| app
    pagador -->|Envía USDC o USDT, fuera de la app| red
    app -->|Consulta estados y saldos| payin
    payin -->|Sigue transferencias| red
    app -.->|Enlaza el hash| explorador
 
    classDef persona fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
    classDef sistema fill:#1d4ed8,stroke:#1e3a8a,color:#ffffff
    classDef externo fill:#e5e7eb,stroke:#374151,color:#111827
    class comercio,pagador persona
    class app sistema
    class payin,red,explorador externo
```
 
## 4. Contenedores (C4, nivel 2)
 
```mermaid
flowchart TB
    comercio["<b>Comercio</b><br/>[Persona]"]
    pagador["<b>Pagador</b><br/>[Persona]"]
 
    subgraph sistema["Pay-in en stablecoins"]
        web["<b>Aplicación web</b><br/>[Angular, TypeScript]<br/>Página de pago y consola"]
        subgraph proceso["Proceso Spring Boot"]
            bff["<b>BFF</b><br/>[Java, Spring Boot]<br/>API REST, sesión, idempotencia,<br/>transiciones y ledger"]
            sse["<b>Canal de tiempo real</b><br/>[Server-Sent Events]<br/>Eventos con versión del estado"]
            sim["<b>Simulador</b><br/>[Java, solo en desarrollo]<br/>Eventos de Pay-in y de la red"]
        end
        db[("<b>Almacenamiento</b><br/>[PostgreSQL]<br/>Órdenes, historial, claves<br/>y movimientos del ledger")]
    end
 
    comercio -->|HTTPS| web
    pagador -->|HTTPS| web
    web -->|"REST/JSON, cookie HttpOnly en la consola"| bff
    sse -->|Eventos de estado| web
    web -.->|Polling de respaldo| bff
    sim -->|"Eventos: dirección, pago, confirmaciones, reorg"| bff
    bff -->|Publica eventos| sse
    bff -->|JDBC| db
 
    classDef persona fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
    classDef cont fill:#1d4ed8,stroke:#1e3a8a,color:#ffffff
    classDef simulado fill:#e5e7eb,stroke:#374151,color:#111827
    class comercio,pagador persona
    class web,bff,sse,db cont
    class sim simulado
```
 
## 5. Componentes frontend
 
Las flechas van de quien usa a quien es usado. Son dos diagramas para que se lean: el primero tiene la creación y el
pago; el segundo, las demás pantallas de la consola.
 
### Creación y página de pago
 
```mermaid
flowchart TB
    rutas["<b>Rutas</b><br/>[app.routes.ts]<br/>Carga diferida con loadComponent"]
 
    subgraph features["features: presentación y estado de cada pantalla"]
        login["<b>LoginPage</b><br/>[Página]<br/>/login"]
        layout["<b>ConsoleLayout</b><br/>[Componente]<br/>Navegación y cierre de sesión"]
        crear["<b>CreatePayinPage</b><br/>[Página]<br/>/payins/new"]
        form["<b>CreatePayinForm</b><br/>[Componente]<br/>Campos y validación"]
        crearStore["<b>CreatePayinStore</b><br/>[Servicio con Signals]<br/>Envío e Idempotency-Key"]
        pago["<b>PaymentPage</b><br/>[Página pública]<br/>/pay/:token"]
        pagoStore["<b>PaymentStore</b><br/>[Servicio con Signals]<br/>Canal, polling de respaldo<br/>y descarte por versión"]
    end
 
    subgraph shared["shared: piezas reutilizables, sin acceso al BFF"]
        ui["<b>shared/ui</b><br/>[Componentes]<br/>StatusBadge, AmountDisplay,<br/>AddressDisplay, ConfirmationProgress,<br/>ExpirationCountdown, PaymentQr"]
        money["<b>shared/money</b><br/>[Funciones]<br/>toMinorUnits, formatMinorUnits"]
    end
 
    subgraph core["core: servicios transversales"]
        guard["<b>sessionGuard</b><br/>[Guard]<br/>Exige sesión del comercio"]
        sesion["<b>SessionService</b><br/>[Servicio global]<br/>Comercio con sesión"]
        catalogo["<b>CatalogService</b><br/>[Servicio]<br/>Activos, redes y decimales"]
        interceptores["<b>Interceptores HTTP</b><br/>[Funciones]<br/>traceparent y errores"]
        observa["<b>AppErrorHandler y Web Vitals</b><br/>[Arrancan con la aplicación]<br/>Registran errores, LCP, INP y CLS"]
    end
 
    subgraph datos["data-access: acceso a datos"]
        api["<b>Cliente de la API</b><br/>[Generado desde openapi.yaml]<br/>Tipos y servicios"]
        canal["<b>PaymentChannel</b><br/>[Servicio global]<br/>EventSource, silencio y reintentos"]
    end
 
    bff["<b>BFF</b><br/>[Spring Boot]<br/>API REST y canal SSE"]
 
    observa -->|Patrón de la ruta| rutas
    observa -->|Envía los errores| api
    rutas --> login
    rutas --> guard
    guard -->|Con sesión| layout
    layout --> crear
    layout --> sesion
    rutas -->|Sin sesión| pago
    guard --> sesion
    login --> sesion
    crear --> form
    crear --> crearStore
    crear --> ui
    form --> catalogo
    form --> money
    pago --> pagoStore
    pago --> ui
    ui --> money
    sesion --> api
    catalogo --> api
    crearStore --> api
    pagoStore --> api
    pagoStore --> canal
    canal -->|"EventSource, sin interceptores"| bff
    api -->|HttpClient| interceptores
    interceptores -->|"/api, por el proxy de desarrollo"| bff
 
    classDef pagina fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
    classDef servicio fill:#1d4ed8,stroke:#1e3a8a,color:#ffffff
    classDef apoyo fill:#e9e6f6,stroke:#3d0f72,color:#3d0f72
    classDef externo fill:#e5e7eb,stroke:#374151,color:#111827
    class login,layout,crear,form,pago pagina
    class crearStore,pagoStore,sesion,catalogo,canal servicio
    class rutas,guard,interceptores,observa,ui,money,api apoyo
    class bff externo
```
 
### Pantallas de la consola

Todas se abren dentro de `ConsoleLayout` y exigen sesión.

```mermaid
flowchart TB
    layout["<b>ConsoleLayout</b><br/>[Componente]<br/>Navegación y cierre de sesión"]

    subgraph consola["features/console"]
        lista["<b>PayinsPage</b><br/>[Página]<br/>/payins"]
        revision["<b>ExceptionsPage</b><br/>[Página]<br/>/exceptions"]
        saldos["<b>BalancesPage</b><br/>[Página]<br/>/balances"]
        detalle["<b>PayinDetailPage</b><br/>[Página]<br/>/payins/:id"]
        filtros["<b>PayinFiltersForm</b><br/>[Componente]<br/>Formulario de filtros"]
        resultado["<b>PayinsResult y PayinsTable</b><br/>[Componentes]<br/>Tabla, páginas y listas vacías"]
        consulta["<b>payin-query</b><br/>[Funciones]<br/>De la URL a la consulta"]
        loadable["<b>loadable</b><br/>[Función]<br/>Cargando, datos, error<br/>y desactualizado"]
        aviso["<b>LoadStatus</b><br/>[Componente]<br/>Mensajes y reintento"]
        store["<b>PayinDetailStore</b><br/>[Servicio con Signals]<br/>Canal, polling de respaldo<br/>y descarte por versión"]
    end

    ui["<b>shared/ui</b><br/>[Componentes]"]

    subgraph datos["data-access"]
        api["<b>Cliente de la API</b><br/>[Generado desde openapi.yaml]"]
        canal["<b>PayinChannel</b><br/>[Servicio global]<br/>Avisa la versión de una orden"]
        comun["<b>event-channel</b><br/>[Función]<br/>EventSource, silencio y reintentos.<br/>También la usa PaymentChannel"]
    end

    bff["<b>BFF</b><br/>[Spring Boot]"]

    layout --> lista
    layout --> revision
    layout --> saldos
    layout --> detalle
    lista --> filtros
    lista --> consulta
    lista --> resultado
    lista --> loadable
    revision --> consulta
    revision --> resultado
    revision --> loadable
    saldos --> loadable
    saldos --> aviso
    resultado --> aviso
    detalle --> aviso
    detalle --> store
    lista --> api
    revision --> api
    saldos --> api
    saldos --> ui
    resultado --> ui
    detalle --> ui
    store --> api
    store --> canal
    canal --> comun
    comun -->|EventSource| bff
    api -->|HttpClient| bff

    classDef pagina fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
    classDef servicio fill:#1d4ed8,stroke:#1e3a8a,color:#ffffff
    classDef apoyo fill:#e9e6f6,stroke:#3d0f72,color:#3d0f72
    classDef externo fill:#e5e7eb,stroke:#374151,color:#111827
    class layout,lista,revision,saldos,detalle,filtros,resultado,aviso pagina
    class store,canal servicio
    class consulta,loadable,comun,ui,api apoyo
    class bff externo
```

- **Datos en un solo sentido:** el cliente recibe la respuesta, el servicio la expone como signal de solo lectura y la página la muestra. El listado, las órdenes en revisión y los saldos no necesitan un store: la página pide los datos y `loadable` los convierte en un solo signal.
- **Vida de los servicios:** `SessionService` es global. `PaymentStore`, `PayinDetailStore`, `CreatePayinStore` y `CatalogService` se proveen en su componente y se destruyen con él; así se cierran el canal y el polling al salir. `PaymentChannel` y `PayinChannel` son globales, pero no guardan estado: cada suscripción abre y cierra su propia conexión.
- **Omitido para que se lea:** el catálogo, que también usa el listado para sus filtros; los mensajes de error de `core`, que usan las páginas y el formulario, y los tipos generados, que usan todas las capas.
 
## Suposiciones
 
1. **Reorg:** si la orden sigue vigente y no se ha acreditado, vuelve a AWAITING_PAYMENT. Si ya venció o ya se acreditó, pasa a ON_HOLD.
2. **Monto distinto:** se evalúa al completar las confirmaciones, no al detectar la transferencia, porque antes un reorg podría revertirla.
3. **Pago a tiempo:** cuenta el momento en que se detecta. Si se detecta antes de vencer, la orden no expira mientras se confirma.
4. **Salida de ON_HOLD:** la revisión ocurre fuera de esta aplicación. La consola muestra el motivo, pero no lo resuelve.
5. **Un solo pago por orden:** no se suman transferencias parciales.
6. **Inicio de la vigencia:** el tiempo de expiración corre desde que se asigna la dirección, no desde que se crea la orden.
 