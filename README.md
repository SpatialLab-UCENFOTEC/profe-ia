# Orbit XR

Asistente full-stack que genera experiencias WebXR completas con un modelo de lenguaje intercambiable, muestra el HTML en un iframe mientras se produce y permite conversar sobre cada versión, verla a pantalla completa y descargarla.

## Funciones

- Generación rápida de escenas A-Frame a partir de una descripción compacta: el servidor ensambla un HTML completo con controles de escritorio y XR, interfaz e interacciones comunes.
- Escena base genérica: interfaz, trivia de opción múltiple y un cubo de ejemplo. Todo pedido parte de ella (o del HTML que mande el cliente) y el modelo la adapta con un parche: cambia el cubo por los objetos del tema y arma la trivia. Se puede ver desde la pantalla de inicio antes de pedir el tema.
- Generación HTML libre con A-Frame, Three.js o ambos cuando la experiencia necesita lógica que no cubre el motor de escenas.
- Respuesta NDJSON incremental; el HTML libre se muestra mientras se genera y la escena compacta se ensambla al terminar su descripción.
- Documento HTML completo en un bloque plegable, seguido de una explicación Markdown.
- Preview lateral en escritorio y superpuesto en móvil, con recarga, expansión y descarga.
- Historial mantenido durante la sesión abierta; el HTML vigente se utiliza como base para cambios posteriores.
- Varios modelos de lenguaje conectados a la vez, detrás de una sola interfaz de adaptador (`server/src/llm/`). Se elige el modelo por petición o desde el selector de la barra superior. Incluye `claude-cli` (Claude mediante la CLI de Claude Code de la máquina) y `gemini` (API de Google AI Studio).
- API HTTP para otros clientes con tokens Bearer ([docs/api.md](docs/api.md)).
- Kit para integrar las experiencias en el avatar de otro agente: herramienta, cliente Node y módulo de navegador con reparación automática ([docs/integracion-agentes.md](docs/integracion-agentes.md), carpeta `integration/`).
- Límites de uso por token, por sesión y por hora, y cancelación de la generación si el cliente se desconecta.
- Acceso web protegido por contraseña con sesión segura en cookie `HttpOnly`.

## Requisitos

