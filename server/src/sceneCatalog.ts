import { ensurePreviewMonitor } from "./previewMonitor.js";
import { renderScene } from "./sceneTemplate.js";

/**
 * Escenas listas para empezar una clase. Están escritas en el formato de la ruta rápida: el
 * siguiente pedido sale como un parche corto sobre esta base, con el tiempo de "un cambio"
 * (unos segundos) en vez del de crear la escena desde cero.
 *
 * Sin objetos de texto 3D: la fuente de A-Frame no tiene tildes y en Chromium sin GPU se ve con
 * cuadros. Los nombres y datos van en "info", que se muestra en HTML.
 */
export interface CatalogScene {
  id: string;
  title: string;
  description: string;
  spec: Record<string, unknown>;
}

const EYE = 1.6;

function planet(id: string, name: string, distance: number, radius: number, color: string, period: number, info: string, angle = 0) {
  const rad = (angle * Math.PI) / 180;
  return {
    id,
    shape: "sphere",
    position: [round(Math.cos(rad) * distance), EYE, round(-4 - Math.sin(rad) * distance)],
    radius,
    color,
    rotationPeriod: 8,
    orbit: { center: "sol", period, path: true },
    action: "info",
    info: `${name}: ${info}`,
  };
}

function round(value: number) {
  return Math.round(value * 1000) / 1000;
}

const SOLAR_SYSTEM: CatalogScene = {
  id: "sistema-solar",
  title: "Sistema solar",
  description: "El Sol y los seis primeros planetas en órbita, con la Luna y los anillos de Saturno.",
  spec: {
    version: 1,
    title: "Sistema solar",
    instructions: "Los planetas giran alrededor del Sol. Toca un planeta para ver su nombre y un dato.",
    sky: "#02030A",
    floor: "#0B1020",
    camera: [0, 3, 4],
    objects: [
      { id: "sol", shape: "sphere", position: [0, EYE, -4], radius: 0.8, color: "#FFB020", glow: "#FFC640", glowIntensity: 1.2, light: 3, rotationPeriod: 30, action: "info", info: "El Sol: la estrella del centro. Su gravedad mantiene a los planetas en órbita." },
      planet("mercurio", "Mercurio", 1.4, 0.08, "#A8A29E", 6, "el planeta más cercano al Sol y el más pequeño.", 40),
      planet("venus", "Venus", 2, 0.14, "#E8C27A", 9, "el planeta más caliente, por su atmósfera densa.", 160),
      planet("tierra", "Tierra", 2.7, 0.15, "#3B82F6", 12, "nuestro planeta, el único con agua líquida en la superficie.", 260),
      { id: "luna", shape: "sphere", position: [round(Math.cos((260 * Math.PI) / 180) * 2.7 + 0.35), EYE, round(-4 - Math.sin((260 * Math.PI) / 180) * 2.7)], radius: 0.04, color: "#D6D3D1", orbit: { center: "tierra", period: 3 }, action: "info", info: "La Luna: el satélite natural de la Tierra." },
      planet("marte", "Marte", 3.4, 0.1, "#DC4C2C", 18, "el planeta rojo, por el óxido de hierro de su suelo.", 330),
      planet("jupiter", "Júpiter", 4.4, 0.4, "#D9A066", 30, "el planeta más grande, un gigante de gas.", 100),
      planet("saturno", "Saturno", 5.6, 0.33, "#E3C98A", 40, "famoso por sus anillos de hielo y roca.", 210),
      { id: "saturno-anillos", shape: "ring", position: [round(Math.cos((210 * Math.PI) / 180) * 5.6), EYE, round(-4 - Math.sin((210 * Math.PI) / 180) * 5.6)], rotation: [-70, 0, 0], radius: 0.62, radiusInner: 0.42, color: "#CDB78A", orbit: { center: "sol", period: 40 } },
    ],
  },
};

const ELECTRON = { shape: "sphere", radius: 0.05, color: "#38BDF8", glow: "#38BDF8", glowIntensity: 0.8, action: "info", info: "Electrón: partícula con carga negativa que se mueve alrededor del núcleo." } as const;
const NUCLEUS: [number, number, number] = [0, EYE, -3];

