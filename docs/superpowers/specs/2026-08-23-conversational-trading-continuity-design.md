# Continuidad conversacional para trading en KAI

**Fecha:** 2026-08-23

**Estado:** Aprobado para implementación
**Alcance:** Chat manual del dashboard y onboarding de Binance Spot Testnet

## Problema

El dashboard presenta una lista visual de mensajes, pero el chat manual no envía el historial al modelo. Cada entrada crea una tarea nueva y `runAgentTask` inicia con un único mensaje: el título de esa tarea. Por eso respuestas cortas como `ETHUSDT`, `its okay`, `i confirm it`, `Binance testnet` o `start` pierden aquello a lo que respondían.

Hay tres problemas adicionales:

1. El onboarding se considera completo únicamente cuando `trading_notes` tiene contenido. Guardar stop-loss y take-profit sin notas hace que KAI vuelva a preguntar.
2. Las tools reciben actualmente un número sin unidad (`10` significa `10%`), mientras que una expresión natural como `0.10 en loss` puede significar una fracción equivalente a `10%`. Si el modelo envía `0.10`, el servidor ya no puede distinguir `10%` de `0.10%`.
3. El cliente muestra errores de transporte casi literalmente, por ejemplo `Request was aborted`, y no distingue una conexión interrumpida de una operación confirmadamente fallida.

## Objetivos

- Mantener el contexto del chat manual entre mensajes, recargas y reinicios del proceso.
- Interpretar confirmaciones breves según la última propuesta pendiente.
- Preguntar una sola vez y únicamente por datos necesarios.
- Guardar y reutilizar correctamente SL/TP sin depender de notas opcionales.
- Aceptar compras expresadas como importe de cotización (`25 USDT de BTC`) o como cantidad del activo base (`0.05 BTC`) sin confundir sus unidades.
- Mantener el idioma dominante de la conversación y respuestas concisas.
- Manejar abortos sin perder el último contexto confirmado ni repetir automáticamente una orden financiera.
- Conservar las políticas y herramientas server-side existentes.

## No objetivos

- Crear un motor general de workflows o una máquina de estados para cualquier conversación.
- Cambiar la política de Binance Testnet, sus símbolos permitidos o límites.
- Habilitar Binance Mainnet, futuros, margen, retiros o fondos reales.
- Hacer que una confirmación escrita sustituya una aprobación financiera formal del dashboard.
- Cambiar el modo autónomo más allá de compartir reglas conversacionales seguras.

## Alternativas consideradas

### 1. Cambiar únicamente el system prompt

Es el cambio más pequeño, pero no funciona porque el modelo sigue recibiendo solamente el último mensaje. No puede saber qué significa `i confirm it` sin la propuesta anterior.

### 2. Reutilizar la memoria en proceso del modo autónomo

Conservaría mensajes exactos mientras la instancia siga viva, pero expira, se pierde al reiniciar y actualmente un abort marca toda la sesión como detenida. Es útil para rondas autónomas, pero no debe ser la fuente durable del chat manual.

### 3. Reconstruir el chat manual desde las tareas persistidas

Esta es la opción elegida. `tasks` ya contiene el mensaje del usuario (`title`), la respuesta final (`result`), el estado y el orden temporal. El servidor reconstruirá una ventana breve de intercambios manuales y la entregará como `priorMessages` antes del nuevo mensaje. No se confiará en historial enviado por el navegador y no se duplicará el almacenamiento de conversaciones.

## Diseño seleccionado

### Origen de las tareas

Se añadirá a `tasks` un campo `origin` con tres valores:

- `MANUAL_CHAT`: mensajes escritos en el chat normal del dashboard.
- `AUTONOMOUS`: rondas creadas por modo autónomo.
- `API`: tareas creadas por la API interna u otros orígenes.

El valor por defecto será `API`, por lo que las tareas existentes conservarán un significado seguro. La ruta de streaming persistirá `MANUAL_CHAT` cuando procese un envío normal y `AUTONOMOUS` cuando procese una ronda con `sessionId`. Esta clasificación organiza contexto; no concede permisos ni se usará como frontera de seguridad. Aunque un cliente autenticado manipule la forma de su propio request, no podrá leer otro agente ni obtener nuevas capacidades.

La consulta de contexto solo leerá tareas `MANUAL_CHAT` pertenecientes al agente ya validado para la wallet autenticada. Esto evita mezclar prompts autónomos o tareas internas con la conversación humana.

### Construcción del historial

Un helper puro convertirá las tareas recientes a mensajes del modelo:

```text
task.title  -> user
task.result -> assistant
```

Reglas:

