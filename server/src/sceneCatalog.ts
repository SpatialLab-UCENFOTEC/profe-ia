import { ensurePreviewMonitor } from "./previewMonitor.js";
import { renderScene } from "./sceneTemplate.js";

/**
 * Escena base genérica: interfaz, trivia y un cubo de ejemplo, en el formato de la ruta rápida.
 * Todo pedido que llega sin experiencia vigente parte de ella (ver app.ts): el modelo cambia el cubo
 * por lo que pida la clase y adapta el título, las instrucciones y la trivia con un parche, sin
 * reescribir la interfaz. Si el pedido no cabe en la ruta rápida, el modelo la descarta y escribe
 * HTML libre.
 *
 * Sin objetos de texto 3D: la fuente de A-Frame no tiene tildes y en Chromium sin GPU se ve con
 * cuadros. Los textos van en "info" y en la trivia, que se muestran en HTML.
 */
export interface CatalogScene {
  id: string;
  title: string;
  description: string;
  spec: Record<string, unknown>;
}

export const BASE_SCENE_ID = "base";
/** El prompt reconoce la base por este título y por el id del cubo. */
export const BASE_SCENE_TITLE = "Escena base";
export const BASE_OBJECT_ID = "objeto-base";

const BASE_SCENE: CatalogScene = {
  id: BASE_SCENE_ID,
  title: BASE_SCENE_TITLE,
  description: "Escena genérica con la interfaz, una trivia y un cubo de ejemplo, lista para adaptarla al tema de la clase.",
  spec: {
    version: 1,
    title: BASE_SCENE_TITLE,
    instructions: "Toca el cubo para ver un mensaje y abre la trivia para responder las preguntas.",
    sky: "#101827",
    floor: "#253748",
    camera: [0, 1.6, 0],
    objects: [
      {
        id: BASE_OBJECT_ID,
        shape: "box",
        position: [0, 1.4, -3],
        rotation: [0, 30, 0],
        size: [0.8, 0.8, 0.8],
        color: "#38BDF8",
        rotationPeriod: 16,
        action: "info",
        info: "Este cubo es el objeto de ejemplo. Pide cambiarlo por lo que necesite la clase.",
      },
    ],
    quiz: [
      {
        question: "¿Qué forma tiene el objeto de esta escena?",
        options: ["Una esfera", "Un cubo", "Un cono"],
        answer: 1,
        explanation: "Es un cubo de ejemplo. Se cambia por el objeto del tema de la clase.",
      },
      {
        question: "¿Qué pasa cuando tocas el cubo?",
        options: ["Desaparece", "Muestra un mensaje", "Cambia de color"],
        answer: 1,
        explanation: "Al tocarlo aparece un mensaje abajo. Así se muestran los datos de cada objeto.",
      },
    ],
  },
};

export const SCENE_CATALOG: readonly CatalogScene[] = [BASE_SCENE];

/** Lista para elegir: sin el HTML, que pesa varios KB por escena. */
export function listCatalog() {
  return SCENE_CATALOG.map(({ id, title, description }) => ({ id, title, description }));
}

/** HTML de la escena, armado e instrumentado igual que una respuesta del modelo. */
export function catalogSceneHtml(id: string): { id: string; title: string; description: string; html: string } | undefined {
  const scene = SCENE_CATALOG.find((item) => item.id === id);
  if (!scene) return undefined;
  return { id: scene.id, title: scene.title, description: scene.description, html: ensurePreviewMonitor(renderScene(scene.spec)) };
}

/** HTML de la escena base, la experiencia vigente de todo pedido que llega sin una. */
export function baseSceneHtml(): string {
  return (catalogSceneHtml(BASE_SCENE_ID) as { html: string }).html;
}
