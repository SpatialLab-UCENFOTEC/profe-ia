import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalogSceneHtml, listCatalog, SCENE_CATALOG } from "../src/sceneCatalog.js";
import { extractSceneSpec, renderScene } from "../src/sceneTemplate.js";

describe("catálogo de escenas base", () => {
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