- Orden cronológico, del más antiguo al más reciente.
- Solo tareas anteriores a la tarea actual.
- Constantes exactas: máximo seis intercambios, 6.000 caracteres totales y 1.200 caracteres de respuesta por intercambio.
- Una respuesta recortada termina con `\n[Respuesta anterior truncada]`.
- `COMPLETED` aporta su respuesta final; `STOPPED` y `FAILED` aportan el marcador fijo `La solicitud anterior no terminó con un resultado confirmado. Verifica el estado antes de repetir una acción financiera.`
- `PENDING` y `RUNNING` se excluyen.
- Los intercambios se recorren desde el más reciente hacia atrás hasta alcanzar el primer límite; después se invierten para entregarlos cronológicamente.
- No se persiste ni se solicita chain-of-thought. El historial contiene únicamente texto visible para el usuario.

La ruta de streaming obtendrá este historial después de crear la tarea y antes de ejecutar `runAgentTask`. `runAgentTask` seguirá añadiendo el título actual al final mediante su mecanismo `priorMessages` existente.

El modo autónomo conservará su memoria exacta actual, incluidos tool calls y resultados, porque sus rondas forman una sesión distinta.

Cada sesión autónoma quedará vinculada a la dupla `{ agentId, sessionId }`. Todas las operaciones de registro, lectura, guardado, limpieza y detención exigirán ambos valores; conocer un `sessionId` no permitirá reutilizar memoria de otro agente autenticado.

### Estado de preferencias

`trading_notes` dejará de actuar como bandera de onboarding. Se añadirá `preferred_trading_symbols text[]` a `agents`, restringido a los símbolos Testnet permitidos. Se considerará completo el perfil cuando estén presentes `default_stop_loss_pct`, `default_take_profit_pct` y al menos un símbolo preferido.

- Si existen SL, TP y símbolos, KAI los reutiliza sin volver a preguntar.
- Si falta algún elemento al configurar preferencias, pregunta únicamente por ese elemento.
- Las notas siguen siendo opcionales y solo se guardan si el usuario aporta una preferencia adicional.
- El schema de `save_trading_preferences` recibirá `symbols` como campo estructurado; el handler lo validará y lo persistirá, sin depender de texto libre.
- El símbolo de una orden manual se toma primero de la instrucción actual. Un símbolo explícito nuevo prevalece sobre los preferidos.
- El usuario puede cambiar los defaults explícitamente en cualquier momento.

Los símbolos preferidos sirven para completar onboarding y acciones autónomas; nunca funcionan como allowlist adicional ni bloquean una orden manual permitida.

### Semántica porcentual

Las tools de preferencias y watches sustituirán cada número ambiguo por un objeto con unidad:

```ts
type TradingThresholdInput = {
  value: number;
  unit: "PERCENT" | "RATIO";
};
```

- `{ value: 10, unit: "PERCENT" }` representa `10%`.
- `{ value: 0.10, unit: "RATIO" }` representa `10%`.
- `{ value: 0.10, unit: "PERCENT" }` representa `0.10%`.

Un normalizador server-side validará la combinación y devolverá puntos porcentuales canónicos antes de persistir o crear un watch. Para stop-loss, el resultado normalizado debe cumplir `0 < pct <= 100`; para take-profit debe ser positivo. `RATIO` multiplica por 100 y `PERCENT` conserva el valor. Un `1` sin unidad textual es ambiguo y KAI deberá preguntarlo una sola vez antes de llamar la tool. La coma decimal (`0,10`) se normaliza en lenguaje natural a `0.10` antes de formar el JSON.

Las instrucciones del modelo y descripciones de schema harán explícita la normalización de lenguaje natural:

- `0.10 en loss` o `loss 0.10`, sin signo `%`, se interpreta como fracción y se presenta como `10%` antes de guardarse.
- `0.15 en profit`, sin signo `%`, se interpreta como `15%`.
- `0.10%` con signo porcentual permanece `0.10%`.
- La tool debe recibir `{ value: 0.10, unit: "RATIO" }` y `{ value: 0.15, unit: "RATIO" }`, o sus equivalentes canónicos `{ value: 10, unit: "PERCENT" }` y `{ value: 15, unit: "PERCENT" }`.
- KAI siempre refleja los valores normalizados en el mensaje de confirmación.

Este comportamiento se limita al contexto de SL/TP para no reinterpretar cantidades en USDT. En `buy_crypto_testnet`, `amountUSDT: 0.10` sigue significando exactamente `0.10 USDT`.

### Unidades de compra

`buy_crypto_testnet` aceptará exactamente una de estas dos formas estructuradas:

