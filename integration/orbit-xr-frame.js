// Monta una experiencia de Orbit XR en la página del avatar y vigila que arranque bien.
// Módulo ES de navegador, sin dependencias. Guía: docs/integracion-agentes.md.
//
//   import { mountExperience } from "./orbit-xr-frame.js";
//   const view = mountExperience(document.querySelector("#escena"), {
//     html,                                   // session.html del cliente Node
//     onReady: () => avatar.decir("Listo, ya puedes explorarla."),
//     onErrors: ({ prompt }) => backend.reparar(prompt),   // -> session.repair(prompt)
//   });
//   view.update(nuevoHtml); view.destroy();
//   prewarmEngine();   // al abrir la clase: la primera escena arranca sin esperar la descarga
//
// Seguridad: el HTML lo escribe un modelo de lenguaje. Corre en un iframe con `sandbox`
// sin `allow-same-origin`, así queda en un origen opaco y no puede leer cookies, storage ni
// el DOM de la página que lo contiene. No quites esa restricción.

const NAMESPACE = "profeia-preview";
const RUN_ID_PLACEHOLDER = "__PROFEIA_PREVIEW_RUN_ID__";
const IGNORED_RUNTIME = [/ResizeObserver loop/i, /AbortError/i, /The operation was aborted/i];
const SANDBOX = "allow-scripts allow-forms allow-pointer-lock allow-downloads";
const PERMISSIONS = "xr-spatial-tracking; fullscreen; accelerometer; gyroscope";
// Misma versión que la plantilla del servidor y que el prompt pide en HTML libre.
const AFRAME_URL = "https://aframe.io/releases/1.8.0/aframe.min.js";

/**
 * Descarga A-Frame en segundo plano (por ejemplo, al abrir la clase o mientras el agente
 * habla) para que la primera experiencia arranque en décimas de segundo en vez de 2 a 5 s.
 * Usa un iframe oculto con el mismo sandbox que mountExperience, así cae en la misma caché.
 * Solo descarga una vez por página; no hace nada fuera del navegador ni antes de que exista <body>.
 * Medido en Chromium; en Safari y Firefox la caché de un iframe sandbox puede no compartirse.
 */
let prewarmed = false;
export function prewarmEngine() {
  if (prewarmed || typeof document === "undefined" || !document.body) return;
  prewarmed = true;
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", SANDBOX);
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.display = "none";
  frame.srcdoc = `<script src="${AFRAME_URL}"></script>`;
  frame.addEventListener("load", () => frame.remove(), { once: true });
  document.body.appendChild(frame);
}

function text(details, key) {
  const value = details?.[key];
  return typeof value === "string" ? value : "";
}

/** Misma clasificación que usa el frontend de Orbit XR (client/src/previewDiagnostics.ts). */
export function classifyDiagnostic(type, details = {}) {
  const message = text(details, "message") || "Error sin mensaje";
  const tag = text(details, "tag").toUpperCase();
  const url = text(details, "url");
  const rel = text(details, "rel").toLowerCase();
  let severity = "fatal";
  let summary = message;
  if (type === "experience-ready") {
    severity = "ready";
    summary = "La experiencia inició correctamente.";
  } else if (type === "startup-timeout") {
    summary = "La experiencia no informó que estuviera lista dentro del tiempo esperado.";
  } else if (type === "resource-error") {
    const fatal = tag === "SCRIPT" || tag === "A-ASSET-ITEM" || (tag === "LINK" && (rel === "stylesheet" || rel === "modulepreload"));
    severity = fatal ? "fatal" : "warning";
    summary = `No se pudo cargar ${tag || "un recurso"}${url ? `: ${url}` : "."}`;
  } else if (IGNORED_RUNTIME.some((pattern) => pattern.test(message))) {
    severity = "ignored";
  }
  const location = [text(details, "filename"), details.line].filter(Boolean).join(":");
  return { type, details, severity, summary, signature: [type, message, tag, url, location].join("|") };
}