const ATOM: CatalogScene = {
  id: "atomo",
  title: "Átomo de carbono",
  description: "Núcleo con 6 protones y 6 neutrones, y 6 electrones en dos capas.",
  spec: {
    version: 1,
    title: "Átomo de carbono",
    instructions: "Los electrones giran alrededor del núcleo. Toca una partícula para saber qué es.",
    sky: "#0A0F1E",
    floor: "#141B2D",
    camera: [0, EYE, 0],
    objects: [
      ...[
        [0.09, 0.09, 0.09], [-0.09, -0.09, 0.09], [0.09, -0.09, -0.09], [-0.09, 0.09, -0.09], [0, 0.13, -0.05], [0, -0.13, 0.05],
      ].map(([x, y, z], index) => ({ id: `proton-${index + 1}`, shape: "sphere", position: [x, round(EYE + y), round(-3 + z)], radius: 0.08, color: "#EF4444", action: "info", info: "Protón: partícula del núcleo con carga positiva. El carbono tiene 6." })),
      ...[
        [-0.09, 0.09, 0.09], [0.09, -0.09, 0.09], [-0.09, -0.09, -0.09], [0.09, 0.09, -0.09], [0.13, 0, 0.05], [-0.13, 0, -0.05],
      ].map(([x, y, z], index) => ({ id: `neutron-${index + 1}`, shape: "sphere", position: [x, round(EYE + y), round(-3 + z)], radius: 0.08, color: "#9CA3AF", action: "info", info: "Neutrón: partícula del núcleo sin carga eléctrica." })),
      { id: "electron-1", ...ELECTRON, position: [0.6, EYE, -3], orbit: { center: NUCLEUS, period: 4, path: true } },
      { id: "electron-2", ...ELECTRON, position: [-0.6, EYE, -3], orbit: { center: NUCLEUS, period: 4 } },
      { id: "electron-3", ...ELECTRON, position: [1.1, EYE, -3], orbit: { center: NUCLEUS, period: 7, tilt: [65, 0, 0], path: true } },
      { id: "electron-4", ...ELECTRON, position: [-1.1, EYE, -3], orbit: { center: NUCLEUS, period: 7, tilt: [65, 0, 0] } },
      { id: "electron-5", ...ELECTRON, position: [1.1, EYE, -3], orbit: { center: NUCLEUS, period: 9, tilt: [-65, 0, 0], path: true } },
      { id: "electron-6", ...ELECTRON, position: [-1.1, EYE, -3], orbit: { center: NUCLEUS, period: 9, tilt: [-65, 0, 0] } },
    ],
  },
};

const CELL_TOP = 1.1;