```ts
type TestnetBuyAmount =
  | { amountUSDT: number; quantity?: never }
  | { amountUSDT?: never; quantity: number };
```

- `Compra 25 USDT de BTC` produce `{ symbol: "BTCUSDT", amountUSDT: 25 }` y Binance recibe `quoteOrderQty`.
- `Compra 0.05 BTC` produce `{ symbol: "BTCUSDT", quantity: 0.05 }` y Binance recibe `quantity`.
- El handler exige que haya exactamente un campo positivo; rechaza tanto cero campos como ambos campos juntos.
- La cantidad base se normaliza contra `LOT_SIZE` y su importe estimado en USDT se calcula con el precio actual antes de consultar la política. La política y el límite máximo siguen evaluándose en USDT.
- Un importe base que exceda el máximo permitido se rechaza con una explicación concreta; nunca se convierte silenciosamente en USDT ni se simula como ejecutado.
- Los eventos de trading guardan `amountMode` (`QUOTE_USDT` o `BASE_QUANTITY`), el valor solicitado y el importe USDT usado para la decisión de política.

El cliente Binance usará un input discriminado equivalente:

```ts
type MarketBuyInput =
  | { quoteAmountUSDT: string; baseQuantity?: never; clientOrderId: string }
  | { quoteAmountUSDT?: never; baseQuantity: string; clientOrderId: string };
```

Así, la capa que firma la petición nunca puede enviar simultáneamente `quoteOrderQty` y `quantity`.

### Reglas conversacionales

El system prompt incorporará reglas breves y comprobables:

1. Una confirmación corta (`sí`, `ok`, `okay`, `its okay`, `confirmo`, `i confirm it`) confirma la propuesta más reciente si existe una. Esta interpretación sigue siendo una decisión del modelo, pero ahora recibe el intercambio anterior de forma durable y un contrato explícito; las pruebas deterministas cubrirán el historial y el prompt, y el transcript completo será un eval de aceptación.
2. Con una intención pendiente, KAI continúa esa intención; no vuelve a presentarse, no pregunta qué desea hacer y no enumera capacidades.
3. KAI responde en el idioma dominante del historial. Una confirmación corta en otro idioma no cambia por sí sola el idioma de la conversación.
4. KAI pregunta únicamente por campos obligatorios ausentes y agrupa la pregunta en un mensaje compacto.
5. No muestra nombres internos como `save_trading_preferences` o `buy_crypto_testnet` en texto dirigido al usuario.
6. Si una compra manual ya contiene símbolo, importe o cantidad base, y defaults guardados o valores explícitos, KAI ejecuta la orden Testnet y configura el watch sin repetir onboarding.
7. Una instrucción de compra explícita ya representa intención de ejecución; no requiere una segunda confirmación conversacional cuando todos los parámetros están presentes. Las aprobaciones formales de pagos reales permanecen separadas.
8. Cada tarea puede enviar como máximo una orden Binance. Una petición con varias operaciones se divide en tareas separadas y KAI lo comunica de forma breve.

### Flujo esperado

```text
Usuario: 0.10 en loss y 0.15 en profit
KAI: Usaré stop-loss de 10% y take-profit de 15%. ¿En qué par deseas operar?

Usuario: ETHUSDT
KAI: Usaré ETHUSDT y guardaré SL 10% / TP 15% como tus defaults. ¿Confirmas?

Usuario: its okay
KAI: Preferencias guardadas: SL 10%, TP 15%.

Usuario: Compra 25 USDT de BTC en Binance Testnet
KAI: Ejecuta una compra BTCUSDT por 25 USDT y, tras el fill, crea el watch con SL 10% y TP 15%.
```

También se admite la forma en activo base:

```text
Usuario: Compra 0.05 BTC en Binance Testnet usando esos valores
KAI: Calcula el valor estimado en USDT, valida política y filtros de Binance, y ejecuta exactamente 0.05 BTC si está permitido. Si supera el límite, explica el rechazo sin repetir el onboarding.
```

La respuesta final de compra mostrará ambiente Testnet, símbolo, importe, estado de la orden y los límites aplicados. No mostrará una tabla de herramientas.

### Abortos y errores

El abort de una solicitud y el cierre de una conversación serán conceptos separados.

