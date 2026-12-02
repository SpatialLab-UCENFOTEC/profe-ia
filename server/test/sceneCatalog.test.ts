import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BASE_OBJECT_ID, BASE_SCENE_TITLE, baseSceneHtml, catalogSceneHtml, listCatalog, SCENE_CATALOG } from "../src/sceneCatalog.js";
import { SYSTEM_INSTRUCTION } from "../src/prompt.js";
import { applyPatchResponse } from "../src/patch.js";
import { extractSceneSpec, renderScene } from "../src/sceneTemplate.js";

describe("escena base", () => {
  it("trae interfaz, trivia y el cubo de ejemplo, y el prompt la reconoce", () => {
    const html = baseSceneHtml();
    const spec = JSON.parse(extractSceneSpec(html) ?? "null") as { title: string; objects: { id: string; shape: string }[]; quiz: unknown[] };
    assert.equal(spec.title, BASE_SCENE_TITLE);
    assert.deepEqual(spec.objects.map((object) => [object.id, object.shape]), [[BASE_OBJECT_ID, "box"]]);
    assert.ok(spec.quiz.length >= 1);
    assert.match(html, /id="quiz-toggle"/);
    assert.ok(SYSTEM_INSTRUCTION.includes(`"${BASE_SCENE_TITLE}"`) && SYSTEM_INSTRUCTION.includes(`"${BASE_OBJECT_ID}"`));
  });

  it("se adapta al tema con un parche: cambia el cubo, el título y la trivia", () => {
    const ops = { ops: [
      { op: "remove", id: BASE_OBJECT_ID },
      { op: "add", object: { id: "cono", shape: "cone", position: [0, 1.2, -4], radius: 1.5, size: [1, 2.4, 1], color: "6B4F3A", action: "info", info: "El cono del volcán." } },
      { op: "setRoot", set: { title: "Volcán", instructions: "Toca el cono.", quiz: [{ question: "¿Qué sale del cráter?", options: ["Lava", "Agua"], answer: 0 }] } },
    ] };
    const response = applyPatchResponse(`<webxr-patch>${JSON.stringify(ops)}</webxr-patch><assistant-response>Listo.</assistant-response>`, baseSceneHtml());
    const html = /<webxr-html>([\s\S]*)<\/webxr-html>/.exec(response)?.[1] ?? "";
    const spec = JSON.parse(extractSceneSpec(html) ?? "null") as { title: string; objects: { id: string }[]; quiz: { question: string }[] };
    assert.equal(spec.title, "Volcán");
    assert.deepEqual(spec.objects.map((object) => object.id), ["cono"]);
    assert.equal(spec.quiz[0].question, "¿Qué sale del cráter?");
    assert.doesNotMatch(html, new RegExp(BASE_OBJECT_ID));
  });

  it("tiene ids únicos y cada escena se arma con el motor de escenas", () => {
    const ids = SCENE_CATALOG.map((scene) => scene.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const scene of SCENE_CATALOG) {
      assert.match(scene.id, /^[a-z0-9-]+$/);
      assert.ok(scene.title && scene.description);
      assert.doesNotThrow(() => renderScene(scene.spec), scene.id);
    }
  });

  it("entrega el HTML instrumentado y con la escena recuperable para el siguiente cambio", () => {
    for (const { id } of listCatalog()) {
      const scene = catalogSceneHtml(id);
      assert.ok(scene, id);
      assert.match(scene.html, /^<!doctype html>/i);
      assert.match(scene.html, /profeia-preview-monitor/);
      const spec = JSON.parse(extractSceneSpec(scene.html) ?? "null") as { objects: unknown[] } | null;
      assert.ok(spec && spec.objects.length > 0, id);
    }
  });

  it("no encuentra ids desconocidos ni propiedades heredadas", () => {
    assert.equal(catalogSceneHtml("no-existe"), undefined);
    assert.equal(catalogSceneHtml("constructor"), undefined);
    assert.equal(catalogSceneHtml("__proto__"), undefined);
  });
});