const CELL: CatalogScene = {
  id: "celula",
  title: "Célula animal",
  description: "Corte de una célula animal con núcleo, mitocondrias, retículo, Golgi y lisosomas.",
  spec: {
    version: 1,
    title: "Célula animal",
    instructions: "Es un corte de la célula visto desde arriba. Toca cada parte para saber qué hace.",
    sky: "#0F1A24",
    floor: "#1C2A36",
    camera: [0, 2.7, 1.2],
    objects: [
      { id: "citoplasma", shape: "cylinder", position: [0, 1, -2.4], radius: 1.62, size: [1, 0.2, 1], color: "#9ED8C8", action: "info", info: "Citoplasma: el líquido donde flotan los orgánulos." },
      { id: "membrana", shape: "ring", position: [0, CELL_TOP + 0.01, -2.4], rotation: [-90, 0, 0], radius: 1.68, radiusInner: 1.56, color: "#F4A6B8", action: "info", info: "Membrana celular: controla qué entra y qué sale de la célula." },
      { id: "nucleo", shape: "sphere", position: [0, CELL_TOP + 0.2, -2.4], radius: 0.45, color: "#7C3AED", action: "info", info: "Núcleo: guarda el ADN y dirige la actividad de la célula." },
      { id: "nucleolo", shape: "sphere", position: [0.12, CELL_TOP + 0.62, -2.3], radius: 0.13, color: "#4C1D95", action: "info", info: "Nucléolo: fabrica las piezas de los ribosomas." },
      { id: "reticulo", shape: "ring", position: [0, CELL_TOP + 0.01, -2.4], rotation: [-90, 0, 0], radius: 0.8, radiusInner: 0.56, color: "#60A5FA", action: "info", info: "Retículo endoplasmático: red que fabrica y transporta proteínas y lípidos." },
      { id: "mitocondria-1", shape: "sphere", position: [-1, CELL_TOP + 0.1, -2.1], rotation: [0, 30, 0], scale: [1.8, 0.8, 0.8], radius: 0.14, color: "#F97316", action: "info", info: "Mitocondria: produce la energía que usa la célula." },
      { id: "mitocondria-2", shape: "sphere", position: [0.9, CELL_TOP + 0.1, -1.6], rotation: [0, -40, 0], scale: [1.8, 0.8, 0.8], radius: 0.14, color: "#F97316", action: "info", info: "Mitocondria: produce la energía que usa la célula." },
      { id: "mitocondria-3", shape: "sphere", position: [0.5, CELL_TOP + 0.1, -3.4], rotation: [0, 70, 0], scale: [1.8, 0.8, 0.8], radius: 0.14, color: "#F97316", action: "info", info: "Mitocondria: produce la energía que usa la célula." },
      { id: "golgi-1", shape: "box", position: [-0.85, CELL_TOP + 0.04, -3.1], rotation: [0, 25, 0], size: [0.5, 0.05, 0.16], color: "#FACC15", action: "info", info: "Aparato de Golgi: empaca las proteínas y las envía a su destino." },
      { id: "golgi-2", shape: "box", position: [-0.85, CELL_TOP + 0.1, -3.1], rotation: [0, 25, 0], size: [0.42, 0.05, 0.14], color: "#FACC15" },
      { id: "golgi-3", shape: "box", position: [-0.85, CELL_TOP + 0.16, -3.1], rotation: [0, 25, 0], size: [0.34, 0.05, 0.12], color: "#FACC15" },
      { id: "lisosoma-1", shape: "sphere", position: [1.1, CELL_TOP + 0.08, -2.7], radius: 0.08, color: "#22C55E", action: "info", info: "Lisosoma: digiere lo que la célula ya no necesita." },
      { id: "lisosoma-2", shape: "sphere", position: [-0.4, CELL_TOP + 0.08, -1.3], radius: 0.08, color: "#22C55E", action: "info", info: "Lisosoma: digiere lo que la célula ya no necesita." },
    ],
  },
};

