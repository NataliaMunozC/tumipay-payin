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
| ON_HOLD | En revisión | Ámbar | Pausa | Tu pago está en revisión: *motivo*. | Copiar referencia |
| FAILED | Error | Rojo | Alerta | No pudimos procesar la orden. Contacta a soporte. | Copiar referencia |
 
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
            bff["<b>BFF</b><br/>[Java, Spring Boot]<br/>API REST, sesión, idempotencia"]
            sse["<b>Canal de tiempo real</b><br/>[Server-Sent Events]<br/>Eventos con versión del estado"]
            sim["<b>Simulador</b><br/>[Java]<br/>Pay-in, ledger y red blockchain"]
        end
        db[("<b>Almacenamiento</b><br/>[PostgreSQL]<br/>Órdenes, historial, claves")]
    end
 
    comercio -->|HTTPS| web
    pagador -->|HTTPS| web
    web -->|"REST/JSON, cookie HttpOnly en la consola"| bff
    sse -->|Eventos de estado| web
    web -.->|Polling de respaldo| bff
    bff -->|Puerto de Pay-in| sim
    sim -->|Cambios de estado| bff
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
 
Pendiente: se dibuja cuando exista el esqueleto de Angular.
 
## Suposiciones
 
1. **Reorg:** si la orden sigue vigente y no se ha acreditado, vuelve a AWAITING_PAYMENT. Si ya venció o ya se acreditó, pasa a ON_HOLD.
2. **Monto distinto:** se evalúa al completar las confirmaciones, no al detectar la transferencia, porque antes un reorg podría revertirla.
3. **Pago a tiempo:** cuenta el momento en que se detecta. Si se detecta antes de vencer, la orden no expira mientras se confirma.
4. **Salida de ON_HOLD:** la revisión ocurre fuera de esta aplicación. La consola muestra el motivo, pero no lo resuelve.
5. **Un solo pago por orden:** no se suman transferencias parciales.
6. **Inicio de la vigencia:** el tiempo de expiración corre desde que se asigna la dirección, no desde que se crea la orden.
 