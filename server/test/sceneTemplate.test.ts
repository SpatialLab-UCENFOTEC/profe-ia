import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Script } from "node:vm";
import { compileSceneResponse, extractSceneSpec, renderScene } from "../src/sceneTemplate.js";

const scene = {
  version: 1,
  title: "Museo del espacio",
  instructions: "Selecciona los planetas para conocerlos.",
  sky: "#071122",
  objects: [
    { id: "sol", shape: "sphere", position: [0, 2, -5], radius: 1, color: "#ffcc00", action: "info", info: "Nuestra estrella" },
    { id: "etiqueta", shape: "text", position: [0, 3.4, -5], text: "El Sol" },
  ],
};

describe("motor de escenas WebXR", () => {
  it("ensambla un HTML completo, interactivo y recupera la escena para cambios posteriores", () => {
    const response = compileSceneResponse(`<webxr-scene>${JSON.stringify(scene)}</webxr-scene><assistant-response>Explora la escena.</assistant-response>`);
    assert.match(response, /^<webxr-html>\s*<!doctype html>/i);
    assert.match(response, /<a-scene/);
    assert.match(response, /vr-mode-ui="enabled: true"/);
    assert.match(response, /<a-cursor/);
    assert.match(response, /<assistant-response>Explora la escena.<\/assistant-response>/);
    const html = response.split("</webxr-html>")[0].replace("<webxr-html>", "");
    const runtime = /<script>\s*([\s\S]*?)<\/script>\s*<\/body>/i.exec(html)?.[1];
    assert.ok(runtime);
    assert.doesNotThrow(() => new Script(runtime));
    assert.deepEqual(JSON.parse(extractSceneSpec(html) ?? "null"), scene);
  });

  it("escapa contenido del modelo y rechaza acciones con referencias rotas", () => {
    const html = renderScene({ ...scene, title: '</title><script>alert(1)</script>', objects: [
      { id: "imagen", shape: "image", position: [0, 1, -3], url: "https://example.com/a?x=1&y=2", action: "info", info: "</script><script>alert(1)</script>" },
    ] });
    assert.doesNotMatch(html, /<title><\/title><script>alert/);
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
    assert.match(html, /a\?x=1&amp;y=2/);
    assert.throws(() => renderScene({ ...scene, objects: [{ id: "a", shape: "box", position: [0, 0, 0], action: "toggle-visibility", target: "missing" }] }), /no existe/);
    assert.throws(() => renderScene({ ...scene, objects: [{ id: "a", shape: "model", position: [0, 0, 0], url: "javascript:alert(1)" }] }), /HTTPS/);
  });

  it("arma órbitas, lunas, brillo y luz, y las conserva para cambios posteriores", () => {
    const solar = {
      version: 1, title: "Sistema solar", instructions: "Mira las órbitas.",
      objects: [
        { id: "sol", shape: "sphere", position: [0, 2, 0], radius: 1, color: "#ffcc33", glow: "#ffaa00", light: 2, rotationPeriod: 20 },
        { id: "tierra", shape: "sphere", position: [4, 2, 0], radius: 0.3, orbit: { center: "sol", period: 6, path: true } },
        { id: "luna", shape: "sphere", position: [4.8, 2, 0], radius: 0.1, orbit: { center: "tierra", period: 2 } },
        { id: "anillo", shape: "ring", position: [0, 2, -6], radius: 1.1, orbit: { center: [0, 2, 0], period: 12, tilt: [10, 0, 0] } },
      ],
    };
    const html = renderScene(solar);
    assert.match(html, /material="emissive: #ffaa00; emissiveIntensity: 1"/);
    assert.match(html, /light="type: point; intensity: 2; color: #ffaa00/);
    assert.match(html, /animation__orbit="property: rotation; from: 0 0 0; to: 0 360 0; dur: 6000/);
    // La luna queda dentro del portador de la Tierra, a 0.8 de ella.
    assert.match(html, /<a-sphere id="tierra"[^>]*><\/a-sphere><a-entity position="0 0 0"><a-entity animation__orbit="[^"]*dur: 2000[^"]*"><a-entity position="0.8 0 0"><a-sphere id="luna"/);
    assert.match(html, /<a-ring id="anillo"[^>]*radius-outer="1.1" radius-inner="0.77"/);
    assert.match(html, /rotation="10 0 0"/);
    assert.equal((html.match(/id="(sol|tierra|luna|anillo)"/g) ?? []).length, 4);
    assert.deepEqual(JSON.parse(extractSceneSpec(html) ?? "null"), solar);
  });

  it("rechaza órbitas sin centro válido, en ciclo o con periodos fuera de rango", () => {
    const base = { version: 1, title: "t", instructions: "i" };
    const o = (id: string, orbit: unknown) => ({ id, shape: "sphere", position: [1, 0, 0], orbit });
    assert.throws(() => renderScene({ ...base, objects: [o("a", { center: "nadie", period: 5 })] }), /no existe/);
    assert.throws(() => renderScene({ ...base, objects: [o("a", { center: "a", period: 5 })] }), /él mismo/);
    assert.throws(() => renderScene({ ...base, objects: [o("a", { center: "b", period: 5 }), o("b", { center: "a", period: 5 })] }), /ciclo/);
    assert.throws(() => renderScene({ ...base, objects: [o("a", { center: [0, 0, 0], period: 0 })] }), /0.5 y 3600/);
    assert.throws(() => renderScene({ ...base, objects: [o("a", { center: [0, 0, 0] })] }), /period/);
    assert.throws(() => renderScene({ ...base, objects: [{ id: "a", shape: "sphere", position: [0, 0, 0], light: 50 }] }), /0 y 10/);
    assert.throws(() => renderScene({ ...base, objects: [{ id: "a", shape: "sphere", position: [0, 0, 0], glow: "rojo" }] }), /hexadecimal/);
  });

  it("limita las luces, el anillo interior y no deja que spin pelee con rotationPeriod", () => {
    const base = { version: 1, title: "t", instructions: "i" };
    const lamp = (index: number) => ({ id: `l${index}`, shape: "sphere", position: [index, 1, 0], light: 1 });
    assert.doesNotThrow(() => renderScene({ ...base, objects: Array.from({ length: 8 }, (_, index) => lamp(index)) }));
    assert.throws(() => renderScene({ ...base, objects: Array.from({ length: 9 }, (_, index) => lamp(index)) }), /máximo 8/);
    assert.throws(() => renderScene({ ...base, objects: [{ id: "r", shape: "ring", position: [0, 1, 0], radius: 1, radiusInner: 1 }] }), /menor que radius/);
    assert.throws(() => renderScene({ ...base, objects: [{ id: "a", shape: "box", position: [0, 1, 0], rotationPeriod: 5, action: "spin" }] }), /rotationPeriod/);
    assert.throws(() => renderScene({ ...base, objects: [
      { id: "a", shape: "box", position: [0, 1, 0], rotationPeriod: 5 },
      { id: "b", shape: "box", position: [2, 1, 0], action: "spin", target: "a" },
    ] }), /no puede ser destino de spin/);
  });

  it("normaliza colores hexadecimales sin #, cortos o con espacios y sigue rechazando colores inválidos", () => {
    const withColor = (value: string) => renderScene({ ...scene, objects: [{ ...scene.objects[0], color: value }] });
    assert.match(withColor("4682B4"), /#4682B4/);
    assert.match(withColor(" #4682B4 "), /#4682B4/);
    assert.match(withColor("#FA0"), /#FFAA00/);
    assert.match(withColor("fa0"), /#ffaa00/);
    assert.throws(() => withColor("azul"), /hexadecimal/);
    assert.throws(() => withColor("#4682B"), /hexadecimal/);
  });

  it("arma la trivia sin inyección y valida preguntas, opciones y respuesta", () => {
    const quiz = [
      { question: "¿Cuál es la estrella? </script><script>alert(1)</script>", options: ["La Luna", "El Sol"], answer: 1, explanation: "<b>El Sol</b>" },
      { question: "¿Cuántas lunas tiene la Tierra?", options: ["Una", "Dos", "Tres", "Ninguna"], answer: 0 },
    ];
    const html = renderScene({ ...scene, quiz });
    assert.match(html, /id="quiz-toggle"/);
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
    assert.doesNotMatch(html, /<b>El Sol<\/b>/);
    assert.match(html, /\\u003c\/script>\\u003cscript>alert\(1\)/);
    const runtime = /<script>\s*([\s\S]*?)<\/script>\s*<\/body>/i.exec(html)?.[1];
    assert.ok(runtime);
    assert.doesNotThrow(() => new Script(runtime));
    assert.deepEqual(JSON.parse(extractSceneSpec(html) ?? "null").quiz, quiz);
    assert.doesNotMatch(renderScene(scene), /quiz-toggle/);
    const bad = (value: unknown) => () => renderScene({ ...scene, quiz: value });
    assert.throws(bad([]), /entre 1 y 10/);
    assert.throws(bad([{ question: "¿?", options: ["a"], answer: 0 }]), /entre 2 y 4/);
    assert.throws(bad([{ question: "¿?", options: ["a", "b"], answer: 2 }]), /índice/);
    assert.throws(bad([{ question: "¿?", options: ["a", "b"], answer: 0.5 }]), /índice/);
    assert.throws(bad([{ question: "", options: ["a", "b"], answer: 0 }]), /question/);
    assert.throws(bad([{ question: "¿?", options: ["Una", " una "], answer: 0 }]), /repetir/);
    assert.throws(bad(Array.from({ length: 11 }, () => ({ question: "¿?", options: ["a", "b"], answer: 0 }))), /entre 1 y 10/);
  });
});
