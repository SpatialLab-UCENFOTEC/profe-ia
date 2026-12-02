/**
 * Texto de error para mostrar al usuario. Los cortes de red llegan del navegador en inglés
 * ("Failed to fetch" en Chrome, "Load failed" en Safari, "NetworkError" en Firefox).
 */
export function errorMessage(caughtError: unknown, fallback: string) {
  if (!(caughtError instanceof Error)) return fallback;
  if (caughtError instanceof TypeError && /fetch|network|load failed/i.test(caughtError.message)) {
    return "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.";
  }
  return caughtError.message || fallback;
}
