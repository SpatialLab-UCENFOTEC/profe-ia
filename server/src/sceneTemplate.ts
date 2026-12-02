import { stripPreviewMonitor } from "./previewMonitor.js";

const SCENE_OPEN = "<webxr-scene>";
const SCENE_CLOSE = "</webxr-scene>";
const SPEC_ID = "profeia-scene-spec";
const MAX_OBJECTS = 100;
/** Cada luz puntual suma uniforms al shader; con muchas, three.js no compila y la escena queda en negro. */
const MAX_LIGHTS = 8;
const MAX_QUIZ_QUESTIONS = 10;
/** Versión de A-Frame de la plantilla. El prompt pide la misma en HTML libre y el cliente la precarga. */
export const AFRAME_VERSION = "1.8.0";
export const AFRAME_URL = `https://aframe.io/releases/${AFRAME_VERSION}/aframe.min.js`;
const SHAPES = ["box", "sphere", "cylinder", "cone", "plane", "torus", "ring", "text", "image", "model"] as const;

type Vec3 = [number, number, number];
type Shape = typeof SHAPES[number];
type Action = "info" | "toggle-color" | "toggle-visibility" | "spin";

interface SceneObject {
  id: string;
  shape: Shape;
  position: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  color?: string;
  colorAlt?: string;
  size?: Vec3;
  radius?: number;
  text?: string;
  url?: string;
  action?: Action;
  target?: string;
  info?: string;
  spinSpeed?: number;
  radiusInner?: number;
  /** Color que emite la superficie (sol, estrellas, objetos encendidos). */
  glow?: string;
  glowIntensity?: number;
  /** Intensidad de una luz puntual que sale del objeto e ilumina a los demás. */
  light?: number;
  /** Segundos que tarda en girar sobre su eje vertical, de forma continua. */
  rotationPeriod?: number;
  orbit?: Orbit;
}

/**
 * Órbita continua alrededor de un punto o de otro objeto (que también puede orbitar: lunas).
 * La posición del objeto marca su punto de partida; la distancia al centro es el radio.
 */
interface Orbit {
  center: Vec3 | string;
  period: number;
  tilt?: Vec3;
  path?: boolean;
}

/** Pregunta de trivia de opción múltiple. answer es el índice (desde 0) de la opción correcta. */
interface QuizQuestion {
  question: string;
  options: string[];
  answer: number;
  explanation?: string;
}

interface SceneSpec {
  version: 1;
  title: string;
  instructions: string;
  sky?: string;
  floor?: string;
  camera?: Vec3;
  objects: SceneObject[];
  quiz?: QuizQuestion[];
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("La escena debe ser un objeto JSON.");
  return value as Record<string, unknown>;
}

function string(value: unknown, label: string, max = 500): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(`${label} inválido.`);
  return value.trim();
}

function optionalString(value: unknown, label: string, max = 500): string | undefined {
  return value === undefined ? undefined : string(value, label, max);
}

function vector(value: unknown, label: string): Vec3 {
  if (!Array.isArray(value) || value.length !== 3 || value.some(item => typeof item !== "number" || !Number.isFinite(item) || Math.abs(item) > 10000)) {
    throw new Error(`${label} debe tener tres números finitos.`);
  }
  return value as Vec3;
}

function optionalVector(value: unknown, label: string): Vec3 | undefined {
  return value === undefined ? undefined : vector(value, label);
}

function number(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 10000) throw new Error(`${label} inválido.`);
  return value;
}

function period(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0.5 || value > 3600) throw new Error(`${label} debe estar entre 0.5 y 3600 segundos.`);
  return value;
}

function intensity(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 10) throw new Error(`${label} debe estar entre 0 y 10.`);
  return value;
}

function orbit(value: unknown, id: string): Orbit | undefined {
  if (value === undefined) return undefined;
  const raw = record(value);
  const center = typeof raw.center === "string" ? string(raw.center, `${id}.orbit.center`, 64) : vector(raw.center, `${id}.orbit.center`);
  const seconds = period(raw.period, `${id}.orbit.period`);
  if (seconds === undefined) throw new Error(`${id}.orbit necesita period.`);
  if (raw.path !== undefined && typeof raw.path !== "boolean") throw new Error(`${id}.orbit.path debe ser true o false.`);
  return { center, period: seconds, tilt: optionalVector(raw.tilt, `${id}.orbit.tilt`), path: raw.path as boolean | undefined };
}

