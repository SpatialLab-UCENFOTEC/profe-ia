# Integrar Orbit XR en un agente con avatar

Esta guía es para equipos que ya tienen un agente de IA (por ejemplo, el creador de profesores del AI Lab, con su avatar, video y texto) y quieren que ese agente cree y modifique experiencias 3D/WebXR interactivas durante la conversación.

Orbit XR se usa como un servicio: el agente le pide una experiencia en lenguaje natural, recibe un documento HTML completo y lo muestra en la página del avatar. No hace falta copiar el código del generador ni el prompt.

## Qué incluye

| Pieza | Dónde corre | Para qué |
|---|---|---|
| API `POST /api/chat` | Servidor de Orbit XR (Railway) | Genera o modifica la experiencia. Referencia: [api.md](api.md). |
| `integration/orbit-xr-client.mjs` | Backend del agente (Node 20.3+) | Herramienta para el modelo del agente, cliente de la API y sesión con historial y HTML vigente. Sin dependencias. |
| `integration/orbit-xr-frame.js` | Navegador, página del avatar (HTTPS o localhost) | Monta la experiencia en un iframe aislado, avisa cuando está lista y detecta errores para repararlos. Sin dependencias. |

Los archivos se pueden copiar tal cual al proyecto del agente (`orbit-xr-frame.js` se sirve como módulo: `<script type="module">`).

## Arquitectura

```
Estudiante ── conversa ──> Agente del AI Lab (su modelo y sus herramientas)
                               │ llama a la herramienta crear_experiencia_webxr({ pedido })
                               v
                     Backend del agente + orbit-xr-client.mjs
                               │ POST /api/chat con token, historial y HTML vigente
                               v
                     Servidor Orbit XR ──> modelo de lenguaje (Gemini en Railway)
                               │ HTML completo + explicación
                               v
                     Página del avatar + orbit-xr-frame.js
                               │ iframe aislado; si falla, manda los errores
                               └──> session.repair(prompt) y se vuelve a montar
```

El token de API vive solo en el backend del agente. El navegador nunca habla directo con Orbit XR.

## 1. Pedir un token

