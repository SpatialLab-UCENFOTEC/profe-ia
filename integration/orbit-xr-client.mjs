// Cliente de Orbit XR para el backend de otro agente (Node 18+ o cualquier runtime con fetch).
// Sin dependencias. Guía completa: docs/integracion-agentes.md.
//
// Uso mínimo:
//   const client = createOrbitClient({ baseUrl: "https://TU-DOMINIO", token: process.env.ORBIT_TOKEN });
//   const session = createExperienceSession(client);
//   const { html, response } = await session.request("Crea un sistema solar con tres planetas");

/**
 * Definición de herramienta para el agente (formato JSON Schema). Sirve tal cual como
 * `parameters` de una función de OpenAI o Gemini y como `input_schema` de una herramienta
 * de Claude. El agente solo decide el pedido; el historial y el HTML vigente los guarda
 * `createExperienceSession`.
 */
export const WEBXR_TOOL = {
  name: "crear_experiencia_webxr",
  description:
    "Crea o modifica una experiencia interactiva 3D/WebXR (A-Frame o Three.js) que el estudiante ve en pantalla y puede abrir en un visor de realidad virtual. " +
    "Úsala cuando una explicación se entienda mejor viéndola o manipulándola: modelos 3D, simulaciones, visualizaciones, recorridos. " +
    "Cada llamada parte de la experiencia que el estudiante ya está viendo, así que para cambios basta con describir el cambio.",
  parameters: {
    type: "object",
    properties: {
      pedido: {
        type: "string",
        description:
          "Qué crear o qué cambiar, en lenguaje natural y con el detalle pedagógico necesario. Ej.: \"Crea un sistema solar con los 8 planetas a escala relativa; al tocar un planeta muestra su nombre y un dato curioso\" o \"Haz Marte más rojo y agrega sus dos lunas\".",
      },
    },
    required: ["pedido"],
  },
};

const MAX_MESSAGES = 30;
const MAX_MESSAGE_LENGTH = 8_000;

export class OrbitApiError extends Error {
  /** @param {string} message @param {number} status @param {number | undefined} retryAfter */
  constructor(message, status, retryAfter) {
    super(message);
    this.name = "OrbitApiError";
    this.status = status;
    /** Segundos de espera sugeridos por el servidor en un 429. */
    this.retryAfter = retryAfter;
  }
}

function block(text, tag) {
  return text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i"))?.[1].trim();
}

/**
 * @param {{ baseUrl: string, token: string, provider?: string, timeoutMs?: number, fetch?: typeof fetch }} options
 */
export function createOrbitClient({ baseUrl, token, provider, timeoutMs = 180_000, fetch: fetchImpl = globalThis.fetch }) {
  if (!baseUrl) throw new Error("Falta baseUrl.");
  if (!token) throw new Error("Falta el token de API (API_TOKENS del servidor).");
  const root = baseUrl.replace(/\/+$/, "");

  /**
   * Llama a POST /api/chat en modo streaming (los bytes fluyen durante toda la generación,
   * así ningún proxy intermedio corta por inactividad) y devuelve el resultado final.
   * @param {{ messages: {role: "user"|"assistant", content: string}[], currentHtml?: string, signal?: AbortSignal, onProgress?: (event: object) => void }} request
   * @returns {Promise<{ html: string | null, response: string, raw: string, provider: string }>}
   */
  async function generate({ messages, currentHtml, signal, onProgress }) {
    const timeout = AbortSignal.timeout(timeoutMs);
    const res = await fetchImpl(`${root}/api/chat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages, currentHtml: currentHtml || undefined, provider }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const retryAfter = Number(res.headers.get("retry-after")) || undefined;
      throw new OrbitApiError(data.error || `Orbit XR respondió ${res.status}.`, res.status, retryAfter);
    }

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let final;
    let usedProvider = provider ?? "";
    const handle = (line) => {
      if (!line.trim()) return;
      const event = JSON.parse(line);
      onProgress?.(event);
      if (event.type === "final") { final = event.text; usedProvider = event.provider ?? usedProvider; }
      if (event.type === "error") throw new OrbitApiError(event.message, 502);
    };
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(handle);
    }
    handle(buffer);
    if (final === undefined) throw new OrbitApiError("El stream terminó sin respuesta final.", 502);
    return {
      html: block(final, "webxr-html") ?? null,
      response: block(final, "assistant-response") ?? "",
      raw: final,
      provider: usedProvider,
    };
  }

  return { generate };
}

/**
 * Una conversación con una experiencia vigente (por ejemplo, una por estudiante o por clase).
 * Guarda el historial resumido y el último HTML, que es lo que la API necesita para
 * modificar la experiencia en vez de rehacerla.
 * @param {ReturnType<typeof createOrbitClient>} client
 */
export function createExperienceSession(client) {
  /** @type {{role: "user"|"assistant", content: string}[]} */
  let history = [];
  let html = null;

  async function send(content, options = {}) {
    const text = content.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!text) throw new Error("El pedido está vacío.");
    // La API acepta hasta 30 mensajes y el último debe ser del usuario.
    let messages = [...history, { role: "user", content: text }].slice(-MAX_MESSAGES);
    if (messages[0]?.role === "assistant") messages = messages.slice(1);
    const result = await client.generate({ messages, currentHtml: html ?? undefined, ...options });
    history = [...messages, { role: "assistant", content: (result.response || "Listo.").slice(0, MAX_MESSAGE_LENGTH) }];
    // html es null cuando la pregunta fue conversacional: la experiencia anterior sigue vigente.
    if (result.html) html = result.html;
    return { ...result, html, changed: Boolean(result.html) };
  }

  return {
    /** Pedido del agente o del estudiante: crea o modifica la experiencia. */
    request: (pedido, options) => send(pedido, options),
    /**
     * Reparación automática: `errorsPrompt` es el texto `<ERRORS>...</ERRORS>` que entrega
     * `mountExperience` (orbit-xr-frame.js) cuando la experiencia falla en el navegador.
     */
    repair: (errorsPrompt, options) => send(errorsPrompt, options),
    /** Último HTML completo, listo para `mountExperience` o para descargar. */
    get html() { return html; },
    get history() { return [...history]; },
    /** Restaura una sesión guardada (por ejemplo, desde la base de datos del agente). */
    restore(state) { history = [...(state.history ?? [])]; html = state.html ?? null; },
    toJSON() { return { history, html }; },
  };
}