const VOLCANO: CatalogScene = {
  id: "volcan",
  title: "Volcán",
  description: "Un volcán con su cráter de lava, la columna de ceniza y el paisaje alrededor.",
  spec: {
    version: 1,
    title: "Volcán",
    instructions: "Mira el volcán desde el valle. Toca el cráter, la lava o la ceniza para saber más.",
    sky: "#9DB4C8",
    floor: "#5B6B3A",
    camera: [0, EYE, 3],
    objects: [
      { id: "cono", shape: "cone", position: [0, 1.4, -6], radius: 2.6, size: [1, 2.8, 1], color: "#6B4F3A", action: "info", info: "Cono volcánico: se forma con capas de lava y ceniza de erupciones anteriores." },
      { id: "crater", shape: "cylinder", position: [0, 2.6, -6], radius: 0.38, size: [1, 0.4, 1], color: "#FF5A1F", glow: "#FF3D00", glowIntensity: 1.5, light: 2, action: "info", info: "Cráter: la abertura por donde sale el magma, que afuera se llama lava." },
      { id: "colada", shape: "box", position: [0, 1.6, -4.85], rotation: [47, 0, 0], size: [0.22, 0.06, 1.4], color: "#FF6B1A", glow: "#FF4500", glowIntensity: 1, action: "info", info: "Colada de lava: roca fundida a más de 700 °C que baja por la ladera." },
      { id: "ceniza-1", shape: "sphere", position: [0.05, 3.1, -6], radius: 0.35, color: "#6B7280", rotationPeriod: 20, action: "info", info: "Columna de ceniza: fragmentos de roca y gases que el volcán expulsa al aire." },
      { id: "ceniza-2", shape: "sphere", position: [-0.2, 3.6, -6.1], radius: 0.45, color: "#7B828E", rotationPeriod: 24 },
      { id: "ceniza-3", shape: "sphere", position: [0.25, 4.2, -6.2], radius: 0.55, color: "#8B919B", rotationPeriod: 28 },
      { id: "arbol-1", shape: "cone", position: [-3, 0.6, -3.5], radius: 0.35, size: [1, 1.2, 1], color: "#2F6B3A" },
      { id: "arbol-2", shape: "cone", position: [-3.6, 0.5, -4.6], radius: 0.3, size: [1, 1, 1], color: "#2F6B3A" },
      { id: "arbol-3", shape: "cone", position: [3.2, 0.6, -3.8], radius: 0.35, size: [1, 1.2, 1], color: "#2F6B3A" },
      { id: "roca", shape: "sphere", position: [1.6, 0.25, -1.8], scale: [1.3, 0.8, 1], radius: 0.3, color: "#57534E", action: "info", info: "Roca volcánica: lava que se enfrió y se endureció." },
    ],
  },
};

const BOND_LENGTH = 0.6;
const HALF_ANGLE = 52.25;
const hx = round(BOND_LENGTH * Math.sin((HALF_ANGLE * Math.PI) / 180));
const hy = round(EYE - BOND_LENGTH * Math.cos((HALF_ANGLE * Math.PI) / 180));

const MOLECULE: CatalogScene = {
  id: "molecula",
  title: "Molécula de agua",
  description: "Un átomo de oxígeno y dos de hidrógeno unidos en ángulo de 104,5°.",
  spec: {
    version: 1,
    title: "Molécula de agua (H₂O)",
    instructions: "Un oxígeno y dos hidrógenos unidos por enlaces. Toca cada átomo o enlace para saber más.",
    sky: "#0B1726",
    floor: "#15263A",
    camera: [0, EYE, 0],
    objects: [
      { id: "oxigeno", shape: "sphere", position: [0, EYE, -2.5], radius: 0.35, color: "#EF4444", action: "info", info: "Oxígeno: atrae más a los electrones, por eso la molécula tiene un lado negativo." },
      { id: "hidrogeno-1", shape: "sphere", position: [-hx, hy, -2.5], radius: 0.22, color: "#F1F5F9", action: "info", info: "Hidrógeno: comparte su único electrón con el oxígeno." },
      { id: "hidrogeno-2", shape: "sphere", position: [hx, hy, -2.5], radius: 0.22, color: "#F1F5F9", action: "info", info: "Hidrógeno: comparte su único electrón con el oxígeno." },
      { id: "enlace-1", shape: "cylinder", position: [round(-hx / 2), round((EYE + hy) / 2), -2.5], rotation: [0, 0, -HALF_ANGLE], radius: 0.05, size: [1, BOND_LENGTH, 1], color: "#CBD5E1", action: "info", info: "Enlace covalente: el oxígeno y el hidrógeno comparten un par de electrones. Entre los dos enlaces hay 104,5°." },
      { id: "enlace-2", shape: "cylinder", position: [round(hx / 2), round((EYE + hy) / 2), -2.5], rotation: [0, 0, HALF_ANGLE], radius: 0.05, size: [1, BOND_LENGTH, 1], color: "#CBD5E1", action: "info", info: "Enlace covalente: el oxígeno y el hidrógeno comparten un par de electrones. Entre los dos enlaces hay 104,5°." },
    ],
  },
};

export const SCENE_CATALOG: readonly CatalogScene[] = [SOLAR_SYSTEM, ATOM, CELL, VOLCANO, MOLECULE];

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