Quien administra el servidor de Orbit XR genera un token y lo agrega a `API_TOKENS` con un nombre que identifique al AI Lab (ver [Crear un token](api.md#crear-un-token)):

```env
API_TOKENS=ai-lab:<token de 32 caracteres o más>
```

El AI Lab lo guarda como secreto de su backend (por ejemplo, `ORBIT_TOKEN`), nunca en código del navegador ni en el repositorio.

## 2. Registrar la herramienta en el agente

`WEBXR_TOOL` trae nombre, descripción y parámetros en JSON Schema. El modelo del agente solo decide **qué** pedir; el historial y el HTML anterior los guarda la sesión.

```js
import { WEBXR_TOOL, createOrbitClient, createExperienceSession } from "./orbit-xr-client.mjs";

const orbit = createOrbitClient({ baseUrl: process.env.ORBIT_URL, token: process.env.ORBIT_TOKEN });

// Una sesión por estudiante o por clase: es lo que permite decir "hazlo más grande".
const sessions = new Map();
const sessionFor = (id) => sessions.get(id) ?? sessions.set(id, createExperienceSession(orbit)).get(id);

// Formato de herramienta según el SDK del agente:
//   Claude:  { name: WEBXR_TOOL.name, description: WEBXR_TOOL.description, input_schema: WEBXR_TOOL.parameters }
//   OpenAI:  { type: "function", function: WEBXR_TOOL }
//   Gemini (@google/genai):  { functionDeclarations: [{ name: WEBXR_TOOL.name, description: WEBXR_TOOL.description, parametersJsonSchema: WEBXR_TOOL.parameters }] }

async function handleToolCall(studentId, { pedido }) {
  const session = sessionFor(studentId);
  const result = await session.request(pedido);
  // Al navegador: el HTML para montar. Al modelo: la explicación, para que el avatar la cuente.
  sendToBrowser(studentId, { type: "experiencia", html: result.html });
  return result.response;
}
```

`result` trae:

| Campo | Contenido |
|---|---|
| `html` | Documento HTML completo vigente, listo para montar o descargar. |
| `response` | Explicación en Markdown de lo que se hizo. Sirve como respuesta de la herramienta para el modelo del agente. |
| `changed` | `false` si el pedido fue solo una pregunta y la experiencia anterior sigue igual. |

Una generación nueva tarda entre 10 segundos y un par de minutos; un cambio sobre una experiencia existente suele tardar menos. Conviene que el avatar diga algo mientras tanto. Con `onProgress` se reciben los eventos del stream (`status`, `delta`, `preview`) para mostrar avance. El evento `preview` trae el HTML completo de 2 a 6 s antes de que termine la respuesta (medido con Gemini): si lo mandas a la página con `view.update(event.html)`, la experiencia aparece antes. El resultado final trae ese mismo HTML; si ya lo mostraste, no vuelvas a llamar `update` con él, porque `update` siempre recarga y la escena arrancaría de nuevo. `session.request` igual devuelve el resultado final, y una reparación pedida mientras tanto espera a que termine (la sesión atiende un pedido a la vez).

## 3. Mostrar la experiencia en la página del avatar

Llama a `prewarmEngine()` al abrir la clase, antes del primer pedido: descarga A-Frame en segundo plano y la primera experiencia arranca en décimas de segundo en vez de 2 a 5 s.

```html
<div id="escena" style="width: 100%; height: 70vh"></div>
<script type="module">
  import { mountExperience, prewarmEngine } from "./orbit-xr-frame.js";

  prewarmEngine();
  let view;
  socket.on("experiencia", ({ html }) => {
    const options = {
      html,
      onReady: () => socket.emit("experiencia-lista"),
      // Errores reales del navegador (JavaScript, scripts que no cargan, escena que no arranca).
      onErrors: ({ prompt }) => socket.emit("experiencia-error", { prompt }),
    };
    if (view) view.update(html);
    else view = mountExperience(document.getElementById("escena"), options);
  });
</script>
```

## 4. Reparación automática

El modelo a veces escribe JavaScript que falla en el navegador. `mountExperience` lo detecta y entrega un texto `<ERRORS>...</ERRORS>`; el backend lo manda de vuelta con `session.repair`, que usa el HTML vigente como base. `repair` solo acepta ese formato (hasta 7600 caracteres, empezando por un error numerado). Eso acota lo que entra por este camino, pero no lo vuelve confiable: el texto de los errores sale del navegador del estudiante y del HTML que escribió el modelo, así que trátalo como cualquier pedido del estudiante. Si llega una reparación después de un pedido nuevo, corrige la versión nueva; puedes descartarla si el HTML cambió desde que se informó el error.

```js
// Intentos por estudiante y por experiencia: se reinician solo con un pedido nuevo, no al reparar.
const repairs = new Map();

async function handleToolCall(studentId, { pedido }) {
  repairs.set(studentId, 0);
  // ... igual que en el paso 2
}

socket.on("experiencia-error", async ({ prompt }) => {
  const studentId = socket.data.studentId;   // del login del agente, no de lo que mande el navegador
  const attempts = repairs.get(studentId) ?? 0;
  if (attempts >= 2) return avatar.decir("No pude hacer funcionar esta experiencia. ¿Probamos con otra idea?");
  repairs.set(studentId, attempts + 1);
  const fixed = await sessionFor(studentId).repair(prompt);
  sendToBrowser(studentId, { type: "experiencia", html: fixed.html });
});
```

Limita los intentos (el frontend de Orbit XR usa 2): cada reparación es otra llamada al modelo y gasta el mismo cupo del token. No reinicies el contador cuando la experiencia queda lista: una escena que falla cada tantos segundos entraría en un ciclo reparar, lista, reparar.

Qué cuenta como error: excepciones de JavaScript, promesas rechazadas, scripts, hojas de estilo o modelos 3D que no cargan, y una experiencia que no avisa que arrancó en 12 segundos (`startupTimeoutMs`). Imágenes o audio que no cargan son solo advertencias (`onDiagnostic`).

## 5. La escena base

Toda experiencia parte de una escena base genérica: la interfaz (título e instrucciones), una trivia de opción múltiple y un cubo de ejemplo. Si el primer pedido llega sin escena, el servidor la usa como punto de partida y el modelo la adapta al tema: cambia el cubo por los objetos de la clase y escribe el título, las instrucciones y 3 preguntas de trivia. Si el pedido necesita algo que la escena no cubre (un juego, físicas, audio), el modelo la descarta y escribe la experiencia completa.

No hace falta hacer nada para usarla. Si quieres mostrarla al instante, antes de que el profesor diga el tema:

```js
const session = sessionFor(studentId);
await session.startFrom(await orbit.getScene("base"));
mountExperience(contenedor, session.html);               // se ve al instante, sin llamar al modelo
await session.request("Un sistema solar con los planetas interiores y una trivia de órbitas");
```

`startFrom` reemplaza lo que hubiera en la sesión y no gasta cupo del token. `listScenes()` devuelve las escenas de partida disponibles; hoy solo `base`.

La trivia se ve en pantalla (navegador, tableta o teléfono). Dentro de un visor XR la capa HTML no se muestra.

## 6. Guardar y restaurar una sesión

La sesión vive en memoria del backend del agente. Para sobrevivir a un reinicio o retomar una clase:

```js
await db.save(studentId, JSON.stringify(session));     // { history, html }
sessionFor(studentId).restore(JSON.parse(await db.load(studentId)));
```

El historial se recorta solo a los últimos 30 mensajes, que es lo que acepta la API. Los pedidos sobre una misma sesión se encolan: si llegan dos a la vez, el segundo parte del resultado del primero (y espera a que termine, hasta el `timeoutMs`).

## Seguridad

- **El HTML lo escribe un modelo.** `mountExperience` lo monta en un iframe con `sandbox` sin `allow-same-origin`: queda en un origen opaco y no puede leer cookies, almacenamiento ni el DOM de la página del avatar. No quites esa restricción ni muestres el HTML con `innerHTML`.
- **El token no sale del backend.** Si el agente es una página pública, cualquier token en el navegador queda expuesto.
- **Límites de uso.** El token del AI Lab tiene un tope de peticiones (120 cada 15 minutos por defecto) que comparten todos sus estudiantes, y el servidor un tope global por hora que comparten todos los clientes. Al superarlo, la API responde `429` y el cliente lanza `OrbitApiError` con `status` y `retryAfter` (segundos). Si el AI Lab necesita más, se ajustan las variables del servidor. Ver [Límites de uso](api.md#límites-de-uso).
- **Cancelar.** Si el estudiante abandona, pasa un `AbortSignal` (`session.request(pedido, { signal })`): el servidor corta la generación y deja de consumir el modelo.

## Errores

| Caso | Qué hace el cliente |
|---|---|
| Token inválido | `OrbitApiError` con `status` 401. |
| Límite de uso | `OrbitApiError` con `status` 429 y `retryAfter`. |
| Pedido vacío | `Error` antes de llamar a la API. Un pedido de más de 8000 caracteres se recorta. |
| Cuerpo rechazado por la API | `OrbitApiError` 400 con el motivo. |
| El modelo falla | `OrbitApiError` 502. El historial no cambia; se puede reintentar. |
| Tarda demasiado | `OrbitApiError` 504 a los 180 segundos (`timeoutMs` de `createOrbitClient`). |
| Cancelado con `signal` | El error de aborto del `AbortSignal` (`AbortError`). |
| `baseUrl` sin HTTPS | `Error` al crear el cliente, salvo `localhost`: el token viaja en cada pedido. |
| Experiencia de más de 250 000 caracteres | `OrbitApiError` 400 en cada pedido siguiente. Empieza una sesión nueva. |

## Lo que no cubre

- **Ver en un visor de realidad virtual.** La experiencia trae el botón de entrar en VR; dentro de un iframe el navegador del visor puede exigir abrirla a pantalla completa o en una pestaña propia. Para eso, guarda `session.html` y sírvelo como página aparte.
- **Avatar dentro de la escena 3D.** El kit muestra la experiencia junto al avatar, no lo mete dentro de ella.
- **Persistencia en el servidor de Orbit XR.** No guarda conversaciones; el estado es del agente.
- **Modelo en Railway.** En producción solo funciona el adaptador `gemini` (con su clave); `claude-cli` es para desarrollo local.

## Probarlo en local

```bash
npm install
cp .env.example .env          # completa ACCESS_PASSWORD, API_TOKENS y un modelo
npm run build && npm start    # http://localhost:3000
```

Luego, desde el backend del agente, `createOrbitClient({ baseUrl: "http://localhost:3000", token })`. Las pruebas del cliente contra el servidor están en `server/test/integrationClient.test.ts`.
