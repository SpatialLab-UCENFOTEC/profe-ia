import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { MAX_REPAIR_ATTEMPTS, PREVIEW_STARTUP_TIMEOUT_MS } from "../../client/src/constants.js";
import { classifyPreviewDiagnostic, errorsPrompt as clientErrorsPrompt, type PreviewDiagnosticType } from "../../client/src/previewDiagnostics.js";
import { PREVIEW_MONITOR_SCRIPT, PREVIEW_RUN_ID_PLACEHOLDER } from "../src/previewMonitor.js";
// @ts-expect-error módulo JavaScript de navegador sin tipos, pensado para clientes externos.
import { classifyDiagnostic, errorsPrompt as frameErrorsPrompt } from "../../integration/orbit-xr-frame.js";

const frameSource = readFileSync(new URL("../../integration/orbit-xr-frame.js", import.meta.url), "utf8");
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
];

describe("paridad del módulo del kit con el frontend web", () => {
  it("clasifica y arma el texto de errores igual que client/src/previewDiagnostics.ts", () => {
    const fromClient = FIXTURES.map((fixture) => classifyPreviewDiagnostic(fixture));
    const fromFrame = FIXTURES.map((fixture) => classifyDiagnostic(fixture.type, fixture.details));
    for (const [index, diagnostic] of fromClient.entries()) {
      const { severity, summary, signature } = fromFrame[index];
      assert.deepEqual({ severity, summary, signature }, { severity: diagnostic.severity, summary: diagnostic.summary, signature: diagnostic.signature }, `fixture ${index}`);
    }
    assert.equal(frameErrorsPrompt(fromFrame), clientErrorsPrompt(fromClient));
  });

  it("usa el mismo sandbox, permisos, canal y tiempos que el frontend", () => {
    const panelSandbox = panelSource.match(/sandbox="([^"]+)"/)?.[1];
    const panelAllow = panelSource.match(/allow="([^"]+)"/)?.[1];
    assert.ok(panelSandbox && panelAllow);
    assert.ok(frameSource.includes(`const SANDBOX = "${panelSandbox}";`));
    assert.ok(frameSource.includes(`const PERMISSIONS = "${panelAllow}";`));
    assert.ok(frameSource.includes(`const RUN_ID_PLACEHOLDER = "${PREVIEW_RUN_ID_PLACEHOLDER}";`));
    const namespace = PREVIEW_MONITOR_SCRIPT.match(/const namespace = "([^"]+)"/)?.[1];
    assert.ok(frameSource.includes(`const NAMESPACE = "${namespace}";`));
    assert.ok(frameSource.includes(`startupTimeoutMs = ${PREVIEW_STARTUP_TIMEOUT_MS.toLocaleString("en").replace(",", "_")}`));
    assert.match(guide, new RegExp(`frontend de Orbit XR usa ${MAX_REPAIR_ATTEMPTS}\\)`));
  });
});
