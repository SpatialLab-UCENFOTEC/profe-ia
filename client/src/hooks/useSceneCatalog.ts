import { useEffect, useState } from "react";
import type { CatalogSceneSummary } from "../types";

/** Carga la lista de escenas listas. Si falla, la lista queda vacía y la bienvenida no la muestra. */
export function useSceneCatalog(enabled: boolean) {
  const [scenes, setScenes] = useState<CatalogSceneSummary[]>([]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetch("/api/scenes", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json() as { scenes?: Partial<CatalogSceneSummary>[] };
        const valid = (Array.isArray(data.scenes) ? data.scenes : []).filter((scene): scene is CatalogSceneSummary =>
          typeof scene?.id === "string" && typeof scene.title === "string" && typeof scene.description === "string");
        setScenes(valid);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [enabled]);

  return scenes;
}