- En chat manual, una interrupción cancela solo la ejecución actual; el historial de tareas completadas permanece disponible.
- En modo autónomo, el botón `Detener` conserva la semántica actual de terminar la sesión autónoma.
- `TaskStatus` y el constraint de `tasks.status` incorporarán `STOPPED`.
- `AgentTaskStoppedError` producirá `AgentLoopOutcome: STOPPED`, persistirá `tasks.status = STOPPED`, registrará `task_stopped` y devolverá `agents.status` a `IDLE`. No pasará por la rama `FAILED/ERROR`.
- La UI renderizará `STOPPED` como estado neutral `Solicitud detenida`, no como error destructivo ni como tarea todavía activa.
- El cliente mapeará `AbortError` y mensajes equivalentes a: `La conexión se interrumpió. Estoy verificando el estado de la tarea; no la repetiré automáticamente.`
- Si el stream termina sin un evento terminal `done`, el cliente marcará el intercambio como `verificando estado` en vez de dejarlo indefinidamente en `Pensando…`.
- `isAbortLikeError` reconocerá `DOMException/Error` con nombre `AbortError` y mensajes que contengan `aborted`, `abort`, `canceled` o `cancelled`, sin distinguir mayúsculas.
- Después del error, el cliente iniciará una reconciliación acotada de hasta diez segundos y luego refrescará el estado persistido.
- Ninguna orden financiera se reintentará automáticamente.

### Orden protegida e idempotencia

Cada tarea puede generar una sola orden Binance. El handler comprobará los eventos persistidos antes de aceptar un segundo intento y devolverá la orden existente o un resultado de reconciliación; nunca enviará una segunda orden desde la misma tarea.

La orden usará un `newClientOrderId` determinista derivado del `taskId` y del lado (`BUY`/`SELL`): `kai_<side>_<24 caracteres hex del taskId>`. Tendrá como máximo 33 caracteres, dentro del límite de Binance. Antes del envío, `trade_requested` persistirá símbolo, lado, modo de cantidad, valor solicitado, valor estimado en USDT, client order id y los SL/TP normalizados solicitados.

`buy_crypto_testnet` recibirá una unión exclusiva de `amountUSDT` o `quantity` y, opcionalmente, los thresholds estructurados de protección. Cuando la orden quede `FILLED`, el mismo handler creará inmediatamente el position watch; no dependerá de que el modelo haga una segunda tool call. `position_watches` tendrá una restricción única por `{ agent_id, source_order_id }`, y la creación se volverá idempotente. `set_stop_loss_take_profit` permanecerá disponible para configurar o cambiar protección sobre una orden existente.

### Reconciliación de órdenes Testnet

Se añadirá una ruta autenticada de reconciliación por `taskId`:

1. Verifica que la tarea pertenezca al agente de la wallet autenticada.
2. Lee el último evento `trade_requested` de esa tarea.
3. Consulta Binance Testnet por `origClientOrderId`.
4. Si Binance encuentra una compra filled con protección solicitada, consulta el watch por `source_order_id` y lo crea idempotentemente si falta usando los thresholds guardados en `trade_requested`.
5. Devuelve uno de cinco estados exactos:
   - `EXECUTED`: Binance encontró una orden que no requería watch; incluye order id, símbolo y estado.
   - `EXECUTED_WITH_WATCH`: la compra existe y su watch existe o fue reparado.
   - `EXECUTED_WITHOUT_WATCH`: la compra existe, requería protección y el watch no pudo verificarse ni repararse; incluye una advertencia explícita y mantiene bloqueado el reenvío de la compra.
   - `NOT_EXECUTED`: Binance confirma que ese client order id no existe.
   - `UNKNOWN`: Binance no pudo responder de forma concluyente dentro del límite.

El formulario permanece bloqueado mientras se reconcilia. Con cualquier estado `EXECUTED*`, muestra el resultado y no ofrece reenvío. `EXECUTED_WITHOUT_WATCH` dirige al usuario a reparar la protección, no a repetir la compra. Con `NOT_EXECUTED`, vuelve a habilitar el formulario. Con `UNKNOWN`, muestra una advertencia y exige una nueva instrucción explícita; nunca repite la orden por sí mismo.

El handler también tratará como idempotente un segundo intento dentro de la misma tarea: si Binance reporta un client order id duplicado, consultará y devolverá la orden existente en lugar de crear otra.

### Seguridad y límites

- El historial se obtiene exclusivamente en el servidor después de verificar que el agente pertenece a la wallet autenticada.
- El navegador no envía roles, respuestas anteriores ni tool results.
- El límite de turnos y caracteres evita crecimiento sin control y protege el límite de contexto del proveedor.
- Los tool handlers y políticas server-side continúan siendo la autoridad; el historial y el prompt no pueden saltarse allowlists ni límites.
- Una confirmación conversacional nunca aprueba una transferencia real que esté en `AWAITING_APPROVAL`.

## Archivos previstos