/** Texto que se manda de vuelta a la API para que el modelo corrija la experiencia. */
export function errorsPrompt(diagnostics) {
  const lines = diagnostics
    .filter((item) => item.severity === "fatal")
    .map((item, index) => {
      const stack = text(item.details, "stack").slice(0, 1_500);
      return `${index + 1}. ${item.type}: ${item.summary}${stack ? `\n${stack}` : ""}`;
    });
  return `<ERRORS>\n${lines.join("\n\n").slice(0, 7_500)}\n</ERRORS>`;
}

/**
 * @param {HTMLElement} container
 * @param {{
 *   html: string,
 *   onReady?: () => void,
 *   onErrors?: (result: { prompt: string, diagnostics: object[] }) => void,
 *   onDiagnostic?: (diagnostic: object) => void,
 *   startupTimeoutMs?: number,
 *   settleMs?: number,
 * }} options
 */
export function mountExperience(container, { html, onReady, onErrors, onDiagnostic, startupTimeoutMs = 12_000, settleMs = 900 }) {
  let iframe;
  let runId;
  let seen;
  let fatal;
  let timers = [];
  let reported;

  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  const report = () => {
    if (reported || fatal.length === 0) return;
    reported = true;
    clearTimers();
    onErrors?.({ prompt: errorsPrompt(fatal), diagnostics: [...fatal] });
  };

  const handle = (type, details) => {
    const diagnostic = classifyDiagnostic(type, details);
    if (diagnostic.severity === "ignored" || seen.has(diagnostic.signature)) return;
    seen.add(diagnostic.signature);
    onDiagnostic?.(diagnostic);
    if (diagnostic.severity === "ready") {
      clearTimers();
      // Espera un momento: algunos errores llegan justo después de que la escena carga.
      const currentRun = runId;
      timers.push(setTimeout(() => {
        if (currentRun !== runId || reported) return;
        if (fatal.length > 0) report();
        else onReady?.();
      }, settleMs));
      return;
    }
    if (diagnostic.severity !== "fatal") return;
    fatal.push(diagnostic);
    // Agrupa los errores que llegan casi juntos en un solo pedido de reparación.
    clearTimers();
    timers.push(setTimeout(report, 700));
  };

  const onMessage = (event) => {
    if (!iframe || event.source !== iframe.contentWindow) return;
    const data = event.data;
    if (!data || data.namespace !== NAMESPACE || data.runId !== runId) return;
    if (typeof data.type !== "string" || !data.details || typeof data.details !== "object") return;
    handle(data.type, data.details);
  };

  let destroyed = false;
  const load = (nextHtml) => {
    if (destroyed) throw new Error("La vista ya fue destruida; crea otra con mountExperience.");
    if (typeof nextHtml !== "string" || !nextHtml.trim()) throw new Error("mountExperience necesita el HTML de la experiencia.");
    clearTimers();
    runId = crypto.randomUUID();
    seen = new Set();
    fatal = [];
    reported = false;
    const next = document.createElement("iframe");
    next.title = "Experiencia WebXR generada";
    next.setAttribute("sandbox", SANDBOX);
    next.setAttribute("allow", PERMISSIONS);
    next.style.cssText = "width:100%;height:100%;border:0;display:block";
    // Sin el monitor (HTML que no salió de Orbit XR) no hay aviso de "lista": cuenta como timeout.
    next.srcdoc = nextHtml.replaceAll(RUN_ID_PLACEHOLDER, runId);
    if (iframe) iframe.replaceWith(next);
    else container.appendChild(next);
    iframe = next;
    const currentRun = runId;
    timers.push(setTimeout(() => { if (currentRun === runId) handle("startup-timeout", {}); }, startupTimeoutMs));
  };

  load(html);
  window.addEventListener("message", onMessage);

  return {
    get iframe() { return iframe; },
    /** Carga otra versión (por ejemplo, la reparada) y reinicia la vigilancia. */
    update: load,
    destroy() {
      destroyed = true;
      clearTimers();
      window.removeEventListener("message", onMessage);
      iframe?.remove();
      iframe = undefined;
    },
  };
}
