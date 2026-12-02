import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { AFRAME_URL as CLIENT_AFRAME_URL, MAX_REPAIR_ATTEMPTS, PREVIEW_SANDBOX, PREVIEW_STARTUP_TIMEOUT_MS } from "../../client/src/constants.js";
import { AFRAME_URL } from "../src/sceneTemplate.js";
import { classifyPreviewDiagnostic, errorsPrompt as clientErrorsPrompt, type PreviewDiagnosticType } from "../../client/src/previewDiagnostics.js";
import { PREVIEW_MONITOR_SCRIPT, PREVIEW_RUN_ID_PLACEHOLDER } from "../src/previewMonitor.js";
// @ts-expect-error módulo JavaScript de navegador sin tipos, pensado para clientes externos.
import { classifyDiagnostic, errorsPrompt as frameErrorsPrompt } from "../../integration/orbit-xr-frame.js";
// @ts-expect-error módulo JavaScript sin tipos, pensado para clientes externos.
import { createExperienceSession, MAX_ERRORS_PROMPT_LENGTH } from "../../integration/orbit-xr-client.mjs";

const frameSource = readFileSync(new URL("../../integration/orbit-xr-frame.js", import.meta.url), "utf8");
const appSource = readFileSync(new URL("../../client/src/App.tsx", import.meta.url), "utf8");
const panelSource = readFileSync(new URL("../../client/src/components/preview/PreviewPanel.tsx", import.meta.url), "utf8");
const guide = readFileSync(new URL("../../docs/integracion-agentes.md", import.meta.url), "utf8");

const FIXTURES: { type: PreviewDiagnosticType; details: Record<string, unknown> }[] = [
  { type: "runtime-error", details: { message: "Uncaught ReferenceError: x is not defined", filename: "about:srcdoc", line: 12, stack: "ReferenceError\n    at about:srcdoc:12:3" } },
  { type: "runtime-error", details: { message: "ResizeObserver loop limit exceeded" } },
  { type: "unhandled-rejection", details: { message: "AbortError: The operation was aborted" } },
  { type: "unhandled-rejection", details: { message: "fetch falló", stack: "x".repeat(3_000) } },
  { type: "resource-error", details: { tag: "script", url: "https://cdn.example.com/three.js" } },
  { type: "resource-error", details: { tag: "img", url: "https://cdn.example.com/a.png" } },
  { type: "resource-error", details: { tag: "link", rel: "stylesheet", url: "https://cdn.example.com/a.css" } },
  { type: "resource-error", details: { tag: "a-asset-item", url: "modelo.glb" } },
  { type: "startup-timeout", details: {} },
  { type: "experience-ready", details: {} },
  { type: "runtime-error", details: {} },
  { type: "runtime-error", details: { message: "The operation was aborted." } },
  { type: "resource-error", details: { tag: "LINK", rel: "modulepreload", url: "x.js" } },
];

/** Muchos errores largos: alcanza los recortes de 1500 y 7500 caracteres de errorsPrompt. */
const LONG: typeof FIXTURES = Array.from({ length: 12 }, (_, index) => ({
  type: "runtime-error",
  details: { message: `Error ${index} ${"m".repeat(400)}`, stack: "s".repeat(2_000) },
}));

describe("paridad del módulo del kit con el frontend web", () => {
  it("clasifica y arma el texto de errores igual que client/src/previewDiagnostics.ts", () => {
    const fromClient = FIXTURES.map((fixture) => classifyPreviewDiagnostic(fixture));
    const fromFrame = FIXTURES.map((fixture) => classifyDiagnostic(fixture.type, fixture.details));
    for (const [index, diagnostic] of fromClient.entries()) {
      const { severity, summary, signature } = fromFrame[index];
      assert.deepEqual({ severity, summary, signature }, { severity: diagnostic.severity, summary: diagnostic.summary, signature: diagnostic.signature }, `fixture ${index}`);
    }
    assert.equal(frameErrorsPrompt(fromFrame), clientErrorsPrompt(fromClient));
    const longClient = clientErrorsPrompt(LONG.map((fixture) => classifyPreviewDiagnostic(fixture)));
    const longFrame = frameErrorsPrompt(LONG.map((fixture) => classifyDiagnostic(fixture.type, fixture.details)));
    assert.equal(longFrame, longClient);
    assert.ok(longFrame.length > 7_500);
  });

  it("el cliente acepta como reparación el texto de errores más largo que arma el navegador", async () => {
    const prompt = frameErrorsPrompt(LONG.map((fixture) => classifyDiagnostic(fixture.type, fixture.details)));
    assert.ok(prompt.length <= MAX_ERRORS_PROMPT_LENGTH);
    const session = createExperienceSession({ generate: async () => ({ html: null, response: "ok", raw: "", provider: "x" }) });
    assert.equal((await session.repair(prompt)).response, "ok");
  });

  it("usa el mismo sandbox, permisos, canal y tiempos que el frontend", () => {
    assert.match(panelSource, /sandbox=\{PREVIEW_SANDBOX\}/);
    const panelSandbox = PREVIEW_SANDBOX;
    const panelAllow = panelSource.match(/allow="([^"]+)"/)?.[1];
    assert.ok(panelSandbox && panelAllow);
    assert.ok(frameSource.includes(`const SANDBOX = "${panelSandbox}";`));
    assert.ok(frameSource.includes(`const PERMISSIONS = "${panelAllow}";`));
    assert.ok(frameSource.includes(`const RUN_ID_PLACEHOLDER = "${PREVIEW_RUN_ID_PLACEHOLDER}";`));
    const namespace = PREVIEW_MONITOR_SCRIPT.match(/const namespace = "([^"]+)"/)?.[1];
    assert.ok(frameSource.includes(`const NAMESPACE = "${namespace}";`));
    const literal = (source: string, pattern: RegExp) => Number(source.match(pattern)?.[1]?.replaceAll("_", ""));
    assert.equal(literal(frameSource, /startupTimeoutMs = ([\d_]+)/), PREVIEW_STARTUP_TIMEOUT_MS);
    // Espera tras "lista" y agrupación de errores: mismos valores que el lazo de App.tsx.
    assert.equal(literal(frameSource, /settleMs = ([\d_]+)/), 900);
    assert.match(appSource, /\}, 900\);/);
    assert.match(frameSource, /setTimeout\(report, 700\)/);
    assert.match(appSource, /\}, 700\);/);
    assert.match(guide, new RegExp(`frontend de Orbit XR usa ${MAX_REPAIR_ATTEMPTS}\\)`));
  });

  it("precarga la misma versión de A-Frame que usa la plantilla del servidor", () => {
    assert.equal(CLIENT_AFRAME_URL, AFRAME_URL);
    assert.ok(frameSource.includes(`const AFRAME_URL = "${AFRAME_URL}";`));
  });
});
