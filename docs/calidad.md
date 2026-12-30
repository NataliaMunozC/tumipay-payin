# Calidad, integración continua y control de los agentes

Cómo se asegura la calidad del código, qué pipeline lo revisaría y cómo se controló el trabajo hecho con agentes de IA
(*Harness Engineering*).

## 1. Métodos y herramientas

| Qué se cuida | Cómo | Herramienta |
|---|---|---|
| Tipos | TypeScript estricto, también en las plantillas | `ngc` con `strictTemplates` |
| Estilo y errores comunes | Reglas para el código y para la accesibilidad de las plantillas | ESLint y `angular-eslint` |
| Reglas de negocio | Tests del dominio, sin Spring ni base de datos | JUnit y Mockito |
| Persistencia e idempotencia | Tests contra un PostgreSQL real | Testcontainers |
| Componentes y pantallas | Tests desde lo que ve la persona | Vitest y Testing Library |
| Contrato | Tipos generados, y un test que revisa el contrato | OpenAPI |
| Accesibilidad | axe en tests de componentes y en el navegador, con contraste | axe-core |
| Flujos completos | Escritorio y 320 px, contra la aplicación real | Playwright |

**TDD:** primero un test que falla, después el código. El nombre de cada test empieza con el criterio del spec que
prueba, por ejemplo `[F3 8.4]`.

**La pirámide:** muchos tests rápidos abajo y pocos e2e arriba.

| Nivel | Cantidad |
|---|---|
| Unitarios y de componentes del frontend | 535 |
| Unitarios del BFF | 198 |
| Integración del BFF, con PostgreSQL | 226 |
| Scripts | 21 |
| e2e (8 casos en 2 tamaños de pantalla) | 16 |

**En un equipo agregaría:** revisión de otra persona en cada pull request, reglas de arquitectura con ArchUnit para que
el dominio no dependa de Spring, y mutation testing con PIT y Stryker en montos y estados.

## 2. Integración continua (propuesta)

No está implementada: hoy las verificaciones se corren en local, con los mismos comandos. Usaría **GitHub Actions**,
porque el repositorio ya está en GitHub y sus máquinas incluyen Docker, que necesitan los tests del BFF.

```mermaid
flowchart LR
    pr([Pull request]) --> a["Tipos y lint"]
    pr --> b["Tests del frontend<br/>y de los scripts"]
    pr --> c["Tests del BFF<br/>con Testcontainers"]
    pr --> d["Seguridad:<br/>secretos y dependencias"]
    pr --> f["Contrato:<br/>código generado al día"]
    a & b & c & d & f --> e["e2e y axe"]
    e --> r{"Revisión humana"}
    r -->|Aprobada| m([main])
    m --> i["Imágenes y despliegue<br/>a pruebas"]
    i --> p["Producción gradual,<br/>con aprobación"]
```

| Paso | Qué detiene |
|---|---|
| Tipos y lint | Un estado sin color, ícono y texto; un campo que ya no existe en el contrato |
| Tests | Un monto redondeado, una transición inválida, una orden duplicada |
| Contrato | Se corre `npm run api:generate` y falla si aparece alguna diferencia |
| Seguridad | Secretos con Gitleaks; dependencias con `npm audit`, Dependabot y OWASP Dependency-Check |
| e2e y axe | Un flujo roto en el navegador o una barrera de accesibilidad |

- **`main` protegida:** nadie sube cambios directos. Se exige que todo pase y una aprobación.
- **Rapidez:** los pasos independientes corren a la vez y se guardan las dependencias. Meta: menos de 10 minutos.
- **Despliegue:** primero a una parte del tráfico. Si empeoran los SLI de [observabilidad](observabilidad.md), se
  vuelve a la versión anterior.

## 3. Harness Engineering

El *harness* es todo lo que rodea al agente: instrucciones, límites y verificaciones. La idea es no depender de que el
agente acierte, sino de que un error se note.

### Cómo se trabajó

