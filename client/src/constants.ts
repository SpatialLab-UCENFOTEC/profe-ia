export const SUGGESTIONS = [
  "Crea un sistema solar interactivo",
  "Haz una simulación de diferentes algoritmos de sorting",
  "Crea una visualización de 5 estructuras de datos",
];
export const MAX_CONTEXT_MESSAGES = 30;
export const MAX_REPAIR_ATTEMPTS = 2;
export const PREVIEW_STARTUP_TIMEOUT_MS = 12_000;
/** Animación del código fantasma (solo estética). */
export const GHOST_SCAN_STEP_MS = 250;
export const GHOST_DIFF_MARK_MS = 700;
export const GHOST_DIFF_SETTLE_MS = 700;
/** Misma versión que la plantilla del servidor (server/src/sceneTemplate.ts, AFRAME_URL). */
export const AFRAME_URL = "https://aframe.io/releases/1.8.0/aframe.min.js";
/** Mismo sandbox que el iframe de la vista previa, para que la precarga caiga en la misma caché. */
export const PREVIEW_SANDBOX = "allow-scripts allow-forms allow-pointer-lock allow-downloads";