- Node.js 20.19 o superior.
- Al menos un modelo de lenguaje:
  - `claude-cli`: [Claude Code](https://code.claude.com) instalado y con sesión iniciada (`claude auth status`).
  - `gemini`: una API key de [Google AI Studio](https://aistudio.google.com/app/apikey).

## Configuración local

Copia `.env.example` como `.env` y configura `ACCESS_PASSWORD`, los modelos activos (`LLM_PROVIDERS` y las variables de cada adaptador) y, si otros clientes usarán la API, `API_TOKENS`. La contraseña se valida exclusivamente en el servidor y nunca se incluye en el bundle del cliente.

- Para probar sesiones XR inmersivas: navegador y dispositivo compatibles, además de HTTPS o `localhost`. El usuario debe iniciar XR mediante un gesto explícito.
- Conexión a Internet para las experiencias que carguen librerías, modelos o texturas desde CDN.

1. Instala las dependencias:

   ```bash
   npm install
   ```

2. Crea `.env` en la raíz, tomando `.env.example` como base:

   ```env
   LLM_PROVIDERS=claude-cli,gemini
   LLM_DEFAULT_PROVIDER=claude-cli
   CLAUDE_CLI_MODEL=haiku
   GEMINI_API_KEY=tu_api_key
   ACCESS_PASSWORD=una_contraseña_larga_y_segura
   API_TOKENS=mi-cliente:token_aleatorio_de_al_menos_32_caracteres
   PORT=3000
   ```

3. Inicia frontend y backend:

   ```bash
   npm run dev
   ```

   Abre `http://localhost:5173`. Vite redirige `/api` al backend en `http://localhost:3000`.

## Producción y comprobaciones

```bash
npm test
npm run build
npm start
```

El servidor de producción entrega la aplicación compilada en `http://localhost:3000`.

## Despliegue en Railway

> El adaptador `claude-cli` necesita la CLI de Claude autenticada en la máquina, así que no funciona en Railway. En producción activa solo adaptadores con clave de API, por ejemplo `LLM_PROVIDERS=gemini` (ver [Modelos de lenguaje](docs/api.md#modelos-de-lenguaje)).

El repositorio está preparado para desplegarse como **un único servicio**: Railway compila el cliente y el servidor, y Express sirve tanto la API como los archivos estáticos. La configuración en `railway.json` define Railpack, los comandos de build y arranque, el healthcheck y la política de reinicio.

### Desde GitHub

1. Sube el repositorio a GitHub y elige **New Project → Deploy from GitHub repo** en Railway.
2. Selecciona este repositorio. Mantén el directorio raíz del servicio en `/`; no crees servicios separados para `client` y `server`.
3. En **Variables**, agrega:

   ```env
   LLM_PROVIDERS=gemini
   GEMINI_API_KEY=tu_api_key_real
   ACCESS_PASSWORD=una_contraseña_larga_y_segura
   API_TOKENS=mi-cliente:token_aleatorio_de_al_menos_32_caracteres
   ```

   `API_TOKENS` es opcional. No definas `PORT`: Railway lo asigna automáticamente. Los límites de uso (`CHAT_REQUESTS_PER_*`) tienen valores por defecto razonables; ver [Límites de uso](docs/api.md#límites-de-uso).
4. En **Settings → Networking**, genera un dominio público. Railway volverá a desplegar automáticamente con cada push a la rama conectada.

### Desde la CLI

Con la [CLI de Railway](https://docs.railway.com/cli) instalada y autenticada, ejecuta desde la raíz:

```bash
railway init
railway variables set LLM_PROVIDERS=gemini GEMINI_API_KEY=tu_api_key_real ACCESS_PASSWORD=una_contraseña_larga_y_segura
railway up
railway domain
```

Comprueba el despliegue en `https://TU-DOMINIO/api/health`. Debe responder con `{ "ok": true, ... }`.

> Las sesiones se guardan en memoria. Se cierran al reiniciar o volver a desplegar el servicio; para este proyecto conviene mantener una sola réplica, salvo que se añada un almacén de sesiones compartido.

## API

- `GET /api/health`: estado y modelos de lenguaje activos.
- `GET /api/providers`: modelos activos con su nombre y el predeterminado (requiere autenticación).
- `GET /api/scenes` y `GET /api/scenes/:id`: escenas de partida (hoy, la escena base genérica con interfaz, trivia y un cubo) y su HTML (requieren autenticación). Un pedido sin `currentHtml` ya parte de esa escena.
- `POST /api/chat`: recibe `{ "messages": [...], "currentHtml": "...", "provider": "..." }` y transmite líneas NDJSON (`delta`, `status`, `final`, `done`, `error`), o devuelve un único JSON con `?stream=false`.

Otros clientes acceden con `Authorization: Bearer <token>`. La referencia completa, con ejemplos, está en [docs/api.md](docs/api.md). Para conectar Orbit XR a un agente con avatar (por ejemplo, el creador de profesores del AI Lab), sigue [docs/integracion-agentes.md](docs/integracion-agentes.md).

El frontend conserva únicamente resúmenes en el historial enviado al modelo y adjunta por separado la última versión HTML terminada. No se utiliza base de datos ni almacenamiento persistente del navegador.

## Motor de escenas

El modelo puede producir una escena JSON en `<webxr-scene>`. El servidor valida sus objetos y referencias, inserta el contenido en una plantilla A-Frame y entrega al cliente el mismo formato `<webxr-html>` que ya usa para la vista previa y la descarga. La plantilla incluye controles, interfaz, iluminación, suelo e interacciones de información, cambio de color, visibilidad y giro. La especificación queda dentro del HTML final para que una solicitud posterior pueda modificarla sin volver a enviar todo el documento al modelo.

Cuando la solicitud requiere mecánicas fuera de ese esquema, el modelo genera el HTML completo como antes. Si devuelve una escena compacta inválida, el servidor solicita una versión HTML libre antes de responder al cliente. La vista previa y su reparación automática se aplican a ambas rutas.