```mermaid
flowchart LR
    s["Spec aprobado<br/>por una persona"] --> t["Tarea con TDD"]
    t --> v["task-verifier<br/>revisa sin editar"]
    v -->|FAIL| t
    v -->|PASS| h["Revisión y commit<br/>de una persona"]
    h --> l["Loop e2e:<br/>plan, tests y diagnóstico"]
    l -->|Defecto| t
    l -->|GREEN| ok([main])
```

- **Instrucciones persistentes:** [`CLAUDE.md`](../CLAUDE.md) tiene las reglas de negocio, API, Angular, diseño,
  accesibilidad y seguridad.
- **Papeles separados:** quien escribe el código no lo aprueba. `task-verifier` y `healer` revisan sin editar el código
  ni los tests, y solo `generate-tests` escribe en `e2e/`.
- **La persona decide:** aprueba el spec, los textos y las dependencias, y hace cada commit.

### Validación antes de integrar

| Verificación | Cómo |
|---|---|
| Compilación y tipos | `npm run typecheck` |
| Pruebas | `npm test` y `npm run test:e2e` |
| Lint y accesibilidad | `npm run lint`, y axe dentro de los tests |
| Que los tests prueben algo | `task-verifier` introduce fallos en una copia y comprueba que algún test los detecte |
| Seguridad | Tests de privacidad de los logs y de la CSP, y reglas en `CLAUDE.md` |
| Revisión humana | Natalia revisa cada tarea y prueba la aplicación |

### Cómo se protegen las reglas de negocio y el diseño

- **El spec manda.** Un agente no lo cambia para que coincida con el código.
- **Los tests fijan las reglas:** cada estado con su etiqueta, ícono y color, y los montos con 6, 7 y 18 decimales.
- **El compilador también:** el mapa de estados es un `Record`. Un estado nuevo sin representación no compila.
- **Los tipos se generan** desde el contrato y no se editan a mano.
- **Tokens protegidos:** la paleta original de Tailwind no existe en el proyecto, así que un color ajeno no se aplica.
- **Nunca se debilita un test** para que pase.

### Errores críticos

| Error | Qué lo previene o lo detecta |
|---|---|
| Monto mal formateado o redondeado | Unidades mínimas sin `number`, y tests con valores mayores que 2^53 |
| Estado mostrado de forma incorrecta | El estado viene del backend, y un test revisa cada representación |
| Doble envío | `Idempotency-Key` con restricción única en la base, y tests con peticiones simultáneas |
| Accesibilidad que empeora | axe en cada pantalla, y tests del foco y del teclado |
| XSS | Sanitización de Angular, `bypassSecurityTrust*` prohibido y CSP que bloquea scripts en línea |

### Desvíos del spec

**Trazabilidad:** criterio → tarea → test con el número del criterio → código. Cada `tasks.md` tiene la tabla que los
une.

**Si aparece una diferencia, el trabajo se detiene.** Se corrige el código, o una persona aprueba el cambio del spec.
Nunca se ajusta en silencio.

### Ejemplos reales

Están en la [bitácora](bitacora.md), que tiene una entrada por tarea:

- **Un error de concurrencia:** con 12 confirmaciones simultáneas se perdían 11. Lo mostró un test, y se corrigió el
  orden del bloqueo.
- **Un test que no probaba nada:** en el canal del detalle, un test pasaba aunque los avisos llegaran a otras órdenes.
  `task-verifier` rechazó la tarea.
- **Una fuga en los logs:** un test encontró que Tomcat escribía la ruta que no podía interpretar, donde puede ir el
  token.
- **Un agente que se adelantó:** empezó una tarea sin aprobación. Desde entonces, cada una espera un sí explícito.

### Límites

- Las reglas de `CLAUDE.md` guían al agente, pero no lo obligan. Lo que obliga son los tipos, los tests y la revisión.
- Un revisor automático también se equivoca. Por eso muestra evidencia y la decisión final es de una persona.
- Sin integración continua, correr las verificaciones depende de la disciplina de quien integra.