- `supabase/migrations/20260823050000_conversational_trading_continuity.sql`: origen/estado de tareas, símbolos preferidos e idempotencia de watches.
- `supabase/schema.sql`: reflejar el schema base actualizado.
- `lib/types.ts`: origen, `STOPPED` y símbolos preferidos.
- `lib/conversation-history.ts`: consulta/mapeo acotado del historial manual.
- `app/api/agent/task/stream/route.ts`: asignar origen y cargar contexto manual.
- `app/api/agent/task/route.ts`: marcar tareas internas como `API` explícitamente.
- `app/api/agent/task/reconcile/route.ts`: reconciliar una posible orden Testnet tras un corte.
- `app/api/agent/task/stop/route.ts` y `lib/autonomous-sessions.ts`: vincular sesiones autónomas al agente y persistir `STOPPED`.
- `lib/system-prompt.ts`: defaults, confirmaciones, idioma, preguntas mínimas y porcentajes.
- `lib/agent-tools.ts`: aclarar unidades y comportamiento de preferencias.
- `lib/trading-thresholds.ts`: validar y normalizar `PERCENT`/`RATIO`.
- `lib/agent-tools-handlers.ts` y `lib/dashboard-data.ts`: símbolos estructurados y thresholds normalizados.
- `lib/binance/client.ts`, `lib/binance/reconciliation.ts` y `lib/binance/position-watches.ts`: client order id, inspección post-abort y watch idempotente.
- `lib/agent.ts`: clasificación uniforme de abortos y estado `STOPPED`.
- `components/dashboard/agent-chat.tsx`: mensaje de interrupción y refresco seguro.
- `package.json` y pruebas nuevas o ampliadas bajo `tests/`.

## Estrategia de pruebas

La implementación comenzará con pruebas fallidas para:

1. Convertir tareas manuales completadas a mensajes en orden correcto.
2. Excluir tareas autónomas/API y limitar turnos/caracteres.
3. Conservar la propuesta anterior para una confirmación breve.
4. Considerar completo el perfil con símbolos + SL/TP aunque `trading_notes` sea `null`.
5. Normalizar `{ value: 0.10, unit: "RATIO" }` a `10` y conservar `{ value: 0.10, unit: "PERCENT" }` como `0.10`.
6. Mantener idioma dominante y evitar saludos/listas de tools durante una intención pendiente.
7. Mapear un abort a un mensaje humano sin reintento automático.
8. Reconciliar un stream cerrado sin `done` y eliminar el estado infinito `Pensando…`.
9. Persistir y renderizar la cancelación como `STOPPED`, con agente `IDLE`.
10. Rechazar una segunda orden Binance dentro de la misma tarea y reutilizar su client order id al reconciliar.
11. Resolver `EXECUTED`, `EXECUTED_WITH_WATCH`, `EXECUTED_WITHOUT_WATCH`, `NOT_EXECUTED` y `UNKNOWN`.
12. Reparar idempotentemente un watch faltante después de una compra filled.
13. Impedir que un `sessionId` autónomo mezcle historial entre agentes.
14. Enviar `quoteOrderQty` para `amountUSDT`, enviar `quantity` para cantidad base y rechazar inputs ausentes o dobles.
15. Convertir cantidad base a valor estimado en USDT antes de validar la política y rechazarla si excede el límite.
16. Preservar las pruebas existentes de política, Binance, approvals, streaming y x402.

El transcript proporcionado por el usuario se conservará como caso de aceptación. No se ejecutarán frontend ni backend durante la implementación; la verificación será mediante tests, ESLint, TypeScript y revisión estática.

## Criterios de aceptación

- `ETHUSDT` conserva los valores SL/TP del turno anterior.
- `its okay` o `i confirm it` confirma la propuesta anterior en lugar de reiniciar el chat.
- Guardar símbolos + SL/TP sin notas evita que KAI vuelva a ejecutar el onboarding.
- Una compra posterior de `25 USDT de BTC` usa `BTCUSDT` y los defaults guardados sin repetir preguntas.
- Una compra de `0.05 BTC` se trata como cantidad base, se valida por su valor USDT estimado y se ejecuta o rechaza por política sin volver a preguntar por datos ya conocidos.
- El usuario ve `10% / 15%`, y el servidor persiste los valores canónicos `10 / 15` después de normalizar la unidad estructurada.
- Las respuestas permanecen concisas y en español dominante.
- Un abort no muestra el texto crudo, no elimina el contexto completado y reconcilia tanto la orden como su watch antes de habilitar otra interacción.
- Ninguna política financiera o de Binance Testnet se debilita.