function color(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  // El modelo a veces omite el "#", usa la forma corta (#FA0) o deja espacios: se normaliza a #RRGGBB
  // en vez de tirar el parche y rehacer toda la escena desde cero.
  const raw = typeof value === "string" ? value.trim() : value;
  const result = string(raw, label, 7).replace(/^#?/, "#");
  const short = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(result);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  if (!/^#[0-9a-fA-F]{6}$/.test(result)) throw new Error(`${label} debe ser hexadecimal (#RRGGBB).`);
  return result;
}

function url(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  const result = string(value, label, 2048);
  try {
    if (new URL(result).protocol !== "https:") throw new Error();
  } catch {
    throw new Error(`${label} debe ser una URL HTTPS absoluta.`);
  }
  return result;
}

function quiz(value: unknown): QuizQuestion[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_QUIZ_QUESTIONS) throw new Error(`quiz debe tener entre 1 y ${MAX_QUIZ_QUESTIONS} preguntas.`);
  return value.map((item, index): QuizQuestion => {
    const raw = record(item);
    const label = `quiz[${index}]`;
    if (!Array.isArray(raw.options) || raw.options.length < 2 || raw.options.length > 4) throw new Error(`${label}.options debe tener entre 2 y 4 opciones.`);
    const options = raw.options.map((option, optionIndex) => string(option, `${label}.options[${optionIndex}]`, 160));
    if (new Set(options.map(option => option.trim().toLocaleLowerCase("es"))).size !== options.length) throw new Error(`${label}.options no puede repetir opciones.`);
    if (!Number.isInteger(raw.answer) || (raw.answer as number) < 0 || (raw.answer as number) >= options.length) throw new Error(`${label}.answer debe ser el índice de una de sus opciones.`);
    return {
      question: string(raw.question, `${label}.question`, 300),
      options,
      answer: raw.answer as number,
      explanation: optionalString(raw.explanation, `${label}.explanation`, 500),
    };
  });
}

function parseSpec(value: unknown): SceneSpec {
  const raw = record(value);
  if (raw.version !== 1) throw new Error("Versión de escena no admitida.");
  if (!Array.isArray(raw.objects) || raw.objects.length === 0 || raw.objects.length > MAX_OBJECTS) {
    throw new Error(`La escena requiere entre 1 y ${MAX_OBJECTS} objetos.`);
  }
  const ids = new Set<string>();
  const objects = raw.objects.map((value, index): SceneObject => {
    const item = record(value);
    const id = string(item.id, `objects[${index}].id`, 64);
    if (!/^[a-zA-Z][\w-]*$/.test(id) || ids.has(id)) throw new Error(`ID inválido o repetido: ${id}`);
    ids.add(id);
    const shape = item.shape;
    if (!(SHAPES as readonly string[]).includes(String(shape))) {
      throw new Error(`Forma no admitida: ${String(shape)}`);
    }
    const action = item.action;
    if (action !== undefined && !["info", "toggle-color", "toggle-visibility", "spin"].includes(String(action))) {
      throw new Error(`Acción no admitida: ${String(action)}`);
    }
    const object: SceneObject = {
      id,
      shape: shape as Shape,
      position: vector(item.position, `${id}.position`),
      rotation: optionalVector(item.rotation, `${id}.rotation`),
      scale: optionalVector(item.scale, `${id}.scale`),
      size: optionalVector(item.size, `${id}.size`),
      radius: number(item.radius, `${id}.radius`),
      color: color(item.color, `${id}.color`),
      colorAlt: color(item.colorAlt, `${id}.colorAlt`),
      text: optionalString(item.text, `${id}.text`, 2000),
      url: url(item.url, `${id}.url`),
      action: action as Action | undefined,
      target: optionalString(item.target, `${id}.target`, 64),
      info: optionalString(item.info, `${id}.info`, 1000),
      spinSpeed: number(item.spinSpeed, `${id}.spinSpeed`),
      radiusInner: number(item.radiusInner, `${id}.radiusInner`),
      glow: color(item.glow, `${id}.glow`),
      glowIntensity: intensity(item.glowIntensity, `${id}.glowIntensity`),
      light: intensity(item.light, `${id}.light`),
      rotationPeriod: period(item.rotationPeriod, `${id}.rotationPeriod`),
      orbit: orbit(item.orbit, id),
    };
    if ((object.shape === "image" || object.shape === "model") && !object.url) throw new Error(`${id} necesita una URL.`);
    if (object.shape === "text" && !object.text) throw new Error(`${id} necesita texto.`);
    if (object.action === "info" && !object.info) throw new Error(`${id} necesita información.`);
    if (object.action === "toggle-color" && !object.colorAlt) throw new Error(`${id} necesita colorAlt.`);
    if (object.radiusInner !== undefined && object.radiusInner >= (object.radius ?? 0.5)) throw new Error(`${id}.radiusInner debe ser menor que radius.`);
    return object;
  });
  for (const object of objects) {
    if (object.target && !ids.has(object.target)) throw new Error(`El destino ${object.target} no existe.`);
    if (object.action === "toggle-visibility" && (!object.target || object.target === object.id)) throw new Error(`${object.id} necesita un target distinto de sí mismo.`);
    const center = object.orbit?.center;
    if (typeof center === "string" && (!ids.has(center) || center === object.id)) throw new Error(`${object.id} orbita alrededor de ${center}, que no existe o es él mismo.`);
  }
  const byId = new Map(objects.map(object => [object.id, object]));
  if (objects.filter(object => object.light).length > MAX_LIGHTS) throw new Error(`Como máximo ${MAX_LIGHTS} objetos pueden tener light.`);
  for (const object of objects) {
    // spin y rotationPeriod animan la misma rotación: juntos, la escena salta al tocar.
    const spun = object.action === "spin" ? byId.get(object.target ?? object.id) : undefined;
    if (spun?.rotationPeriod) throw new Error(`${spun.id} ya gira con rotationPeriod; no puede ser destino de spin.`);
  }
  for (const object of objects) {
    // Una cadena de órbitas (luna -> planeta -> sol) no puede cerrarse sobre sí misma.
    const seen = new Set<string>();
    for (let current: SceneObject | undefined = object; typeof current?.orbit?.center === "string"; current = byId.get(current.orbit.center)) {
      if (seen.has(current.id)) throw new Error(`Las órbitas de ${object.id} forman un ciclo.`);
      seen.add(current.id);
    }
  }
  return {
    version: 1,
    title: string(raw.title, "title", 120),
    instructions: string(raw.instructions, "instructions", 600),
    sky: color(raw.sky, "sky"),
    floor: color(raw.floor, "floor"),
    camera: optionalVector(raw.camera, "camera"),
    objects,
    quiz: quiz(raw.quiz),
  };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function vec(value: Vec3): string { return value.join(" "); }
function attr(name: string, value: string | number | undefined): string {
  return value === undefined ? "" : ` ${name}="${escapeHtml(String(value))}"`;
}

function sub(a: Vec3, b: Vec3): Vec3 { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function round(value: number): number { return Math.round(value * 1000) / 1000; }

function renderShape(object: SceneObject, position: Vec3): string {
  const material = object.glow
    ? attr("material", `emissive: ${object.glow}; emissiveIntensity: ${object.glowIntensity ?? 1}`)
    : "";
  const selfSpin = object.rotationPeriod
    ? attr("animation__rotation", `property: rotation; from: ${vec(object.rotation ?? [0, 0, 0])}; to: ${vec(sub(object.rotation ?? [0, 0, 0], [0, -360, 0]))}; dur: ${Math.round(object.rotationPeriod * 1000)}; loop: true; easing: linear`)
    : "";
  const common = `${attr("id", object.id)}${attr("position", vec(position))}${attr("rotation", object.rotation && vec(object.rotation))}${attr("scale", object.scale && vec(object.scale))}${attr("color", object.color)}${material}${selfSpin}${attr("class", object.action ? "interactive" : undefined)}`;
  const light = object.light
    ? `<a-entity${attr("light", `type: point; intensity: ${object.light}; color: ${object.glow ?? object.color ?? "#FFFFFF"}; distance: 0; decay: 0`)}></a-entity>`
    : "";
  const size = object.size ?? [1, 1, 1];
  const radius = object.radius ?? 0.5;
  switch (object.shape) {
    case "box": return `<a-box${common}${attr("width", size[0])}${attr("height", size[1])}${attr("depth", size[2])}>${light}</a-box>`;
    case "sphere": return `<a-sphere${common}${attr("radius", radius)}>${light}</a-sphere>`;
    case "cylinder": return `<a-cylinder${common}${attr("radius", radius)}${attr("height", size[1])}>${light}</a-cylinder>`;
    case "cone": return `<a-cone${common}${attr("radius-bottom", radius)}${attr("radius-top", 0)}${attr("height", size[1])}>${light}</a-cone>`;
    case "plane": return `<a-plane${common}${attr("width", size[0])}${attr("height", size[1])}>${light}</a-plane>`;
    case "torus": return `<a-torus${common}${attr("radius", radius)}>${light}</a-torus>`;
    case "ring": return `<a-ring${common}${attr("radius-outer", radius)}${attr("radius-inner", object.radiusInner ?? round(radius * 0.7))}${attr("side", "double")}>${light}</a-ring>`;
    case "text": return `<a-text${common}${attr("value", object.text)}${attr("align", "center")}${attr("width", size[0] * 4)}></a-text>`;
    case "image": return `<a-image${common}${attr("src", object.url)}${attr("width", size[0])}${attr("height", size[1])}></a-image>`;
    case "model": return `<a-entity${common}${attr("gltf-model", object.url)}>${light}</a-entity>`;
  }
}

/**
 * Un objeto que orbita queda dentro de: pivote fijo en el centro (con la inclinación), un
 * giro continuo y un portador en el radio. Las lunas se montan en el portador de su planeta.
 */
function renderOrbiting(object: SceneObject, center: Vec3, anchor: Vec3, children: Map<string, SceneObject[]>): string {
  const orbitSpec = object.orbit as Orbit;
  const offset = sub(object.position, anchor).map(round) as Vec3;
  const distance = round(Math.hypot(offset[0], offset[2]));
  const path = orbitSpec.path && distance > 0
    ? `<a-ring${attr("position", `0 ${round(offset[1])} 0`)}${attr("rotation", "-90 0 0")}${attr("radius-inner", round(Math.max(0, distance - 0.015)))}${attr("radius-outer", round(distance + 0.015))}${attr("segments-theta", 128)}${attr("material", "color: #FFFFFF; opacity: 0.25; transparent: true; side: double; shader: flat")}></a-ring>`
    : "";
  const moons = (children.get(object.id) ?? []).map(child => renderOrbiting(child, [0, 0, 0], object.position, children)).join("");
  return `<a-entity${attr("position", vec(center))}${attr("rotation", orbitSpec.tilt && vec(orbitSpec.tilt))}>${path}<a-entity${attr("animation__orbit", `property: rotation; from: 0 0 0; to: 0 360 0; dur: ${Math.round(orbitSpec.period * 1000)}; loop: true; easing: linear`)}><a-entity${attr("position", vec(offset))}>${renderShape(object, [0, 0, 0])}${moons}</a-entity></a-entity></a-entity>`;
}

function renderObjects(objects: SceneObject[]): string {
  const byId = new Map(objects.map(object => [object.id, object]));
  const children = new Map<string, SceneObject[]>();
  const roots: string[] = [];
  for (const object of objects) {
    const center = object.orbit?.center;
    const parent = typeof center === "string" ? byId.get(center) : undefined;
    if (parent?.orbit) children.set(parent.id, [...(children.get(parent.id) ?? []), object]);
  }
  for (const object of objects) {
    const center = object.orbit?.center;
    if (!object.orbit) { roots.push(renderShape(object, object.position)); continue; }
    if (typeof center !== "string") { roots.push(renderOrbiting(object, center as Vec3, center as Vec3, children)); continue; }
    const parent = byId.get(center) as SceneObject;
    if (!parent.orbit) roots.push(renderOrbiting(object, parent.position, parent.position, children));
  }
  return roots.join("\n");
}

/**
 * Trivia en la interfaz HTML, encima de la escena: un botón la abre y muestra una pregunta a la vez
 * con su explicación y el puntaje al final. El texto entra con textContent desde el JSON de la escena,
 * nunca como HTML. En un visor XR la capa HTML no se ve; la trivia es para pantalla. En pantallas chicas va
 * abajo a la izquierda: A-Frame pone su botón VR abajo a la derecha y lo taparía.
 */
const QUIZ_CSS = ".quiz{position:fixed;z-index:12;top:16px;right:16px;width:min(340px,calc(100vw - 32px));font-size:.9rem}.quiz button{font:inherit;color:inherit;cursor:pointer}.quiz-toggle{float:right;padding:10px 16px;border:1px solid #ffffff55;border-radius:999px;background:#071222cc;backdrop-filter:blur(12px);font-weight:600}.quiz-card{clear:both;margin-top:8px;padding:16px 18px;border:1px solid #ffffff55;border-radius:16px;background:#071222ee;backdrop-filter:blur(12px);box-shadow:0 8px 28px #0006}.quiz-card[hidden]{display:none}.quiz-progress{opacity:.75;font-size:.8rem;margin:0 0 6px}.quiz-question{font-weight:600;line-height:1.4;margin:0 0 12px}.quiz-options{display:grid;gap:8px}.quiz-options button{text-align:left;padding:10px 12px;border:1px solid #ffffff44;border-radius:10px;background:#ffffff12}.quiz-options button:disabled{cursor:default}.quiz-options .correct{border-color:#4ade80;background:#166534aa}.quiz-options .wrong{border-color:#f87171;background:#991b1baa}.quiz-feedback{line-height:1.45;margin:12px 0 0}.quiz-feedback:empty{display:none}.quiz-next{margin-top:12px;padding:9px 16px;border:0;border-radius:10px;background:#38bdf8;color:#04111f!important;font-weight:700}.quiz-next[hidden]{display:none}@media(max-width:600px){.quiz{top:auto;bottom:8px;left:8px;right:88px;width:auto}.quiz-toggle{float:left}.quiz-card{max-height:55vh;overflow:auto}.message{bottom:64px}}";
const QUIZ_MARKUP = '<section class="quiz" aria-label="Trivia"><button type="button" id="quiz-toggle" class="quiz-toggle" aria-expanded="false" aria-controls="quiz-card">Trivia</button><div id="quiz-card" class="quiz-card" hidden><p id="quiz-progress" class="quiz-progress"></p><p id="quiz-question" class="quiz-question"></p><div id="quiz-options" class="quiz-options"></div><p id="quiz-feedback" class="quiz-feedback" role="status" aria-live="polite"></p><button type="button" id="quiz-next" class="quiz-next" hidden></button></div></section>';
const QUIZ_SCRIPT = 'const quiz=spec.quiz;const $=id=>document.getElementById(id);let current=0,score=0;const toggle=$("quiz-toggle"),card=$("quiz-card"),options=$("quiz-options"),feedback=$("quiz-feedback"),next=$("quiz-next");const show=()=>{const item=quiz[current];$("quiz-progress").textContent="Pregunta "+(current+1)+" de "+quiz.length;$("quiz-question").textContent=item.question;feedback.textContent="";next.hidden=true;options.replaceChildren(...item.options.map((text,index)=>{const button=document.createElement("button");button.type="button";button.textContent=text;button.addEventListener("click",()=>{const right=index===item.answer;if(right)score++;for(const other of options.children)other.disabled=true;button.classList.add(right?"correct":"wrong");options.children[item.answer].classList.add("correct");feedback.textContent=(right?"¡Correcto! ":"No es esa. ")+(item.explanation||"");next.textContent=current+1<quiz.length?"Siguiente":"Ver resultado";next.hidden=false;next.focus()});return button}))};next.addEventListener("click",()=>{if(current+1<quiz.length){current++;show();options.firstChild.focus();return}$("quiz-progress").textContent="Resultado";$("quiz-question").textContent="Acertaste "+score+" de "+quiz.length+".";options.replaceChildren();feedback.textContent="";next.textContent="Repetir";next.hidden=false;current=-1;score=0});toggle.addEventListener("click",()=>{const open=card.hidden;card.hidden=!open;toggle.setAttribute("aria-expanded",String(open));toggle.textContent=open?"Cerrar trivia":"Trivia";if(open&&current<=0&&!options.children.length){current=0;show()}});show();';

export function renderScene(value: unknown): string {
  const spec = parseSpec(value);
  const specJson = JSON.stringify(spec).replace(/</g, "\\u003c");
  const camera = spec.camera ?? [0, 1.6, 0];
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(spec.title)}</title>
<script src="${AFRAME_URL}"></script>
<style>html,body{margin:0;width:100%;height:100%;font-family:system-ui,sans-serif;background:#101827;color:white}a-scene{width:100%;height:100%}.hud{position:fixed;z-index:10;top:16px;left:16px;max-width:min(360px,calc(100vw - 32px));padding:16px 18px;border:1px solid #ffffff55;border-radius:16px;background:#071222cc;backdrop-filter:blur(12px);box-shadow:0 8px 28px #0006}.hud h1{font-size:1.1rem;margin:0 0 8px}.hud p{font-size:.9rem;line-height:1.45;margin:0}.hint{opacity:.8;margin-top:10px!important}.message{position:fixed;z-index:11;bottom:24px;left:50%;transform:translateX(-50%);max-width:min(560px,calc(100vw - 32px));padding:12px 16px;border-radius:12px;background:#071222ec;display:none;text-align:center}.message.visible{display:block}.fallback{position:fixed;inset:0;display:grid;place-items:center;padding:24px;text-align:center;background:#101827;z-index:20}.fallback[hidden]{display:none}${spec.quiz ? QUIZ_CSS : ""}@media(max-width:600px){.hud{top:8px;left:8px;padding:10px 12px;max-width:calc(100vw - 16px)}.hud h1{font-size:.95rem}.hud p{font-size:.8rem}}</style></head>
<body><div class="hud"><h1>${escapeHtml(spec.title)}</h1><p>${escapeHtml(spec.instructions)}</p><p class="hint">Explora con el ratón o el tacto. Usa el botón VR de la escena si tienes un dispositivo compatible.</p></div><div id="message" class="message" role="status" aria-live="polite"></div><div id="fallback" class="fallback" hidden>No se pudo iniciar el motor 3D. Comprueba la conexión y recarga la página.</div>${spec.quiz ? QUIZ_MARKUP : ""}
<a-scene background="color: ${spec.sky ?? "#101827"}" renderer="antialias: true" vr-mode-ui="enabled: true" embedded>
<a-entity id="rig" position="${vec(camera)}"><a-camera position="0 0 0" look-controls wasd-controls><a-cursor raycaster="objects: .interactive" fuse="false" color="#FFFFFF"></a-cursor></a-camera><a-entity laser-controls="hand: left" raycaster="objects: .interactive"></a-entity><a-entity laser-controls="hand: right" raycaster="objects: .interactive"></a-entity></a-entity>
<a-plane position="0 -0.02 0" rotation="-90 0 0" width="200" height="200" color="${spec.floor ?? "#253748"}"></a-plane>
<a-entity light="type: ambient; intensity: 0.75"></a-entity><a-entity light="type: directional; intensity: 0.8" position="-1 4 2"></a-entity>
${renderObjects(spec.objects)}</a-scene>
<script type="application/json" id="${SPEC_ID}">${specJson}</script>
<script>(()=>{const spec=JSON.parse(document.getElementById("${SPEC_ID}").textContent);const message=document.getElementById("message");let timer;for(const item of spec.objects){if(!item.action)continue;const el=document.getElementById(item.id);el.addEventListener("click",()=>{const target=document.getElementById(item.target||item.id);if(item.action==="info"){message.textContent=item.info;message.classList.add("visible");clearTimeout(timer);timer=setTimeout(()=>message.classList.remove("visible"),6000)}else if(item.action==="toggle-color"){if(!target.dataset.originalColor)target.dataset.originalColor=target.getAttribute("color")||"#FFFFFF";target.setAttribute("color",target.getAttribute("color")===item.colorAlt?target.dataset.originalColor:item.colorAlt)}else if(item.action==="toggle-visibility"){target.setAttribute("visible",!target.getAttribute("visible"))}else if(item.action==="spin"){const active=target.dataset.spinning!=="true";target.dataset.spinning=String(active);if(active)target.setAttribute("animation__spin",{property:"rotation",to:"0 360 0",dur:Math.max(500,10000/(item.spinSpeed||1)),loop:true,easing:"linear"});else target.removeAttribute("animation__spin")}})}${spec.quiz ? QUIZ_SCRIPT : ""}addEventListener("load",()=>{if(!window.AFRAME)document.getElementById("fallback").hidden=false})})();</script>
</body></html>`;
}

export function extractSceneSpec(html: string): string | undefined {
  const clean = stripPreviewMonitor(html);
  const match = /<script\s+type=["']application\/json["']\s+id=["']profeia-scene-spec["']\s*>([\s\S]*?)<\/script>/i.exec(clean);
  if (!match) return undefined;
  try { return JSON.stringify(parseSpec(JSON.parse(match[1]))); }
  catch { return undefined; }
}

export function compileSceneResponse(response: string): string {
  const start = response.indexOf(SCENE_OPEN);
  if (start === -1) return response;
  const end = response.indexOf(SCENE_CLOSE, start + SCENE_OPEN.length);
  if (end === -1) throw new Error("La descripción de la escena está incompleta.");
  const spec = JSON.parse(response.slice(start + SCENE_OPEN.length, end));
  const html = renderScene(spec);
  return `${response.slice(0, start)}<webxr-html>\n${html}\n</webxr-html>${response.slice(end + SCENE_CLOSE.length)}`;
}
